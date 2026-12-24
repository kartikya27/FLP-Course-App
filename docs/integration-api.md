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
3. Set `SUPABASE_SERVICE_ROLE_KEY`. Without it, only people who already have a login can be added.
4. In the LMS, as super admin: **Schools & Coaching → Course app**. Enter the address of this API
   (without `/v1`) and the key.

To replace a key, add the new hash next to the old one, change the key in the LMS, then remove the
old hash. The key can create logins and give courses away: keep it on servers, never in an app or a
web page.

## Rules

- Base path `/v1/integration`, JSON, header `Authorization: Bearer <key>`. Without a configured key,
  the routes do not exist.
- Errors: `{ "error": { "code": "…", "message": "…" } }`.
- People are identified by mobile number in the form `+919876543210`. They log in with an OTP; there
  are no passwords to hand out.
- Only students with source `lms_assigned` can be removed. Purchases and access given by this app's
  own admin are never touched.

## Endpoints

| Method and path | Body | Answer |
|---|---|---|
| `GET /ping` | | `{ app, client, canCreateLogins }` |
| `GET /teachers` | | `{ items: [person] }` |
| `POST /teachers` | `{ phone, fullName }` | the person, now with role `teacher` |
| `DELETE /teachers/:id` | | role back to `student`, removed from their courses |
| `GET /courses` | | `{ items: [course] }` with `studentsCount` and `teachers` |
| `POST /courses` | course fields, `title` required | the course |
| `PATCH /courses/:id` | the fields to change | the course |
| `PUT /courses/:id/teachers/:userId` | | |
| `DELETE /courses/:id/teachers/:userId` | | |
| `GET /courses/:id/students` | | `{ items: [person + source, startsAt, expiresAt] }` |
| `POST /courses/:id/students` | `{ students: [{ phone, fullName }] }`, at most 50 | `{ results: [{ phone, id, result, message }] }` with `added`, `already_added` or `failed` |
| `DELETE /courses/:id/students/:userId` | | |

Course fields: `title`, `shortDescription`, `description`, `thumbnailUrl` (https), `instructorName`,
`pricePaise`, `validityDays` (empty = no end date), `status` (`draft`, `published`, `archived`).

The exact schemas are in `flp-api-admin/api/src/modules/integration/integration.routes.ts`.
