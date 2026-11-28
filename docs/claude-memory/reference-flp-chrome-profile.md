---
name: reference-flp-chrome-profile
description: Which Chrome profile the FLP owner means by "Nobel", and where their FLP admin/Zoom/Hostinger sign-ins live
metadata:
  type: reference
---

When the owner says "use my Nobel Chrome profile" they mean Chrome profile directory `Profile 2`, shown as "Work" (Google account "Nobel Tech Innovations"). The Claude in Chrome extension was installed there on 2026-11-28. Zoom (FLP IT Team) and the FLP admin panel (https://flp-course-app.vercel.app) are signed in there; Hostinger was not.

To open a page in that profile from the shell: `open -na "Google Chrome" --args --profile-directory="Profile 2" <url>`.

Related: [[project-flp-messaging-providers]], [[project-flp-phase-3-state]].
