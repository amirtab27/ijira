# Running iJIRA locally

Needs Node 20.12 or later, npm, and Docker (for PostgreSQL 16).

## First time

```
npm install                 # from the repo root; installs server and client
cp .env.example server/.env # optional, the defaults already match docker-compose
npm run db:up               # starts PostgreSQL on 127.0.0.1:5433 (docker compose) and waits until it is ready
npm run db:migrate          # applies server/migrations
```

Then choose one:

- **Demo data:** `npm run db:seed` (from the repo root; `npm run seed` inside `server/`). Needs a migrated, empty database. Loads the fictional team: space PTB with a Scrum board (a closed sprint, an active sprint of 87 items, a parallel hotfix sprint, a future sprint and a populated backlog; dates are relative to the day you seed) and a Kanban board "Quick requests" (cards in every column, In Progress at 4 of its 5 WIP limit), a released version 2.3, space FIN for permission checks, user groups, saved filters, 14 team custom fields with placeholder options, work logs, comments with mentions, attachments and notifications for asha.rao and priya.nair. The history is spread over the sprints and weeks it belongs to so the reports have a shape (`server/src/seed/seed-history.ts`); it moves timestamps only. **Which days the sprints sit on:** from Tuesday to Friday the active sprint is this working week, Monday to Friday. On a Monday, Saturday or Sunday it is the seven days from the Wednesday before (Wednesday to the following Tuesday), so the burndown always has working days behind it and the sprint has not ended; the closed, hotfix and future sprints keep their places around it. Story points are on most sprint work, with a few items left unestimated on purpose, so switching a board's estimation to story points still draws a chart and shows the "no story points" count. Four dashboards are included: priya.nair's default "Sprint overview" (shared with the space PTB), her "Quality watch" (shared with the QA team group), asha.rao's default "Everything at a glance" and ravi.menon's default "My day". It refuses to run twice and refuses in production without `--force`. To start again: `npm run db:reset` (drops everything and re-migrates), then `npm run db:seed`.
- **Empty system with one admin:** `IJIRA_ADMIN_PASSWORD='a-long-password' npm run admin:bootstrap -w server -- --username admin --name "Site Admin" --email admin@example.test`. The password is read from the environment so it stays out of shell history. It refuses once an active admin exists.

## Run

```
npm run dev
```

Starts the API on http://localhost:4000 (routes under `/api/v1`, health at `/api/v1/health`) and the web app on http://localhost:5173, which proxies `/api` to the API. Overrides: `PORT`, `WEB_PORT`, `API_URL` (where the web app finds the API).

Other commands: `npm test` (server suite, needs the database up; it uses and rebuilds `ijira_test`), the 100,000-item performance check, run from `server/`: `cd server && PERF=1 npx vitest run test/perf.test.ts` (100,000 items, builds its own scratch database, a few minutes), `npm run openapi:check` (contract and changelog are current), `npm run qa` (end-to-end suite).

## Seeded logins

Password for everyone: `ijira-demo-pass1`. Seed data is fictional (P-15).

| Username | Role |
|----------|------|
| asha.rao | Site admin, also an Administrator member of PTB |
| priya.nair | PTB space administrator (lead) |
| ravi.menon, meera.iyer, kabir.shah, lena.fischer | PTB members, developers in the data |
| tomas.berg, nadia.haddad | PTB members, testers in the data |
| omar.farouk | PTB member (raises quick requests) |
| grace.liu | PTB viewer (read only) |
| ines.costa | FIN space lead only; sees nothing in PTB |
| sam.okafor | Deactivated; history stays, cannot sign in |

## Configuration (environment variables, or `server/.env`)

| Variable | Default | Meaning |
|----------|---------|---------|
| `DATABASE_URL` | local docker database | Required in production |
| `PORT` | 4000 | API port |
| `COOKIE_SECURE` | true in production, else false | Marks the session cookie Secure. Browsers only send it over HTTPS, so production must be served over HTTPS |
| `TRUST_PROXY` | unset | Set when the API sits behind a reverse proxy: the number of proxies (`1`), `true`, or addresses/subnets. Unset, the address in `X-Forwarded-For` is ignored. Wrongly unset behind a proxy, every caller looks like the proxy and shares one sign-in and request limit; wrongly set while exposed directly, a caller can pick their own address |
| `RATE_LIMIT_PER_MINUTE` | 600 in production, 0 (off) otherwise | Requests per client address per minute, answered 429 with `Retry-After`. Failed sign-ins have their own limit and lockout, always on |
| `UPLOAD_DIR` | `./uploads` | Attachment and avatar storage |
| `TEST_DATABASE_URL` | local `ijira_test` | Name must end in `_test` |

## Email (BE-18)

Email is off until `MAIL_HOST` is set. One event sends email today: a work item **assigned to you** (when someone else assigns it, at creation or by editing; bulk edit too). Nobody is emailed about their own action, and people with no usable address or who are deactivated are skipped. There are no per-person or per-space email settings. More events can be added in `server/src/mail/mail-events.ts` (an entry and its template) without touching the queue.

Emails never run inside a request. The action writes a row and returns; a runner in the API process (every 5 seconds) groups what is waiting for one person into one message once the first of it has waited the batch delay, and sends the queue with retries (after 1, 5, 15, 60, 180, 360 and then 720 minutes, up to `MAIL_MAX_ATTEMPTS`; a message that never goes stays in the table with status `failed` and its last error). The queue is in the database, so a restart or a down SMTP server loses nothing. Items that were handed on, deleted, archived or hidden from the person before the email goes out are left out of it.

| Variable | Default | Meaning |
|----------|---------|---------|
| `MAIL_HOST` | unset (email off) | SMTP server. Any server: your provider, a relay, or the test inbox below |
| `MAIL_PORT` | 587 | SMTP port (465 with `MAIL_SECURE=true`, 25 or 1025 for plain relays) |
| `MAIL_SECURE` | false | `true` for TLS from the first byte (port 465). Otherwise the connection upgrades with STARTTLS when the server offers it |
| `MAIL_USER`, `MAIL_PASSWORD` | unset | Sign-in to the SMTP server, when it needs one. The password is never returned by the API |
| `MAIL_FROM` | `iJIRA <no-reply@localhost>` | The From address. Use an address your server may send as |
| `MAIL_BASE_URL` | `http://localhost:5173` | The address people use to reach the app; links in emails are built from it (`/browse/KEY`) |
| `MAIL_BATCH_DELAY_SECONDS` | 30 | A burst of assignments to one person within this many seconds of the first goes out as one email. 0 sends on the next pass |
| `MAIL_MAX_ATTEMPTS` | 8 | Attempts before a message is given up on |

**Test inbox for the demo (no real email is sent).** Mailpit catches everything on SMTP port 1025 and shows it in a web page.

```
npm run mail:up              # starts Mailpit (docker compose profile "mail"); npm run mail:down stops it
# in server/.env, then restart the API:
MAIL_HOST=127.0.0.1
MAIL_PORT=1025
MAIL_BASE_URL=http://localhost:5173
```

Open http://localhost:8025. Sign in as priya.nair, assign a work item to ravi.menon, and the message appears in Mailpit within the batch delay plus 5 seconds (set `MAIL_BATCH_DELAY_SECONDS=0` for a snappier demo). The seed's people use `@example.test` addresses, so nothing reaches a real person even without Mailpit.

**Seed:** `npm run db:seed` never sends or queues email, whatever `MAIL_HOST` says, because it assigns hundreds of work items. Set the mail variables after seeding.

**Check the settings:** as a site admin, `GET /api/v1/settings/email` shows whether email is on, the non-secret settings and the queue (waiting, pending, sent, failed, last error), and `POST /api/v1/settings/email/test` with `{ "to": "you@example.com" }` sends one message now and says why when it cannot.

Sessions end after 8 hours with no request (N-SEC); the browser cookie is HttpOnly, SameSite=Lax and lasts the same 8 hours.
