package com.flpworldwide.courseapp

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Blocks screenshots and screen recording while a lesson video plays.
          add(ScreenSecurePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
    loadReactNative(this)
  }

  // Android 8+ shows notifications only in a channel; students can tune this one in Settings.
  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel =
      NotificationChannel("flp-updates", "Class and course updates", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Class reminders, messages from your teacher, answers to your doubts and payments"
      }
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }
}
