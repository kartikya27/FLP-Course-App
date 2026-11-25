# Phase 2B — Admin Panel and FLP Branding

**Goal:** FLP staff run the catalogue, live classes, students, orders and course Q&A from the admin panel against the real API, and both apps carry the FLP Worldwide brand, with an animated FLP splash on mobile.

**Spec:** `docs/superpowers/specs/2026-10-24-flp-course-app-design.md` (§5.6 FR-M1–M8, §5.7 FR-D5)

**Decisions (2026-11-12)**
- **Brand:** logo rebuilt as vectors from the supplied artwork (mark + "FLP"); "WORLDWIDE" is cut from the artwork as a transparent image. Colours: blue `#3667AC`, green `#5DB995`, ink `#292928`. The mobile accent changes from indigo to FLP blue; the admin primary colour too.
- **Splash:** native launch screen shows the FLP mark (launcher icons are the mark too); then a JS motion splash assembles the mark quadrant by quadrant, pops the green squares, slides the F, L, P letters in, fades in "WORLDWIDE", and hands over to the app once the session is known (minimum ~2 s; skipped quickly when the device asks for reduced motion).
- **Admin login on local/demo servers** moves from the browser-only bypass to the API: `DEMO_ADMIN_EMAIL` / `DEMO_ADMIN_PASSWORD` issue a demo admin token (same issuer and production guard as demo OTP), so admin pages can call admin APIs. Supabase email/password login still works when configured.
- **Not in this phase:** Bunny uploads (lessons take a Bunny video ID by hand), Zoom meeting creation (classes take a meeting ID/passcode by hand), refunds through Razorpay, admin-to-admin invites.

## API added (all `/v1/admin/*` need an admin; every write is recorded in `admin_audit_log`)
| Area | Routes |
|---|---|
| Login | `POST /v1/auth/demo-admin` (public, 404 unless configured); `GET /v1/auth/options` adds `demoAdmin` |
| Dashboard | `GET /admin/dashboard` (revenue and paid orders today / this week / this month by the IST calendar, students, active enrollments, open doubts, next live classes, recent orders) |
| Courses | `GET/POST /admin/courses` · `GET/PATCH /admin/courses/:id` · `POST /admin/courses/:id/sections` · `PATCH/DELETE /admin/sections/:id` · `PUT /admin/courses/:id/sections/order` · `POST /admin/sections/:id/lessons` · `PATCH/DELETE /admin/lessons/:id` · `PUT /admin/sections/:id/lessons/order` |
| Live | `GET/POST /admin/live-classes` · `PATCH /admin/live-classes/:id` · `POST /admin/live-classes/:id/cancel` |
| Students | `GET/POST /admin/students` · `GET/PATCH /admin/students/:id` · `POST /admin/students/:id/enrollments` · `DELETE /admin/enrollments/:id` |
| Orders | `GET /admin/orders?status=` |
| Doubts | existing `GET /admin/doubts`, `GET /doubts/:id`, `POST /doubts/:id/replies` |

## Review Focus
- A **student token** on any `/v1/admin/*` route → 403, and nothing changes.
- **Assigning access twice**, or to a student who already bought the item → 409, never a second active enrollment.
- **Reordering** with an id list that is missing, duplicated or from another course → 400, order unchanged.
- **Adding a student** whose number already exists (in any format) → 409 pointing at that student.
- **Demo admin login** on production → the API refuses to start, as for demo OTP.

## Tasks
1. Assets: vector logo geometry, WORLDWIDE cut-out, launcher icons, launch-screen mark, admin logo and favicon.
2. API: demo admin login + provisioning refactor; `admin_audit_log`; dashboard, courses/curriculum, live classes, students/enrollments, orders — tests first.
3. Admin panel: data layer, logo and brand colour, Dashboard, Courses list + editor with curriculum, Live classes, Students list + detail (assign/revoke, block), Orders, Doubts inbox + thread reply.
4. Mobile: brand theme, FLP logo components, animated splash, logo on Home, native launch screen.
5. Assign a course to the student with phone 9876543210 through the admin panel; verify on the emulator.
