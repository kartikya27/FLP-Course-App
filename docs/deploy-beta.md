# Putting FLP on a beta server

This gets the API, the admin panel and the Android app running on the internet for a small group of testers. It is a **beta** setup: demo OTP login stays on (code `123456`), payments use Razorpay **test** mode, and nothing here is for real students yet. The production launch (Phase 4) changes a few switches at the end of this guide.

What goes where:

| Piece | Where it runs | Address (example) |
|---|---|---|
| Database + logins | Supabase project, Mumbai region | (Supabase dashboard) |
| API | Always-on Node host in India | `https://api-beta.flpworldwide.com` |
| Admin panel | Static site host | `https://admin-beta.flpworldwide.com` |
| Videos + recordings | Bunny Stream | (Bunny dashboard) |
| Live classes | Zoom (paid plan for cloud recording) | (Zoom marketplace) |
| Android app | Google Play internal testing (or Firebase App Distribution) | Play opt-in link |

The API must stay **always on**: it ends classes on time and copies recordings every minute. Serverless hosts that sleep between requests won't work. Keep it to **one instance** for the beta, so those jobs don't run twice.

---

## 1. Supabase (database and logins)

1. Create a project at supabase.com in **South Asia (Mumbai) `ap-south-1`**. Save the database password.
2. From the Supabase dashboard, collect:
   - `SUPABASE_URL`: the project address, `https://<ref>.supabase.co`. This is **not** the `postgresql://…` connection string.
   - API keys:
     - The **publishable** key (`sb_publishable_…`), for the admin and the app.
     - The **secret** key (`sb_secret_…`), for the API only and never in an app.
   - From **Connect**, a connection string for the API's `DATABASE_URL`. Use the **pooler** string (Transaction, port 6543): the direct `db.<ref>.supabase.co` address only has an IPv6 address, which most hosts can't reach. The direct or Session string works from your laptop for migrations.
3. Run the migrations from your laptop, pointing at the direct connection:

   ```bash
   cd flp-api-admin
   DATABASE_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres' npm run db:migrate -w api
   ```

4. Optional: load the sample courses and teachers. The demo batch is skipped on a hosted database, so create batches in the admin panel.

   ```bash
   DATABASE_URL='…:5432/postgres' SUPABASE_URL='https://<ref>.supabase.co' SUPABASE_SERVICE_ROLE_KEY='…' APP_ENV=staging npm run seed:demo -w api
   ```

## 2. API (always-on Node host in India)

Any host that runs a long-lived Node 22+ process in an Indian region works. Suggested: **DigitalOcean App Platform, Bangalore region** (GitHub deploys, HTTPS and custom domains included). AWS Mumbai (`ap-south-1`) is the closest to Supabase and a good choice for production.

Service settings:

- Source: this GitHub repo, directory `flp-api-admin`
- Build command: `npm ci && npm run build -w api`
- Run command: `npm start -w api`
- HTTP port: whatever the host passes in `PORT` (the API reads it). Health check path: `/health`.
- Instances: **1**

Environment variables (set them in the host's dashboard; never commit them):

```
NODE_ENV=production
APP_ENV=staging                      # staging allows the demo logins; production refuses them
DATABASE_URL=<Supabase transaction pooler, port 6543>
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service_role key>
CORS_ORIGINS=https://admin-beta.flpworldwide.com

# Beta logins (pick NEW strong passwords: this server is on the internet)
DEMO_OTP_CODE=123456
DEMO_AUTH_SECRET=<openssl rand -hex 32>
DEMO_ADMIN_EMAIL=admin@flpworldwide.com
DEMO_ADMIN_PASSWORD=<strong password>
DEMO_TEACHER_PASSWORD=<strong password>

# Razorpay TEST keys
RAZORPAY_KEY_ID=rzp_test_…
RAZORPAY_KEY_SECRET=…
RAZORPAY_WEBHOOK_SECRET=…

# Zoom (step 4)
ZOOM_ACCOUNT_ID=…
ZOOM_CLIENT_ID=…
ZOOM_CLIENT_SECRET=…
ZOOM_DEFAULT_HOST=<email of the licensed Zoom user>
ZOOM_WEBHOOK_SECRET=…
ZOOM_SDK_KEY=…
ZOOM_SDK_SECRET=…

# Bunny Stream (step 5)
BUNNY_STREAM_LIBRARY_ID=…
BUNNY_STREAM_API_KEY=…
BUNNY_STREAM_TOKEN_KEY=…
BUNNY_STREAM_CDN_HOST=vz-xxxxxxxx-xxx.b-cdn.net
```

### On Hostinger (Node.js app)

The ready-made environment for Hostinger is in `flp-api-admin/api/.env.hostinger` on the developer's machine. It is git-ignored and holds the real secrets, so don't upload it as a file. In hPanel → Websites → your Node.js app:

| Setting | Value |
|---|---|
| Repository and branch | this GitHub repo, `main` |
| App (root) directory | `flp-api-admin` |
| Node.js version | 22 or newer |
| Install command | default (`npm install` / `npm ci`); the build tools install even in production mode |
| Build command | `npm run build` (builds the API only) |
| Start command / entry file | `npm start`, or entry file `server.js` |
| Environment variables | each line of `.env.hostinger`, without `PORT` |

If the domain shows Hostinger's own "403 Forbidden" page, the Node app isn't serving that domain:

- The files were put in `public_html`.
- The plan has no Node.js apps.
- Or the app failed to start; check the app's build and run logs in hPanel.

Shared Node hosting may put an idle app to sleep. That pauses the jobs that end classes and copy recordings, so a Hostinger VPS (pm2 behind nginx) is the dependable choice once real classes run.

Point `api-beta.flpworldwide.com` at the service: add the custom domain in the host, then a CNAME record at your domain registrar. Check it works by opening `https://api-beta.flpworldwide.com/health`.

On start, the log line "Services" shows what is switched on (demo logins, payments, Zoom meetings, webhook, recordings, playback).

## 3. Admin panel on Vercel

The admin panel is a static site. `flp-api-admin/admin/vercel.json` already tells Vercel how to install, build and route it.

1. Vercel → Add New Project → import the GitHub repo. Then in **Settings → General**:
   - **Root Directory:** `flp-api-admin/admin`
   - **Include files outside the root directory in the Build Step:** on (the install runs from the parent folder, which holds the lock file)
   - **Framework preset:** Vite. Leave the build, install and output commands empty; `vercel.json` sets them.
   - **Node.js version:** 22.x or newer
2. **Settings → Environment Variables**, for Production and Preview:

   | Name | Value |
   |---|---|
   | `VITE_API_URL` | your **deployed** API, e.g. `https://api-beta.flpworldwide.com` (not localhost) |
   | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | the **publishable** key (`sb_publishable_…`) |

   `VITE_` values are built into the page and anyone can read them in the browser. Never put a secret here.
3. Redeploy. Pushing to GitHub redeploys too. Environment variables are read when the site **builds**, so after changing one, redeploy.
4. On the API host, set `CORS_ORIGINS` to the admin's exact address, e.g. `https://flp-admin.vercel.app`. Separate several with commas, e.g. the Vercel address and a custom domain.
5. Optional: add the domain `admin-beta.flpworldwide.com` under Settings → Domains.

If a setting is missing, the admin shows a page naming it instead of going blank. If the page loads but login says "Could not reach the FLP server", check `VITE_API_URL` and `CORS_ORIGINS`.

**Do not deploy the API on Vercel.** It must stay running to end classes and copy recordings every minute; Vercel functions stop between requests. Use the host in step 2.

### Admin login stored in the database (recommended)

This creates the admin in Supabase Auth, which stores the password hashed in the database, so it doesn't depend on any server setting. Run it from your computer:

```bash
npm run seed:admin:hosted -w api -- --email admin@flpworldwide.com
```

- Run it from the `flp-api-admin` folder. It uses `api/.env.hostinger`.
- It asks for the password twice and doesn't show it as you type.
- Run it again any time to change the password.
- Log in to the admin panel with that email and password. If the demo login doesn't match, the panel uses this login automatically.

The demo login (`DEMO_ADMIN_EMAIL` / `DEMO_ADMIN_PASSWORD`) still works too. If it refuses you, the reason is written to Hostinger → Runtime logs, e.g. "Demo staff login refused: … does not match DEMO_ADMIN_PASSWORD".

Teachers log in with their email and `DEMO_TEACHER_PASSWORD`.

### Where every key goes

| Setting | API server (secret) | Vercel admin (public) | App `.env.beta` (public) |
|---|---|---|---|
| API address | — | `VITE_API_URL` | `API_URL` |
| Supabase address | `SUPABASE_URL` | `VITE_SUPABASE_URL` | `SUPABASE_URL` |
| Supabase publishable key (`sb_publishable_…`) | — | `VITE_SUPABASE_ANON_KEY` | `SUPABASE_ANON_KEY` |
| Supabase secret key (`sb_secret_…`) | `SUPABASE_SERVICE_ROLE_KEY` | never | never |
| Database (Supabase pooler string) | `DATABASE_URL` | never | never |
| Demo logins and `DEMO_AUTH_SECRET` | `DEMO_*` | never | never |
| Razorpay keys and webhook secret | `RAZORPAY_*` | never | never |
| Zoom keys and webhook secret | `ZOOM_*` | never | never |
| Bunny keys | `BUNNY_*` | never | never |
| Admin address (for CORS) | `CORS_ORIGINS` | — | — |

## 4. Zoom

1. Use a Zoom account on a **paid plan** (Pro or above): cloud recording needs it. Each licensed user can host one meeting at a time.
2. At marketplace.zoom.us → Develop → Build App → **Server-to-Server OAuth**:
   - Copy the Account ID, Client ID and Client Secret into the API's env.
   - Scopes: create/read/update/delete meetings, read recordings, and read users (the meeting and recording admin scopes). Activate the app.
3. In the same app, open **Event subscriptions** and add:
   - Endpoint: `https://api-beta.flpworldwide.com/v1/webhooks/zoom`
   - Event: **All recordings have completed**
   - Copy the **Secret Token** into `ZOOM_WEBHOOK_SECRET`, redeploy, then press **Validate** (the API answers Zoom's check).
4. Optional, for the in-app room later: a **General app** with the Meeting SDK turned on. Its client ID and secret go in `ZOOM_SDK_KEY` / `ZOOM_SDK_SECRET`. Today students join through Zoom's link, which opens the Zoom app.
5. In the admin panel → Teachers, put each teacher's Zoom user email in **Zoom user**. Teachers without one use `ZOOM_DEFAULT_HOST`.

## 5. Bunny Stream (videos and class recordings)

1. bunny.net → Stream → **Add video library** (choose an Asian region for storage).
2. Library → API: copy the **Library ID** and **API key** → `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY`.
3. Library → Security: turn on **token authentication**, then copy the token key → `BUNNY_STREAM_TOKEN_KEY`. Copy the library's CDN hostname → `BUNNY_STREAM_CDN_HOST`.
4. Upload a test video, put its video ID on a lesson (admin panel → course → lesson → Bunny video ID), and play it in the app. The signed link format hasn't been tried against a real library yet, so check this first.

After a recorded Zoom class: Zoom takes a few minutes to an hour to process the recording. The API then asks Bunny to copy it, and it appears under the class in the app once Bunny has encoded it.

### PDF lessons (Bunny Storage)

PDFs are kept in a private Bunny **Storage** zone (a different product from Stream). Students read them in the app through the API; there is no public link and no download.

1. bunny.net → Storage → **Add storage zone** (name e.g. `flp-files`, main region Singapore or nearest). No pull zone is needed.
2. Zone → **FTP & API access**: copy the zone name and the **Password** → `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_ACCESS_KEY`. If the main region isn't Falkenstein, set `BUNNY_STORAGE_REGION` (e.g. `sg`).
3. Admin panel → course → PDF lesson → **Choose PDF** → Save. The lesson stops showing "No PDF yet".

### Video playback note

If Stream → library → Security has **token authentication off** and blocks direct URL access, the app is refused (403). Either turn token authentication on (recommended; the API already signs every link) and allow direct access, or set `BUNNY_STREAM_REFERER` to a referrer the library allows.

## 6. Razorpay (test mode)

Dashboard in **Test mode** → Settings → API keys → `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`.

Add a webhook:

- URL: `https://api-beta.flpworldwide.com/v1/webhooks/razorpay`
- Events: `payment.captured`, `payment.failed`, `order.paid`
- Its secret → `RAZORPAY_WEBHOOK_SECRET`

Testers pay with Razorpay's test cards or UPI test IDs; no real money moves.

## 6b. Push notifications (Firebase)

1. console.firebase.google.com → **Add project** (e.g. "FLP Worldwide"; Analytics optional).
2. Project → Add app → **Android**, package name `com.flpworldwide.courseapp`. Download **google-services.json** into `flp-mobile-app/android/app/` (it is git-ignored) and rebuild the app. Without it the app works, but can't receive pushes.
3. Project settings → **Service accounts** → *Generate new private key*. From that JSON, put `project_id`, `client_email` and `private_key` into the API's `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (on Hostinger paste the key on one line with its `\n` as they are).
4. Restart the API. Its start-up log shows `pushNotifications: true`.

What students get: class reminders (10 minutes before), new or cancelled classes, teacher announcements and private messages, answers to their doubts, payment confirmations, and anything sent from the admin panel's **Notifications** page. Everything is also listed on the app's notification page, with or without push.

**One phone per student:** signing in on a new phone signs the old one out straight away (by push when available, otherwise on its next action).

## 6c. Login codes and email (Meta WhatsApp, Zoho CPaaS)

Today students log in with the demo code `123456`. When the keys below are set, the API sends real codes itself: **WhatsApp first** (Meta's Cloud API, direct), **SMS as the fallback** (Zoho CPaaS). Admins and teachers can log in with a code **emailed** by Zoho CPaaS, with no password. While `DEMO_OTP_CODE` is still set, `123456` keeps working next to the real codes, so testers aren't locked out.

How it behaves:
- A code is 6 digits, works once, for 10 minutes. Only a hash of it is stored.
- A new code can be asked for every 30 seconds, at most 5 an hour per number or email.
- 5 wrong tries lock that code; the student asks for a new one.
- If WhatsApp fails (for example the number has no WhatsApp), the same request falls through to SMS. The app also offers "Get the code by SMS instead".
- At most `OTP_MAX_SENDS_PER_HOUR` (default 300) student codes go out per hour in total, so a bot cycling through numbers can't run up the WhatsApp/SMS bill. If the log says the cap was reached, codes are paused for everyone until the hour rolls over.
- Per-visitor limits use the visitor's real address from Hostinger's proxy (`TRUST_PROXY`, default 1 in production).

### Step 1: the shared secret

Set `AUTH_TOKEN_SECRET` on the API (at least 32 random characters, `openssl rand -hex 32`). It signs the API's own login tokens. `api/.env.hostinger` already has one ready. Changing it later signs everyone out.

### Step 2: WhatsApp (Meta Cloud API, direct)

1. **Business number.** It's already registered on Meta. In developers.facebook.com → your app → **WhatsApp → API Setup**, copy the **Phone number ID** (a long number, not the phone number) → `WHATSAPP_PHONE_NUMBER_ID`.
2. **Permanent token.** business.facebook.com → Settings → **System users** → add a system user (Admin), then:
   - Assign it your app and the WhatsApp account.
   - Generate a token with `whatsapp_business_messaging` and `whatsapp_business_management`, expiry **Never**.
   - Put the token in `WHATSAPP_ACCESS_TOKEN`. The 24-hour token on the API Setup page expires, so don't use it.
3. **Template.** WhatsApp Manager → **Message templates** → Create:
   - Category **Authentication**, e.g. name `flp_login_code`, language English.
   - Delivery: **Copy code**.
   - Meta writes the text itself ("*123456* is your verification code."); you may add the security line and an expiry of 10 minutes.
   - Submit it. Approval is usually quick.
   - Then set `WHATSAPP_OTP_TEMPLATE=flp_login_code` and `WHATSAPP_OTP_LANGUAGE` to its exact language code (`en` or `en_US`).
4. Payment method: Meta charges per authentication message, so add a card in WhatsApp Manager → Billing, or messages will be refused.

### Step 3: SMS (Zoho CPaaS)

Zoho CPaaS SMS works for accounts in Zoho's **India data centre** and sends to Indian numbers through a **DLT-approved** template.
1. In Zoho CPaaS, create an **Agent**. Under Configuration → SMS:
   - Add the sender (your DLT header).
   - Add the OTP template with your DLT template ID, e.g. `{{otp}} is your FLP login code. It expires in 10 minutes. Do not share it.` Submit it for approval.
2. Agents → your agent → **SMTP/API → API Setup**: copy the **SMS** API key → `ZOHO_SMS_API_KEY`.
3. Put the sender's key in `ZOHO_SMS_SENDER_KEY`, and the template's key (or alias) in `ZOHO_SMS_OTP_TEMPLATE`.
4. If the merge tag isn't `{{otp}}`, set `ZOHO_SMS_OTP_VARIABLE`.
5. Leave `ZOHO_CPAAS_BASE_URL` blank: the API tries the India region (`cpaas.zoho.in`) first and the global one (`cpaas.zoho.com`) if India turns the key away. Set it only to pin one region.

Zoho can also send WhatsApp (`ZOHO_WHATSAPP_*`). It is used only after Meta direct when both are set.

### Step 4: email (Zoho CPaaS)

1. Zoho CPaaS → **Domains**: add `flpworldwide.com` and add the DNS records it shows (SPF/DKIM) at your registrar until it says verified.
2. Same agent → SMTP/API → API Setup: copy the **email** API key → `ZOHO_EMAIL_API_KEY`.
3. Set `MAIL_FROM_ADDRESS` (e.g. `noreply@flpworldwide.com`, on the verified domain) and optionally `MAIL_FROM_NAME`.
4. Set `ADMIN_PANEL_URL` to the admin panel's address, for the links in emails.

With email on:
- The admin panel's login page starts with **Email me a login code**; the password form is one click away.
- Students get a receipt after paying, if they added an email to their profile.
- Teachers get a welcome email when the admin adds them.

### Step 4b: Gmail as the second email sender

When one email provider fails, the API sends the same email through the other.
1. Use a Gmail or Google Workspace mailbox for sending. Turn on **2-Step Verification**: Google Account → Security.
2. Google Account → Security → 2-Step Verification → **App passwords** → create one named "FLP". Google refuses the normal password for SMTP.
3. On the API server set `GMAIL_SMTP_USER` (the mailbox address) and `GMAIL_SMTP_APP_PASSWORD` (the 16 letters; spaces don't matter), then redeploy.
4. `MAIL_PROVIDERS` is the order to try them in, `zoho,gmail` by default. While Zoho is failing, `gmail,zoho` avoids waiting for it on every email.
5. If the test says the connection timed out, the host may block port 465: set `GMAIL_SMTP_PORT=587`.

Emails sent this way come from the Gmail address itself, not `MAIL_FROM_ADDRESS`. Gmail also limits how many emails a mailbox may send per day, so keep it as the backup.

Check both in the admin panel → **Settings → Login messages → Send test**: each provider is tested apart and shows its own error.

### Forgot password (admins and teachers)

The admin panel's login page has **Forgot password?**. It emails a 6-digit code (same limits as login codes), then the person chooses a new password, which is saved in Supabase. It needs a working email provider, `AUTH_TOKEN_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` and a hosted Supabase database; on a local database it's off. No migration is needed.

While `DEMO_ADMIN_PASSWORD` or `DEMO_TEACHER_PASSWORD` is set, that shared password **also** keeps working after a reset. Remove them for a reset to lock the old one out.

### Step 5: check

Restart the API. The start-up log line "Services" shows, for example:
- `loginCodes: "meta-whatsapp → zoho-sms"`
- `email: "zoho-email → gmail-smtp"`

Then log in from the app with a real number. If a code doesn't arrive, the API log says which provider refused it and why ("Login code not sent").

### Support contacts and forced updates

`SUPPORT_EMAIL`, `SUPPORT_PHONE`, `SUPPORT_WHATSAPP`, `SUPPORT_WEBSITE` and `SUPPORT_HOURS` fill the app's Help page without a new app build. `MIN_APP_VERSION` (e.g. `1.1`) makes older app builds show "Please update the app", with a button to `APP_UPDATE_URL`.

## 6d. AI chapter quizzes (Claude)

1. console.anthropic.com → **API keys** → Create key. Add billing: each question batch and each marked quiz is one short request.
2. On the API server set `ANTHROPIC_API_KEY=<key>` and redeploy. The "Services" log line shows `quizAi: "claude-opus-5-5"`.
3. Admin panel → **Chapter quizzes** → a chapter:
   - Write a short **chapter description**.
   - Press **Write with AI**.
   - Read the questions and fix or hide any you don't like. Students get 3 at random.
4. Students who finish the chapter see its quiz in the app. Reports arrive under **Quiz reports**.

Without a key the feature still works by hand: staff add questions, and every answer waits for the teacher to mark.

## 7. Android app (beta)

The app must talk to the HTTPS API: release builds block plain `http`.

1. **Beta settings**: create `flp-mobile-app/.env.beta`:

   ```
   API_URL=https://api-beta.flpworldwide.com
   SUPABASE_URL=https://<ref>.supabase.co
   SUPABASE_ANON_KEY=<anon key>
   ```

2. **Signing key**: create it once and keep it safe; losing it means you can never update the app.

   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore flp-upload.keystore -alias flp-upload -keyalg RSA -keysize 2048 -validity 10000
   ```

   Put the file in `flp-mobile-app/android/app/`, and put its passwords in `~/.gradle/gradle.properties`, not in the repo. `android/app/build.gradle` must use it for release builds: today release builds are signed with the debug key, which Play rejects.

3. **Version**: raise `versionCode` in `android/app/build.gradle` for every upload (1, 2, 3, …).

4. **Build**:

   ```bash
   cd flp-mobile-app/android
   ENVFILE=.env.beta ./gradlew bundleRelease    # → app/build/outputs/bundle/release/app-release.aab (for Play)
   ENVFILE=.env.beta ./gradlew assembleRelease  # → app/build/outputs/apk/release/app-release.apk (to send directly)
   ```

5. **Get it to testers.** Pick one:
   - **Google Play internal testing** (recommended):
     1. Create a Play Console developer account (one-time fee; identity checks can take a few days) and the app "FLP Worldwide".
     2. Go to Testing → Internal testing → Create release, upload the `.aab`, and add testers' Gmail addresses (up to 100).
     3. Fill in the short app-content forms Play asks for (privacy policy link, data safety).
     4. Share the opt-in link. Testers install from the Play Store and get updates automatically.
   - **Firebase App Distribution** (fastest, no Play account): upload the `.apk` and invite testers by email. They install from the link.

Testers need the **Zoom app** installed to join live classes. Release builds block screenshots (privacy), which is expected.

## 8. Beta test checklist

- [ ] Admin logs in; adds a teacher (real email) and a batch for a course; adds 2–3 testers' phone numbers as students (Students → Add student), then adds them to the batch.
- [ ] Teacher logs in with their email and the teacher password; sees only their batch.
- [ ] Batch → Classes → **Add classes** with *Create the Zoom meeting automatically* on: the meeting is created.
- [ ] Students log in to the app with their number and OTP `123456`; the batch appears in the **Batches** tab and on Home.
- [ ] 10 minutes before start, **Join class** opens Zoom. The teacher uses **Start class** in the admin panel.
- [ ] Teacher presses **+15 min**: the end time moves for students. At the end time the class closes for everyone.
- [ ] After the class, the recording shows under the class in the app (allow up to an hour).
- [ ] Chat:
  - The teacher's announcement reaches every student.
  - Student A's message is not visible to student B.
  - The teacher's reply to A shows only for A.
- [ ] Buy a paid course with a Razorpay test card; it unlocks, and the order shows in the admin panel.
- [ ] Lesson videos play from Bunny.

## 9. Before real students (production launch)

- Turn on real login codes (section 6c: WhatsApp through Meta, SMS and email through Zoho CPaaS) and check them from a real phone. Then **remove** `DEMO_OTP_CODE`, `DEMO_ADMIN_*` and `DEMO_TEACHER_PASSWORD`, and set `APP_ENV=production`; the API refuses to start otherwise. Keep `AUTH_TOKEN_SECRET`. On the beta server, anyone who knows a tester's number can log in as them with `123456`, so keep beta data unimportant.
- Create the real admin with `npm run seed:admin -w api -- --email … --password …` against the production database. With email codes on, the admin and teachers log in with a code sent to their email; no passwords to hand out.
- Switch Razorpay to live keys and add the live webhook.
- **Google Play payments policy**: Play requires Play Billing for digital goods such as courses, with an alternative-billing programme in India. Confirm the current rules before the production release (spec §10).
- Play production release:
  - A new **personal** developer account must first run a closed test with at least 12 testers for 14 days.
  - An **organisation** account (FLP Worldwide, needs a D-U-N-S number) skips that.
