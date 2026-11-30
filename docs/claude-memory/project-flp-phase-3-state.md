---
name: project-flp-phase-3-state
description: "FLP course app state (updated 2026-11-30): deploy status, WhatsApp OTP failure, pending owner items, test quirks"
metadata:
  node_type: memory
  type: project
  originSessionId: 96292ad8-f1ed-432e-a3b7-31a264e943c8
  modified: 2026-11-27T10:47:28.927Z
---

Phase 3 (teachers, batches, Zoom, recordings, batch chat, redesign) was built 2026-11-25. On 2026-11-27 the watch-to-unlock rules were added: server-credited watching (max 2.25x real time, migration 0004), lessons unlock in order, live classes visible only to students with access, Android FLAG_SECURE while videos play, and a 2 s splash hold.

Pending on the owner's side:
- Zoom: done 2026-11-28. S2S OAuth app "FLP Live Classes" in the FLP IT Team Zoom account (free Basic plan: 40-min meetings, no cloud recording), keys on Hostinger and in api/.env, host flpitteam@gmail.com. Still open: recordings webhook (needs Pro), local ZOOM_WEBHOOK_SECRET still an old value, Meeting SDK keys unset.
- Hosted (Supabase) DB has migrations 0000–0008 applied (0008 = AI quizzes, applied 2026-11-30).
- 2026-11-30: Hostinger did NOT auto-deploy pushes e47cc13/62bdff7; the owner redeployed by hand. If a push doesn't show up live within ~2 min, ask the owner to redeploy in hPanel.
- 2026-11-30: Hostinger has WhatsApp + Zoho email settings on (options: otpChannels [whatsapp], emailLogin true) but every WhatsApp send fails (no rows in login_codes). Reason unknown until the API deploys: admin panel Settings → Login messages → Send test shows Meta/Zoho's own error.
- App 1.3 (build 4) APKs built 2026-11-30 in builds/ (FLP-1.3-live-api*.apk); no demo/test notes on login screens.
- Bunny Stream library has token auth OFF and blocks requests without an allowed Referer. Local `.env` sets BUNNY_STREAM_REFERER=https://iframe.mediadelivery.net/ as a stopgap; better is token auth ON in Bunny.
- Razorpay test keys are in local api/.env only; .env.hostinger has them commented.

Test setup quirks:
- Emulator: AVD FLP_Phone_API_36 (created by hand, 4 cores, 3 GB, gpu host). Software GPU (swiftshader) made Razorpay's WebView freeze the emulator.
- Razorpay rejects 9876543210 as a contact number (looks fake), so its prefill is ignored for the demo student.
- Lesson "Welcome and what you will build" in local DB points at a real 30 s Bunny video "FLP test - sample lesson" (id 7fd29a51…); other demo lessons have fake Bunny ids and show the "couldn't be played" error.
- The local Postgres service can fail after a reboot because of a stale postmaster.pid in /usr/local/var/postgresql@17.

**Why:** These block live classes, recordings and production deploys from working end to end.

**How to apply:** Check these first when the owner reports Zoom, video playback, payment or emulator problems. Related: [[feedback-proceed-with-own-picks]], [[feedback-basic-ux-norms]].
