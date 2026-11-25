# Phase 3 — Teachers, Batches, Zoom, Recordings, Batch Chat, Redesign

**Goal:** FLP runs small online batches end to end: the admin adds teachers and batches, scheduling a class creates its Zoom meeting, students join only during class time, classes end on time unless the teacher extends them, every class is recorded into FLP's own video storage, and each batch has a private teacher-led chat. The admin panel and the student app get a new, more polished look.

**Spec:** `docs/superpowers/specs/2026-10-24-flp-course-app-design.md` (live classes §5.5, doubts §5.7). This plan adds to it.

## Decisions (2026-11-25; the owner said "start" and left the how to us)
- **Teachers** are added once by the admin (name, email, phone, headline, bio, Zoom host email) and picked from a list for courses, live classes and batches. `instructor_name` stays as a display copy, kept in sync by the API, so student screens don't change shape.
- **Teachers work in the admin panel** with their own login and see only their own batches and classes. On local/demo servers every active teacher logs in with their email and `DEMO_TEACHER_PASSWORD`; production uses Supabase email login.
- **Batches**: a named group of students (usually 4–5) with one teacher and optionally a course. Batch sessions are live classes that only batch members can see and join.
- **Class time is strict**: students can join from 10 minutes before the start until the end time (start + duration + extensions). A background job ends overdue classes every minute, including the Zoom meeting. The teacher (or admin) can extend a running class by 5–60 minutes (at most 3 hours in total) or end it early.
- **Zoom**: a Zoom Server-to-Server OAuth app creates, updates and deletes meetings from the admin panel (cloud recording on). Hosts start from a fresh start link. Students join in the app with the Meeting SDK signature (already built) and get the join link as a fallback. Keys go in `api/.env`; without them the panel still takes a meeting ID by hand.
- **Recordings**: Zoom's `recording.completed` webhook (signature checked) records each MP4; a background job asks Bunny Stream to fetch it from Zoom (no file passes through our server), then marks it ready when Bunny finishes encoding. Students with access to the class watch it in the app through signed Bunny playback. Needs a paid Zoom plan (cloud recording) and Bunny keys.
- **Batch chat is teacher-centred and private by construction** (enforced in the API's queries, not the UI):
  - Teacher/admin posts an **announcement** → every member sees it.
  - A student's message (or reply) goes **to the teacher only**; other students never see it or the sender's name.
  - Teacher sends a **private message**, or **replies to a student's message** → only that student sees it.
  - An announcement can't quote a student's message (it would leak it).
  - Updates by polling every few seconds; no sockets yet.
- **Course Q&A (doubts) stays public per course**; batch chat is the private channel.
- **Look**: admin "classic" = clean and premium (deep navy sidebar, white canvas, crisp tables, FLP blue accents). App = modern Indian edtech feel (gradient brand header, banners, icon tiles, rich course and class screens, dark custom video player). Gradients via `react-native-svg`, so no new native modules.
- **Logins** for every role are written in `api/.env` (comments plus the demo values); `.env` stays git-ignored.

**Not in this phase:** in-app Zoom SDK view (needs the emulator; join returns the SDK signature and the join link today), push notifications, chat attachments/sockets, teacher payouts, Supabase invite emails for teachers.

## Data model (migration 0003)
`profile_role` + `teacher` · `teachers` (profile_id unique nullable, full_name, email unique, phone, headline, bio, photo_url, zoom_user, status) · `courses.teacher_id`, `live_classes.teacher_id`, `live_classes.batch_id`, `live_classes.extended_minutes`, `live_classes.ended_at`, `live_classes.zoom_join_url` · `batches` (name, course_id, teacher_id, starts_on, ends_on, capacity, status, description) · `batch_members` (batch_id+user_id, added_by, added_at, last_read_at) · `batch_messages` (batch_id, sender_id, kind announcement|to_teacher|to_student, recipient_id, reply_to_id, body, created_at, deleted_at) · `class_recordings` (live_class_id, zoom_file_id unique, status pending|copying|ready|failed, bunny_video_id, download_url, timings, size, error). Existing instructor names are backfilled into `teachers`.

## API added
| Area | Routes |
|---|---|
| Staff login | `POST /v1/auth/demo-staff` (admin or teacher; replaces demo-admin) · options `demoStaff` |
| Teachers (admin) | `GET/POST /v1/admin/teachers` · `GET/PATCH /v1/admin/teachers/:id` |
| Batches (admin) | `GET/POST /v1/admin/batches` · `PATCH /v1/admin/batches/:id` · `POST /v1/admin/batches/:id/members` · `DELETE /v1/admin/batches/:id/members/:userId` |
| Staff (teacher or admin) | `GET /v1/staff/batches` · `GET /v1/staff/batches/:id` · `POST /v1/staff/batches/:id/sessions` (one or weekly) · `GET/POST /v1/staff/batches/:id/messages` · `DELETE /v1/staff/messages/:id` · `GET /v1/staff/live-classes/:id/start` · `POST /v1/staff/live-classes/:id/extend` · `POST /v1/staff/live-classes/:id/end` · `GET /v1/staff/live-classes/:id/recordings` |
| Students | `GET /v1/batches` · `GET /v1/batches/:id` · `GET/POST /v1/batches/:id/messages` · `POST /v1/batches/:id/read` · `GET /v1/recordings/:id/playback` · live class detail adds `endsAt` with extensions, `recordings`, `joinUrl` on join |
| Webhooks | `POST /v1/webhooks/zoom` (URL validation, signature, `recording.completed`, `meeting.ended`) |
| Admin live classes | create/edit take `teacherId`, `batchId`, `autoZoom`; cancel deletes the Zoom meeting |

## Review Focus
- **Chat privacy**: a student never receives another student's message, name or a reply addressed to someone else — on list, on post response, or through a `replyTo` preview. A non-member gets 403.
- **Teacher scope**: a teacher can't read or act on another teacher's batch, class, chat or recordings (403); can't use `/v1/admin/*`.
- **Class time**: join is refused before the window and after the (extended) end; the auto-end job ends each overdue class once; extending past 3 hours or after the end is refused.
- **Zoom webhook**: unsigned, wrongly signed or stale (> 5 min) requests are rejected; a repeated `recording.completed` adds no duplicate recordings.
- **Demo logins on production** (`DEMO_TEACHER_PASSWORD` included) → the API refuses to start.

## Tasks
1. Migration + schema; backfill teachers.
2. Teachers admin API, staff roles, demo staff login.
3. Zoom API client, auto meetings in admin live classes, start/extend/end, strict join window, auto-end job.
4. Batches: admin CRUD and members, staff sessions, student batch list/detail, batch class access.
5. Batch chat API with privacy rules and unread counts.
6. Zoom webhook, recordings copy job, Bunny playback for lessons and recordings.
7. Demo seed (teacher, batch, members, sessions, chat) and logins in env.
8. Admin panel: new look, Teachers, Batches (members, sessions, chat), class controls, teacher view.
9. App: new look, Home, course detail, class player, live class with recordings, Batches tab with chat.
10. Verify: all suites, typecheck, lint, builds; one full review.
