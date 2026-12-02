---
name: reference-flp-chrome-profile
description: Which Chrome profile the FLP owner means by "Nobel", and where their FLP admin/Zoom/Hostinger sign-ins live
metadata:
  type: reference
---

When the owner says "use my Nobel Chrome profile" they mean Chrome profile directory `Profile 2`, shown as "Work" (Google account "Nobel Tech Innovations"). The Claude in Chrome extension was installed there on 2026-11-28. Zoom (FLP IT Team) are signed in there. Hostinger and the admin panel were NOT signed in as of 2026-11-30.

The admin panel's address is https://app.flpworldwide.com (owner's choice, 2026-11-30). The API's CORS allows only that origin, so the old https://flp-course-app.vercel.app address no longer works against the live API.

To open a page in that profile from the shell: `open -na "Google Chrome" --args --profile-directory="Profile 2" <url>`.

Related: [[project-flp-messaging-providers]], [[project-flp-phase-3-state]].

Other Chrome profiles the owner names (2026-11-30, from Chrome's Local State): "Guidewala" = Profile 15 (owner said to use it for Hostinger), "Admin FLP Worldwide" = Profile 17 (owner says FLP's Zoho CPaaS account is signed in there). Both have the Claude extension, but neither showed up as a connected browser that day. The connected "Browser 1" was signed in to a Zoho CPaaS account titled "Oyklane" on cpaas.zoho.in: another of the owner's businesses, not FLP. Don't use it for FLP. FLP's Zoho account region (in/com) is unconfirmed.

Owner, 2026-12-02: hPanel (Hostinger) is signed in on the Guidewala profile (Profile 15). The admin panel on Vercel is signed in on the Admin profile (Profile 17). Only one browser was connected to Claude in Chrome that day, and it was neither of these (Hostinger showed its login page there). Opening a profile with `open -na "Google Chrome" --args --profile-directory=...` does not connect its extension: the owner has to connect it themselves.

Local messaging check: `npm run test:messaging -- --phone … --email …` in flp-api-admin/api reads api/.env.messaging (git-ignored) and prints each provider's answer plus the WhatsApp templates.
