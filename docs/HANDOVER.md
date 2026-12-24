# FLP Course App: hand-over

Written 2026-11-28 so a new Claude account can continue this project on the same Mac.
**To start:** open this folder (`~/Desktop/Client/FLP Course App`) in Claude Code and say
"Read docs/HANDOVER.md, then continue." No secrets are in this file; they live in the `.env` files listed below.

---

## 1. What the project is

FLP Worldwide sells recorded courses and small live batches to students in India.

| Part | Folder | Stack |
|---|---|---|
| Student app (Android first) | `flp-mobile-app/` | React Native CLI 0.88 (no Expo), TypeScript strict, React Navigation, TanStack Query, Zustand, MMKV, react-native-svg, lucide, react-native-video |
| API | `flp-api-admin/api/` | Fastify + Zod, Drizzle ORM, Postgres (Supabase), Vitest |
| Admin + teacher panel | `flp-api-admin/admin/` | React + Vite + Tailwind/shadcn, TanStack Query, Vitest |

Services: Supabase (database and login), Bunny Stream (videos), Razorpay (payments, test mode), Zoom (live classes).

Spec and plans: `docs/superpowers/specs/2026-10-24-flp-course-app-design.md` and `docs/superpowers/plans/` (one plan per phase). Deploy guide: `docs/deploy-beta.md`.

Git: work happens on branch `main` and is pushed to `origin/main`. Commits end with a `Co-Authored-By: Claude …` line.

## 2. How to run and check it

```bash
npm run dev:api        # API on http://localhost:4000 (needs local Postgres)
```
```bash
npm run dev:admin      # admin panel on http://localhost:5173
```
```bash
npm run android        # student app on the emulator (Metro: npm run start:mobile)
```

Checks:
- Mobile: `cd flp-mobile-app && npx tsc --noEmit && npx eslint src __tests__ && npx jest`. Jest v14 tests are async: `await render`, `await fireEvent`. Single-file runs may hang on open timers, so add `--forceExit`.
- API: `cd flp-api-admin/api && npx tsc --noEmit && npx vitest run`. It needs the local test database.
- Admin: `cd flp-api-admin/admin && npx tsc -b && npx eslint src && npx vitest run`.

Env files (git-ignored, they hold secrets):
- `flp-api-admin/api/.env` (local)
- `flp-api-admin/api/.env.hostinger` (values to paste into Hostinger)
- `flp-api-admin/admin/.env`
- `flp-mobile-app/.env`

Logins:
- Demo student: any 10-digit mobile number, OTP `123456`.
- Admin: the demo admin email and password in `api/.env` (`DEMO_ADMIN_*`).
- Teachers: their own email and `DEMO_TEACHER_PASSWORD`.

Hosting:
- API: Hostinger Node app (`server.js` → `api/dist/server.js`; run `npm run build` first).
- Admin panel: Vercel.
- Planned domains: `api-beta.flpworldwide.com` and `admin-beta.flpworldwide.com`.

## 3. What is done

**Phase 1: foundation.** Repo, Supabase schema, auth, profiles.

**Phase 2: selling courses.**
- Catalog, course detail, lessons (video, reading, PDF), progress.
- Razorpay orders, verify and webhook; My Courses; purchase history.
- Live classes; course Q&A (doubts); demo OTP login.

**Phase 2B: admin and branding.**
- Admin panel: courses and lesson builder, students, orders and refunds, dashboard.
- FLP branding and logo, animated splash.

**Phase 3 (2026-11-25):**
- Teachers and a teacher login.
- Batches: small groups with their own classes, and a private student→teacher chat.
- Zoom meetings created by the API (students join through the Zoom link for now).
- Class recordings copied to Bunny; Home and Batches redesigned.

**2026-11-26:**
- Admin: show/hide password; admin login stored in the database; Hostinger and Vercel setup; a trailing "/" in the API address no longer breaks requests.
- Admin: delete courses, classes, batches, teachers and students; settings page.
- Mobile: every remaining student screen redesigned:
  - Login (OTP boxes, paste or SMS autofill, verifies by itself) and profile setup.
  - Course list and search; course detail with a sticky buy bar; checkout; payment success.
  - My Courses with filters, course player, live list grouped by day.
  - Q&A screens; Account with counts and shortcuts; edit profile; purchase history.
  - New Help (FAQ) and About pages; unread badge on the Batches tab; asks before discarding unsaved forms.
- Admin: **Categories** page (add, rename, reorder, delete).
- **Fix:** admin edits, reorders and deletes failed with "Something went wrong". The API's CORS setting allowed only GET and POST, and now allows PATCH, PUT and DELETE too.
- Admin: **Upload video** button in the lesson form. The file goes from the browser straight to Bunny (resumable, with progress and cancel). The API only signs the upload, so the Bunny key stays on the server.

**2026-11-27 (commit 52a474d): watch-to-unlock and more.**
- The server credits watching against real time (at most 2.25×), so skipping ahead earns nothing.
- Lessons unlock in order; PDF lessons; notifications; one phone per student.
- Android blocks screenshots while a video or PDF is showing.
- Live classes show only to students with access; 2-second splash hold. Database migration `0004`.

**2026-11-28 (a7f39c9):** teachers answer doubts and never see student numbers; the app's env points at the live API.

**2026-11-28: login codes, email, and the endpoints the app was missing.**
- The API sends login codes itself:
  - Students get theirs on **WhatsApp** (Meta Cloud API, direct) with **SMS** (Zoho CPaaS) as the fallback.
  - Admins and teachers get theirs by **email** (Zoho CPaaS).
  - Codes are hashed, single-use, 10 minutes, 30 s between sends, 5 an hour, 5 tries.
  - New table `login_codes`, migration **`0006`**.
  - All switched on by env keys (deploy guide §6c). The demo code `123456` keeps working while `DEMO_OTP_CODE` is set.
  - Routes: `POST /v1/auth/otp/send|verify` and `POST /v1/auth/email-code/send|verify`. `/v1/auth/options` adds `otpLogin`, `otpChannels` and `emailLogin`.
  - Tokens are signed with `AUTH_TOKEN_SECRET` (issuer `flp`) and work on production.
- Emails (Zoho CPaaS): payment receipts (when the student has an email), a teacher welcome email, staff login codes.
- `DELETE /v1/me`:
  - Without payments, everything about the student is removed.
  - With payments, the orders stay under a nameless, blocked profile (Supabase soft-delete frees the number).
- `GET /v1/courses/:slug` has `teacher` (name, headline, bio, photo). `GET /v1/my/orders` has `courseSlug` / `liveClassId`.
- `GET /v1/app/config` (public): support contacts and `minAppVersion` from env.
- App 1.1 (versionCode 2):
  - Logs in through the API's codes ("Sent on WhatsApp", "Get the code by SMS instead") and still works with an older API.
  - Account → **Delete account** (asks twice).
  - Teacher card with photo and bio; purchases open their course or class.
  - Help contacts come from the API; "Please update the app" below `MIN_APP_VERSION`.
- Admin panel: **Email me a login code** on the login page when email is on.

**2026-11-28: attendance, offline students, and lesson videos on phones.**
- **Videos:** lessons now play on phones. Bunny refused requests without an allowed Referer, and phones send none. The API now tells the app to send Bunny's player domain (`BUNNY_STREAM_REFERER`, default on). This was a server-only fix.
- **Attendance** (migration **`0007`**: `class_attendance`, and `batch_members.mode`):
  - Each batch member is **Online** or **Offline**. The admin picks it when adding a student, and a teacher can change it.
  - Pressing **Join** in the app marks a student present (online).
  - Before a class ends, a student can choose **Offline** for that class in the app. The teacher then marks them.
  - Teachers and the admin mark Present or Absent, or clear a mark, from 15 minutes before the start. A teacher's mark is never overwritten by a later Join.
- **Admin panel:**
  - Sidebar → **Attendance** lists classes; each opens a sheet with bulk "mark the rest present/absent".
  - Batch → Students shows usual mode and attendance %.
  - Batch → **Attendance** tab is the register (P/A per class).
  - Classes have an **Attendance** button.
- **App 1.2** (versionCode 3):
  - The class page has a "How will you attend? Online / Offline" card, or the mark once taken.
  - Batch → Classes shows the student's attendance % and PRESENT / ABSENT / OFFLINE badges.
- **API:**
  - Staff: `GET /v1/staff/attendance/classes`, `GET|PUT /v1/staff/live-classes/:id/attendance`, `GET /v1/staff/batches/:id/attendance`, `PATCH /v1/staff/batches/:id/members/:userId`.
  - Student: `PUT /v1/live-classes/:id/attendance-mode`.
  - `POST /v1/admin/batches/:id/members` takes `mode`.

**2026-12-24: integration API for the LMS.**
- `/v1/integration/*` lets an external system (the FLP LMS) manage courses, teacher logins and who has a course. See `docs/integration-api.md`.
- Off until `INTEGRATION_KEY_HASHES` is set on the API server. No migration.

**2026-11-28: logo, attendance export, AI chapter quizzes.**
- **Logo:** the wordmark reads **WORLDWIDES** (app splash and screens, admin panel). The original letters were kept, an S drawn to match was added, and the ten letters span the same width under "FLP". App copy such as "FLP Worldwide" in text was not changed.
- **Attendance export** (admin panel → Attendance → Export report, or Batch → Attendance tab): a CSV for a date range, either Detailed (one row per student per class) or Register (a column per class, with totals and %). Teachers get only their own classes and no phone numbers.
- **AI chapter quizzes** (migration **`0008`**: `course_sections.description`, `quiz_questions`, `quiz_attempts`):
  - Each chapter has a description and a question bank. Admin panel → **Chapter quizzes** → a chapter → "Write with AI": Claude (`claude-opus-5-5`, with refusal fallback) writes short-answer questions, each with a model answer. Staff can edit, hide, delete or add their own.
  - **Students:** once every lesson of a chapter is done, the app shows "Chapter quiz" after it. A student gets 3 random questions and answers in their own words.
  - **Marking:** Claude marks each answer correct, partly or wrong, with feedback, in the background (the app polls). A failed mark is retried by the minute job, and after 3 tries the attempt goes to the teacher.
  - **Limits:** 3 attempts per chapter.
  - **Reports:** admin panel → **Quiz reports** (sidebar badge = to check). The teacher sees every answer with the AI's mark, can change marks and leave a note, and the student sees both.
  - **Without `ANTHROPIC_API_KEY`:** staff write the questions and mark the answers.
  - **API:** student `POST /v1/sections/:id/quiz`, `GET /v1/quiz-attempts/:id`, `POST /v1/quiz-attempts/:id/submit`. Staff routes are under `/v1/staff/quiz/*`, `/v1/staff/sections/:id/*`, `/v1/staff/quiz-questions/*` and `/v1/staff/quiz-attempts*`. Course detail sections carry `quiz`.

## 4. What is pending

**For the owner to set up:**
- **AI quizzes:** put an Anthropic API key in Hostinger as `ANTHROPIC_API_KEY` (console.anthropic.com → API keys) and redeploy. The start-up log then shows `quizAi: "claude-opus-5-5"`.
- **Not deployed yet:** the logo, the attendance export and the quizzes need migration `0008` on the hosted database, a push, and a new APK (versionCode 3 / 1.2 is already set; the app parts aren't built yet).
- Done 2026-11-28: the hosted database has every migration up to `0006`, and commit `ab9cdd1` is live. Pushing `main` redeploys both sites by themselves (Hostinger in about 80 s, Vercel in a few minutes). For the next migration, use the Session pooler (port 5432) from your laptop before pushing.
- **Rotate the Supabase database password.** The GitHub repo is public, and an old commit has a test string almost identical to it. Supabase → Database → Settings → Reset password, then update `DATABASE_URL` on Hostinger and in `api/.env`. Don't reuse that password family for Zoom or Razorpay secrets.
- The live addresses:
  - API: `https://solid-aliceblue-ant-47.hostingersite.com`
  - Admin panel: `https://app.flpworldwide.com`
- WhatsApp, SMS and email keys (deploy guide §6c):
  - Meta: Phone number ID, a permanent System User token, and an approved **authentication** template with a copy-code button.
  - Zoho CPaaS: SMS key, sender and DLT template; email key and a verified domain.
  - Paste them into Hostinger. `AUTH_TOKEN_SECRET` is already in `.env.hostinger`.
- Local `api/.env` has `ZOOM_CLIENT_ID`/`ZOOM_CLIENT_SECRET` but an empty `ZOOM_ACCOUNT_ID`, so the local API refuses to start. Fill it in or blank the other two.
- Zoom: done 2026-11-28. The Server-to-Server OAuth app "FLP Live Classes" is in the FLP IT Team Zoom account, and its keys are on Hostinger and in `api/.env`. The live admin shows Zoom connected, and the 8 upcoming classes got meetings. Still open:
  - The account is on the free **Basic** plan: meetings stop at 40 minutes and there's no cloud recording. Upgrade to Pro for real classes.
  - After upgrading, add the recordings webhook: Feature → Event Subscriptions, URL `/v1/webhooks/zoom`, event "All Recordings have completed".
  - Local `ZOOM_WEBHOOK_SECRET` is still an old value. Use the app's Secret Token.
- Hostinger environment:
  - Set `CORS_ORIGINS` to the real admin panel address. The template still says `REPLACE-WITH-YOUR-VERCEL-ADDRESS`.
  - Set `BUNNY_STREAM_LIBRARY_ID` and `BUNNY_STREAM_API_KEY` so video uploads work.
  - Redeploy the API and the admin panel after the latest pushes.
- Bunny: token authentication is OFF, so anyone who knows a video ID (and sends the Bunny player Referer) can fetch the video. The API already signs every link: turn token authentication ON in Bunny → Stream → library → Security.
- Razorpay test keys exist only in local `api/.env`; in `.env.hostinger` they are commented out.
- Support contacts: set `SUPPORT_*` on the API (no app build needed). `flp-mobile-app/src/config/app.ts` → `SUPPORT` is only the fallback. The Help page hides empty ones.
- Keep `APP_VERSION` in that file the same as `versionName` in `android/app/build.gradle`.

**Not yet tested:**
- A real upload from the admin panel to Bunny.
- The redesigned mobile screens on a device or emulator.

**Not built yet:** a downloadable receipt (`GET /v1/my/orders/:id/receipt`); students get an emailed receipt instead when they have an email. Real WhatsApp/Zoho sends are only tested against the documented request formats, not live accounts.

**Later phases** (from the spec): an in-app Zoom SDK instead of the Zoom link, Play Store release (check Google Play billing rules for India), and iOS.

**Rules that still apply:** no new native modules in the mobile app unless you can rebuild and test on the emulator.

## 5. Test and dev quirks

- Emulator: AVD `FLP_Phone_API_36` (created by hand: 4 cores, 3 GB, GPU = host). The software GPU (swiftshader) made Razorpay's WebView freeze the emulator.
- Razorpay rejects `9876543210` as a contact number, so its prefill is ignored for the demo student.
- In the local database, lesson "Welcome and what you will build" plays a real 30-second Bunny video ("FLP test - sample lesson"). Other demo lessons have fake Bunny ids and show "couldn't be played".
- Local Postgres can fail after a reboot because of a stale `postmaster.pid` in `/usr/local/var/postgresql@17`. Delete the stale file, then restart the service.
- `@fastify/cors` v11 allows only GET, HEAD and POST unless `methods` is set (already fixed in `api/src/app.ts`).

## 6. How the owner likes to work (Claude memory)

- **Go ahead with sensible picks.** The owner writes short messages and wants working builds, not rounds of questions. State your choices in a line or two and build. Ask only when a choice changes what gets built and is hard to undo.
- **Always include basic UX conventions unasked:**
  - Show/hide password, autocomplete, clear inline errors.
  - Loading and disabled buttons, confirmation before destructive actions.
  - Paste-friendly OTP, empty states, keyboard-aware forms, safe areas, accessible labels.
- **Look:** a modern Indian edtech style. FLP blue `#3667AC`, green `#5DB995`, gradients from `primaryDeep`. Theme is in `flp-mobile-app/src/ui/theme.ts`.
- **"Push" means:** commit and push to `main`, staging only the files you changed (other sessions may have work in the same folder).
- **Keep it quick:** don't flood the chat with long logs; show only the test summary lines.
