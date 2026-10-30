# FLP API + Admin Panel

npm workspaces with two apps:

| Folder | What | Stack |
|---|---|---|
| `api/` | REST API for the mobile app and admin panel | Fastify 5, Zod, Drizzle + Supabase Postgres |
| `admin/` | Web admin panel | React + Vite + TypeScript |

## Setup

```bash
npm install
cp api/.env.example api/.env       # fill in Supabase, etc.
cp admin/.env.example admin/.env
```

## Run

```bash
npm run dev:api      # http://localhost:4000  (GET /health)
npm run dev:admin    # http://localhost:5173
```

## Check

```bash
npm test             # all workspaces
npm run typecheck
npm run build
```

Design and plans live in `../docs/superpowers/`.

## Database

```bash
npm run db:generate -w api   # after changing api/src/db/schema
npm run db:migrate -w api    # applies migrations to DATABASE_URL (Supabase)
```

API tests start their own throwaway Postgres 17 (`embedded-postgres`) — nothing to install.

## Sample data and demo login (local and demo servers)

```bash
npm run seed:demo -w api     # 5 courses (1 free), lessons, 5 live classes; safe to re-run
```

In `api/.env`, set `DEMO_OTP_CODE=123456` and a `DEMO_AUTH_SECRET` (`openssl rand -hex 32`).
Any Indian mobile number then logs in to the app with that code — no SMS. The API refuses to
start if this is set together with `APP_ENV=production`.

## Payments (Razorpay test mode)

Put your test keys (`rzp_test_…`) in `api/.env` as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
For a deployed server, add a webhook in the Razorpay dashboard pointing at
`https://<api-host>/v1/webhooks/razorpay` (events `payment.captured`, `payment.failed`) and set
`RAZORPAY_WEBHOOK_SECRET`. On start-up the API logs which services are on.
