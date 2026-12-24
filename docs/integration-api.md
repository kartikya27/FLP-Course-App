# Integration API

Lets an external system, such as the LMS (`FLP-LMS-API`), manage courses, teacher logins and
students in this app. The two stay separate products with their own databases and logins:

- This app works without the LMS, and only ever serves one coaching.
- The LMS stores, per institute, the address of a course app and a key. An institute without a
  connection has no course app. Another coaching gets its own app: anything that offers this same
  API can be connected.

## Connect the LMS

1. Create a key:

   ```bash
   cd flp-api-admin && npm run integration:key -w api -- --name lms
   ```

   It prints the key once, and its hash.
2. Add the hash to `INTEGRATION_KEY_HASHES` of the API (`name:hash`, several separated by commas)
   and restart it. The key itself is not stored here.
3. `SUPABASE_SERVICE_ROLE_KEY` must be set (it is on the live server). Without it, only people who
   already have a login can be added.
4. In the LMS, as super admin: **Schools & Coaching → Course app**. Enter the address of this API
   (without `/v1`) and the key.

To replace a key, add the new hash next to the old one, change the key in the LMS, then remove the
old hash. The key can create logins and give courses away: keep it on servers, never in an app or a
web page.

## Rules

- Base path `/v1/integration`, JSON, header `Authorization: Bearer <key>`. Without a configured key,
  the routes do not exist.
- Errors: `{ "error": { "code": "…", "message": "…" } }`.
- Students are identified by their Indian mobile number and log in to the app with a code.
- Teachers are identified by their email. They log in to the teacher panel with it (email code or
  "Forgot password?") and get the welcome email when they are new.
- A course has one teacher. With a teacher, the instructor name shown is the teacher's.
- Only students with source `lms_assigned` can be removed. Purchases and access given in the admin
  panel are never touched. (In the database such access is `admin_assigned`; the `enrollment.create`
  entry in `admin_audit_log` with a `client` marks it.)
- Everything done here is in `admin_audit_log`, without an admin and with `details.client`.

## Endpoints

| Method and path | Body | Answer |
|---|---|---|
| `GET /ping` | | `{ app, client, canCreateLogins }` |
| `GET /teachers` | | `{ items: [{ id, fullName, email, phone }] }`, active teachers |
| `POST /teachers` | `{ email, fullName, phone? }` | the teacher; an existing one is activated, not changed |
| `DELETE /teachers/:id` | | sets the teacher inactive: no login, history stays |
| `GET /courses` | | `{ items: [course] }` with `studentsCount` and `teacher` (`{ id, fullName }` or null) |
| `POST /courses` | course fields, `title` and `instructorName` required | the course |
| `PATCH /courses/:id` | the fields to change | the course |
| `PUT /courses/:id/teacher` | `{ teacherId }`, null for none | |
| `GET /courses/:id/students` | | `{ items: [{ id, fullName, phone, source, startsAt, expiresAt }] }` |
| `POST /courses/:id/students` | `{ students: [{ phone, fullName }] }`, at most 50 | `{ results: [{ phone, id, result, message }] }` with `added`, `already_added` or `failed` |
| `DELETE /courses/:id/students/:userId` | | |

Course fields: `title`, `shortDescription`, `description`, `thumbnailUrl` (https), `instructorName`,
`pricePaise`, `validityDays` (empty = no end date), `status` (`draft`, `published`, `archived`).

The exact schemas are in `flp-api-admin/api/src/modules/integration/integration.routes.ts`.
