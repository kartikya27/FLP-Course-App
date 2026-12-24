package com.flpworldwide.staff

import android.annotation.SuppressLint
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.location.LocationManagerCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/**
 * Where the phone is now, and whether that comes from a fake location app. JavaScript asks for the
 * permission first (src/lib/location.ts).
 */
class LocationModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {

  override fun getName() = "FlpLocation"

  /** Answers when the position is exact to `wantedMetres`, or with the best one after `seconds`. */
  @ReactMethod
  fun current(wantedMetres: Double, seconds: Double, promise: Promise) {
    val manager = context.getSystemService(LocationManager::class.java)
    if (!LocationManagerCompat.isLocationEnabled(manager)) {
      promise.reject("LOCATION_OFF", "Location is switched off on this phone.")
      return
    }
    Handler(Looper.getMainLooper()).post { Search(manager, wantedMetres, promise).start(seconds) }
  }
}

/** One search; everything runs on the main thread. */
private class Search(
  private val manager: LocationManager,
  private val wantedMetres: Double,
  private val promise: Promise,
) : LocationListener {
  private val handler = Handler(Looper.getMainLooper())
  private val timeout = Runnable { finish() }
  private var best: Location? = null
  private var mocked = false
  private var done = false

  @SuppressLint("MissingPermission")
  fun start(seconds: Double) {
    try {
      // GPS is exact outside; the network provider (Wi-Fi around the phone) also works inside.
      manager.getProviders(true)
        .filter { it != LocationManager.PASSIVE_PROVIDER }
        .forEach { manager.requestLocationUpdates(it, 0L, 0f, this, Looper.getMainLooper()) }
      handler.postDelayed(timeout, (seconds * 1000).toLong())
    } catch (e: SecurityException) {
      done = true
      manager.removeUpdates(this)
      promise.reject("LOCATION_DENIED", "This app may not use your location.", e)
    }
  }

  override fun onLocationChanged(location: Location) {
    if (done) return
    // Some phones first repeat an old position: that could be from the last time at the office.
    val age = SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos
    if (age > MAX_AGE_NANOS || !location.hasAccuracy()) return

    @Suppress("DEPRECATION")
    val fake = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) location.isMock else location.isFromMockProvider
    mocked = mocked || fake
    if (best.let { it == null || location.accuracy < it.accuracy }) best = location
    if (location.accuracy <= wantedMetres) finish()
  }

  private fun finish() {
    if (done) return
    done = true
    handler.removeCallbacks(timeout)
    manager.removeUpdates(this)
    val found = best
    if (found == null) {
      promise.reject("LOCATION_NOT_FOUND", "Your location could not be found.")
      return
    }
    promise.resolve(
      Arguments.createMap().apply {
        putDouble("latitude", found.latitude)
        putDouble("longitude", found.longitude)
        putDouble("accuracy", found.accuracy.toDouble())
        putBoolean("mocked", mocked)
      }
    )
  }

  // Before Android 11 these have no default, and the phone calls them.
  override fun onProviderEnabled(provider: String) = Unit

  override fun onProviderDisabled(provider: String) = Unit

  @Deprecated("Only called before Android 10")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit

  private companion object {
    const val MAX_AGE_NANOS = 30_000_000_000L
  }
}

class LocationPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(LocationModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
