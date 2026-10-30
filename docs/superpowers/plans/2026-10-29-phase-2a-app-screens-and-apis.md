# Phase 2A — App Screens and Student APIs

**Goal:** A student can log in with the demo OTP, browse courses, buy one through Razorpay test mode, take it (curriculum, video, progress), see and open live classes, ask and answer doubts in a course's public Q&A, and manage their account. The API serves all of it against Postgres.

**Spec:** `docs/superpowers/specs/2026-10-24-flp-course-app-design.md (updated 2026-10-29)` (sections 5.1 FR-A8, 5.3, 5.4, 5.5, 5.7, 6, 7)

**Decisions taken in chat (2026-10-29)**
- Doubts are a **public Q&A per course**: every student with access to the course sees all doubts and replies. Staff (admin) replies carry an "FLP team" badge and mark the doubt answered. Students are shown as first name + last initial; phone numbers are never shown.
- **Demo OTP**: when the API has `DEMO_OTP_CODE` set (e.g. `123456`), any Indian mobile number logs in with that code. The API decides (`GET /v1/auth/options`); the app has no code or secret of its own. Allowed on local and demo/test servers; `loadEnv` refuses to start when `APP_ENV=production` and `DEMO_OTP_CODE` is set.
- **Razorpay test mode now**: real order creation, Razorpay Checkout in the app (`react-native-razorpay`), signature verification, and the webhook. Keys go in `api/.env` only.
- **Modern edtech look**: indigo accent, cards, icons (`lucide-react-native`), progress bars. No brand assets yet.

**Out of this phase:** admin panel screens for courses/students/orders/doubts (APIs for answering doubts exist), Bunny signed playback (non-production returns a sample HLS stream; production returns 503 until Bunny is configured), PDF viewer, Zoom meeting creation and the in-app Zoom SDK view (join is fully checked; it returns 503 until Zoom keys exist), push reminders, refunds.

## Global Constraints
- Every Phase 1 Global Constraint still applies (error shape, `/v1`, RLS on every table, UTC storage / IST display, TS strict, no Expo).
- Amounts are integer paise; currency `INR`. Price shown with Indian grouping (`₹1,999`).
- Access to paid content is decided only by the API: active enrollment for the course (or the live class, or its course) whose `expires_at` is null or in the future.
- Razorpay secrets and the demo auth secret never reach the app or admin bundle.

## Review Focus
- **A student without access** asks for a locked lesson, its playback URL, a course's doubts, or a live class join → `403`, never the content.
- **Payment arrives twice** (verify then webhook, or webhook then verify, or verify retried) → exactly one payment row and one enrollment.
- **Forged or mismatched Razorpay signature** (verify or webhook) → rejected; nothing is unlocked.
- **Demo OTP on production** (`APP_ENV=production` with `DEMO_OTP_CODE`) → the API refuses to start; with the code unset, demo tokens are rejected and the demo endpoint is 404.
- **Live class outside the join window or cancelled** → join refused with a clear message.

## API surface added (all under `/v1`, authenticated unless noted)
| Area | Routes |
|---|---|
| Demo login | `GET /auth/options` (public) · `POST /auth/demo-otp` (public) |
| Catalog | `GET /categories` · `GET /courses?category=&search=&page=` · `GET /courses/:slug` |
| Learning | `GET /my/courses` · `GET /lessons/:id` · `GET /lessons/:id/playback` · `PUT /lessons/:id/progress` |
| Buying | `POST /orders` · `POST /payments/razorpay/verify` · `POST /webhooks/razorpay` (signature, no login) · `GET /my/orders` |
| Live | `GET /live-classes?scope=upcoming\|past` · `GET /live-classes/:id` · `POST /live-classes/:id/join` |
| Doubts | `GET /courses/:courseId/doubts?filter=all\|mine` · `POST /courses/:courseId/doubts` · `GET /doubts/:id` · `POST /doubts/:id/replies` · `GET /admin/doubts?status=` (admin) |

## Tasks
1. **Schema**: `categories`, `courses`, `course_sections`, `lessons`, `live_classes`, `orders`, `payments`, `enrollments`, `lesson_progress`, `doubts`, `doubt_replies` (spec §6), one migration, RLS on.
2. **Demo OTP**: env (`APP_ENV`, `DEMO_OTP_CODE`, `DEMO_AUTH_SECRET`), server-side phone normalization, demo token issuer + composite token verifier, user provisioning (Supabase admin API when the service-role key is set, otherwise the local `auth.users` stand-in).
3. **Catalog + learning**: access helpers, course cards/detail with lock and completion flags, my courses with progress, lesson detail with prev/next, playback provider, progress upsert (complete at 90%).
4. **Buying**: payments provider interface + Razorpay REST client (10 s timeout → `502 UPSTREAM_ERROR`), free enrollment, idempotent `markOrderPaid`, verify and webhook signature checks, my orders.
5. **Live + doubts**: live list/detail/join (window, cancelled, access, Zoom Meeting SDK signature when configured), doubts list/create/detail/reply with access and display names.
6. **Seed**: `npm run seed:demo -w api` — idempotent categories, five courses (one free), sections, lessons, five live classes (one live now, one standalone paid, one past).
7. **Mobile foundation**: icons, theme, UI kit, formatters (₹, durations, IST), typed API hooks (TanStack Query), demo OTP login replacing the Phase 1 single-number dev bypass.
8. **Mobile screens**: Home, Courses (search/filter), Course detail, Buy (Razorpay), Payment success, My Courses, Course player, Lesson (video/text), Live classes, Live class, Course Q&A, Doubt thread, Ask doubt, Account, Edit profile, Purchase history. Five tabs: Home, My Courses, Live, Doubts, Account.
9. **Verify**: all suites, typecheck, lint, Android debug build (new native modules), one full review.
