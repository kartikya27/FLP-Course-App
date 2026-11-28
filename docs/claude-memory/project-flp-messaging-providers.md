---
name: project-flp-messaging-providers
description: "FLP owner's chosen providers for OTP and email (Meta WABA direct, Zoho CPaaS), and how they test (APK on own phones against the live API)"
metadata:
  node_type: memory
  type: project
  originSessionId: 630456b1-2eb8-489c-917c-90ab1246551a
  modified: 2026-11-28T07:01:49.930Z
---

On 2026-11-28 the owner said: keep the demo OTP `123456` for now; real OTP later goes through **Meta's WhatsApp Business API directly** (their number is already registered on Meta) and **Zoho CPaaS** (SMS); **all email goes through Zoho CPaaS**. Built that day as env-switched providers (deploy guide §6c), WhatsApp first, SMS fallback, staff email codes.

They test by installing a release APK on their own phones that talks to the **live Hostinger API**, adding videos through the live admin panel, and having a teacher log in and start a live class. So every new app build must keep working against the API currently deployed (feature-detect via `/v1/auth/options` and optional fields), and API changes only reach them after migrate + push + Hostinger redeploy.

**Why:** they own Meta and Zoho accounts already; switching providers later would waste their setup.

**How to apply:**
- Don't suggest Twilio, MSG91, Supabase SMS or other mail services; use Meta direct and Zoho CPaaS.
- Before telling them to test something on the phone, check the live API has it (curl the route).
- The live server has no Zoom keys, so FLP-created meetings and "Start class" don't work there yet.

Related: [[project-flp-phase-3-state]], [[feedback-proceed-with-own-picks]].
