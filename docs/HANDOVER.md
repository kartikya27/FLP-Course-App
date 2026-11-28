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

## 4. What is pending

**Work in progress, not committed when this was written.** Uncommitted changes in `flp-api-admin` add teacher access: batches staff routes, doubts display names, admin ChatPanel/BatchDetail/Doubts pages, and `api/test/teacher-access.test.ts`. Check `git status` and `git diff` first, finish it, run the tests, then commit.

**For the owner to set up:**
- Zoom keys: Server-to-Server OAuth, webhook secret, Meeting SDK. Cloud recording needs a paid Zoom plan.
- Hosted Supabase database: apply migration `0004` before deploying the new API.
- Hostinger environment:
  - Set `CORS_ORIGINS` to the real admin panel address. The template still says `REPLACE-WITH-YOUR-VERCEL-ADDRESS`.
  - Set `BUNNY_STREAM_LIBRARY_ID` and `BUNNY_STREAM_API_KEY` so video uploads work.
  - Redeploy the API and the admin panel after the latest pushes.
- Bunny: token auth is OFF and the library blocks requests without an allowed Referer. Local `.env` uses `BUNNY_STREAM_REFERER=https://iframe.mediadelivery.net/` as a stopgap. The better fix is to turn token auth ON.
- Razorpay test keys exist only in local `api/.env`; in `.env.hostinger` they are commented out.
- Support contacts in `flp-mobile-app/src/config/app.ts` → `SUPPORT` (email, phone, WhatsApp, website, hours) are empty. The Help page hides empty ones.
- Keep `APP_VERSION` in that file the same as `versionName` in `android/app/build.gradle`.

**Not yet tested:**
- A real upload from the admin panel to Bunny.
- The redesigned mobile screens on a device or emulator.

**API endpoints the app still needs:**
1. `DELETE /v1/me` (account deletion). Google Play requires it, and the app has no button for it yet.
2. A `teacher` object (photo, headline) on `GET /v1/courses/:slug`.
3. `courseSlug` / `liveClassId` on each item in `GET /v1/my/orders`, so a purchase can open its course or class.
4. Optional: `GET /v1/my/orders/:id/receipt`, and `GET /v1/app/config` for support contacts and a minimum app version.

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
