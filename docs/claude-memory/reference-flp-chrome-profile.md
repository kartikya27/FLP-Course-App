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
