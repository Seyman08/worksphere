# Worksphere

A single workspace for finding and managing work: jobs, freelance projects, contracts, internships and graduate programmes. Users discover opportunities from permitted sources, judge whether they fit, prepare applications and proposals, track progress and see what's working.

> "Worksphere" is a working name. To change it, edit `PRODUCT_NAME` in `src/components/brand.tsx` and the title in `src/app/layout.tsx`.

## Build status

The product is being built in milestones. Each one works end to end and passes its tests before the next one starts.

| # | Milestone | Status |
|---|-----------|--------|
| 1 | Foundation: full database schema with RLS, auth, onboarding, app shell, settings, data export, account deletion | **Done** |
| 2 | Professional profile: experience, education, skills, certifications, portfolio, profile variants | **Done** |
| 3 | Discovery engine: source connectors, normalisation, deduplication, search and filters, explainable matching | **Done** |
| 4 | Saved opportunities, collections, employment and freelance pipelines (kanban, table, calendar), event history | **Done** |
| 5 | Documents with versions, AI CV analysis and tailoring, cover letters, proposals, interview prep | **Done** |
| 6 | Reminders, notifications, analytics, employer/client intelligence, risk assessment | **Done** |
| 7 | Gmail/Outlook integration, subscriptions and billing, admin dashboard, background workers, deployment hardening | **Done** |

Sections that aren't built yet show a clear "being built in milestone N" page. They never show fake data.

## Tech stack

- **App:** Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4, React Hook Form, Zod, TanStack Query, Lucide icons
- **Data and auth:** Supabase (Postgres, Auth, Storage) with Row Level Security on every table
- **Tests:** Vitest. The database tests run the real migrations in an in-memory Postgres ([PGlite](https://pglite.dev)), so no Docker is needed.
- **Services:** Stripe (payments), Gemini / Anthropic / OpenAI (AI drafts), Resend (reminder email), Postmark (inbound email), Gmail and Microsoft Graph APIs. Scheduled jobs run as Vercel Cron routes; each is optional and the app works without it.

## Project structure

```
src/
  app/
    (auth)/          sign in, sign up, password reset, email verification + server actions
    (app)/           signed-in area: overview, settings and all sidebar sections
    auth/            email-link and OAuth callback route handlers
    onboarding/      first-run setup
    api/account/     data export
    legal/           privacy policy and terms (drafts)
  components/        UI components (ui/) and app shell (app/)
  lib/               Supabase clients, session helpers, validation schemas, navigation
  proxy.ts           session refresh and route protection (Next 16 "proxy", formerly middleware)
supabase/
  migrations/        schema, RLS, storage policies (run in order)
  seed.sql           local-only: registers opportunity sources (no listings)
  templates/         auth email templates
tests/
  db/                migration, RLS, trigger and cascade tests
  unit/              validation, profile completion, route/link checks
```

## Running it locally

You'll need **Node.js 20.9 or newer** and a Supabase project (free tier is fine).

### 1. Install

```bash
npm install
```

### 2. Create the database

**Option A: hosted Supabase (simplest on Windows)**

1. Create a project at [supabase.com](https://supabase.com/dashboard).
2. Link and push the migrations:
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote
   ```
   Or paste each file from `supabase/migrations/` into the SQL Editor, **in filename order**.
3. To register the opportunity sources, run `supabase/seed.sql` in the SQL Editor.

**Option B: local Supabase (needs Docker Desktop)**

```bash
npx supabase start      # prints your local URL and keys
npx supabase db reset   # applies migrations and seed
```

Local auth emails are caught at http://localhost:54324.

### 3. Configure Supabase Auth (hosted projects)

In the dashboard under **Authentication**:

- **URL Configuration:** set the Site URL to your app URL (`http://localhost:3000` for development) and add `http://localhost:3000/auth/confirm` and `http://localhost:3000/auth/callback` to Redirect URLs. Add your production URLs too when you deploy.
- **Email Templates:** replace the *Confirm signup* and *Reset password* templates with the contents of `supabase/templates/confirm.html` and `supabase/templates/recovery.html`. These send people to `/auth/confirm`, which works across devices.
- **Providers → Email:** keep "Confirm email" on.
- **Optional, Google sign-in:** enable the Google provider with your Google Cloud OAuth client, then set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`.
- **Production:** set up a custom SMTP server. Supabase's built-in email is heavily rate-limited.

### 4. Environment variables

```bash
cp .env.example .env.local      # Windows PowerShell: Copy-Item .env.example .env.local
```

| Variable | Required | Where to find it |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Yes | Your app's URL |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Same page ("anon" / publishable key) |
| `SUPABASE_SERVICE_ROLE_KEY` | For account deletion | Same page. **Server only. Never expose it.** |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | No | `true` once Google is configured in Supabase |
| `CRON_SECRET` | In production | Any long random string; protects the scheduled ingestion endpoint |

Without the Supabase values, the app shows a "Connect a database" screen instead of crashing.

### 5. Start

```bash
npm run dev
```

Open http://localhost:3000, create an account, confirm your email and complete onboarding.

### Making yourself an admin

Run this once in the SQL Editor, then open **Admin** from the menu under your name (`/admin`). After that you can make other people admins from Admin → Users.

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from public.users where email = 'you@example.com';
```

## Tests and checks

```bash
npm test            # unit + database tests
npm run typecheck   # strict TypeScript
npm run lint        # ESLint (Next.js rules)
npm run build       # production build
```

Current results: **132 tests passing**, with lint, typecheck and production build all clean.

The database tests check that:

- every table in the spec exists and has RLS enabled
- a new sign-up automatically gets a profile, role, notification settings and the Free plan
- users can't read, change or create other users' rows, including storage files
- users can't give themselves admin, change their subscription or change their email directly
- OAuth token ciphertext can't be read by the client role
- user-submitted listings stay private, while ingested listings are shared
- duplicate saves are blocked
- each pipeline only accepts its own statuses
- status changes are logged automatically, and the event history can't be edited or deleted
- deleting an account removes all of its data, while audit entries survive

`tests/unit/routes.test.ts` fails the build if any link or redirect points to a page that doesn't exist.

## Opportunity discovery

### How it works

```
Source API → adapter (validates with Zod) → normalise & classify → ingest_batch() in Postgres
  → dedupe (same title + organisation + place = one listing) → expiry → search_opportunities() → matching → Discover
```

- **Adapters** (`src/server/ingestion/adapters.ts`): one per source, all sharing one interface. Malformed listings are skipped and counted, never guessed.
- **Normalisation** (`normalise.ts`, `transform.ts`): HTML is converted to plain text (no third-party markup is ever rendered); country, way of working, category, seniority, years of experience, sponsorship and skills are detected only from clear evidence. Anything unclear stays empty.
- **`ingest_batch`** (SQL, migration 0010): one transaction per 100 listings. Idempotent: re-running a batch updates or skips, never duplicates. The original payload is kept in `opportunity_source_records`.
- **Expiry:** complete feeds (employer boards) mark a job closed as soon as it disappears; partial feeds (Remote OK, Jobicy) after it has been unseen for a while. A job still listed by another source stays live.
- **Matching** (`src/lib/matching.ts`): deterministic and explainable. Missing listing information is never counted against the user; with too little information, no score is shown.

### Sources

| Source | Status | Notes |
|---|---|---|
| Remote OK | Live | Must link back to the listing with a followed link and credit Remote OK. No logo. |
| Jobicy | Live | Credit Jobicy, apply links go to Jobicy, sync at most hourly. |
| Greenhouse, Lever, Ashby, SmartRecruiters | Live for a starter list of ~37 employers (owner decision, 14 Dec 2026) | Public documented APIs without an explicit aggregator licence. Each listing links to the employer's own posting. Worth a legal check before commercial launch. |
| Remotive | Live | Credit Remotive with a link back; at most 4 fetches a day; never gate listings behind sign-up. |
| Arbeitnow (EU) and Arbeitnow UK | Live | Free API; link back. |
| Reed (UK) | Needs `REED_API_KEY` (free) | Search API, queried with a list of search terms. Descriptions are snippets. |
| Adzuna (UK, US, CA, AU, ZA, IN, ...) | Needs `ADZUNA_APP_ID` + `ADZUNA_APP_KEY` (free) | Commercial use is a 14-day trial, then needs a licence from Adzuna. Estimated ("predicted") salaries are ignored. |
| Jooble (worldwide incl. Nigeria) | Needs `JOOBLE_API_KEY` (free, by request) | Search API built for sites showing its results. Descriptions are snippets. |
| LinkedIn, Upwork, Fiverr, Indeed, Himalayas, Wellfound, etc. | Not connected | Their terms don't allow reuse by other job sites. Users can add listings from these sites manually. |

Each source's compliance record (access method, permissions, attribution, rate limits, retention, review date) is in the `source_permissions` table.

### Fetching listings

From your computer (uses `.env.local`):

```bash
npm run ingest              # all live sources that are due
npm run ingest -- --force   # ignore poll intervals
npm run ingest -- jobicy    # one source
```

**In production**, `vercel.json` schedules `/api/cron/ingest?source=<key>` for each job site twice a day, each in its own UTC hour (Hobby only promises the hour, not the minute), so the database never saves every site at once. `?step=prepare` (finds new company boards) and `?step=notify` (alerts) run around them. Set `CRON_SECRET` (any long random string) in Vercel's environment variables; Vercel sends it automatically. Sync history is stored in `source_sync_logs`.

### Getting the free API keys

1. **Reed:** sign up at https://www.reed.co.uk/developers/jobseeker; the key is emailed/shown straight away. Put it in `REED_API_KEY`.
2. **Adzuna:** register at https://developer.adzuna.com; copy the Application ID and Key into `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`.
3. **Jooble:** fill in the form at https://jooble.org/api/about; the key arrives by email. Put it in `JOOBLE_API_KEY`.

Add them to `.env.local` (and to Vercel's environment variables in production), then run `npm run ingest`. Search sources run the terms in their `config.queries` (a broad default list covering tech, marketing, design, admin, hospitality, healthcare and more, including "WordPress"). To change them:

```sql
update opportunity_sources set config = config || '{"queries": ["WordPress", "PHP developer", "social media manager"]}' where key in ('reed', 'adzuna', 'jooble');
update opportunity_sources set config = config || '{"locations": ["United Kingdom", "Nigeria", "Ghana", "Remote"]}' where key = 'jooble';
```

### Adding or removing employers

Each employer tool only serves one company at a time, so companies are listed explicitly (migration 0011 sets the starter list). A company whose id stops working is skipped and named in the ingest output; the others carry on. To replace a list, run in the SQL Editor (examples):

```sql
update opportunity_sources set status = 'active',
  config = '{"boards": [{"id": "stripe", "name": "Stripe"}]}' where key = 'greenhouse';
update opportunity_sources set status = 'active',
  config = '{"sites": [{"id": "spotify", "name": "Spotify", "region": "global"}]}' where key = 'lever';
update opportunity_sources set status = 'active',
  config = '{"boards": [{"id": "ashby", "name": "Ashby"}]}' where key = 'ashby';
update opportunity_sources set status = 'active',
  config = '{"companies": [{"id": "BoschGroup", "name": "Bosch"}]}' where key = 'smartrecruiters';
```

The id is the part of the employer's careers URL after `boards.greenhouse.io/`, `jobs.lever.co/`, `jobs.ashbyhq.com/` or `jobs.smartrecruiters.com/`. You can also edit these lists in Admin → Sources.

## Pipelines

- **Two workflows, one table:** `applications.kind` is `employment` or `freelance`, and a database check only allows each kind's own statuses. Boards, tables and calendars never mix them.
- **Views:** Board (drag and drop, plus a status menu on each card for keyboard, screen reader and touch users), Table (search, filter, sort, bulk status change and delete) and Calendar (follow-ups, interviews, deadlines, submission dates).
- **Timeline:** creation and every status change are logged automatically by a database trigger. Users can add their own entries; nobody can edit or delete them.
- **Deleting** a record hides it (soft delete) and keeps its history.
- **Limits:** the number of active (not closed) records is checked on the server against the plan's `active_applications` limit.

## Documents

- **Upload:** PDF, Word (.docx), text, Markdown, PNG and JPEG, up to 4 MB each (Vercel's request limit is 4.5 MB). The server checks the file's actual content, not its name, so a renamed program is rejected.
- **Storage:** private Supabase Storage bucket `documents`, in a folder per user that only that user can read. Downloads use signed links that expire after 60 seconds.
- **Versions:** uploading a new version keeps the old ones. Attach the exact version you sent to an application, and it stays attached even after you upload a newer one.
- **Text extraction** happens at upload (unpdf for PDF, mammoth for Word) so CVs can be analysed. Scanned PDFs have no text; the page says so.
- **Limits:** total storage is checked against the plan's `document_storage_mb`.

## AI assistant

On an application: tailor a CV, write a cover letter, prepare for an interview. On a freelance project: write a proposal, prepare for the client call. On a CV in Documents: review it, optionally against a tracked job, and add skills it finds to your profile.

How it avoids making things up:

1. **Only real facts go in.** The prompt contains the user's profile (or a chosen profile version) and the listing. The listing is wrapped as untrusted data, so instructions hidden inside a job ad are ignored.
2. **Tailored CVs are assembled from the database.** The AI only picks which roles, skills and education to include and rewords the bullets. Job titles, employers, dates and qualifications always come from the profile. Ids the AI invents are dropped.
3. **Checks on the output:** any number in the text that isn't in the profile, listing or quote is flagged. CV review suggestions must quote the CV exactly, or they're removed.
4. **Nothing is used until approved.** Every result is saved as a draft and labelled "AI-generated". You can edit it, then approve it. Approving a cover letter or proposal saves it to the record and adds a timeline entry. An approved CV can be saved as a Word document, which is versioned in Documents and attached to the application.

**Plans:** AI is off on Free; on Pro and Premium it's on, with a monthly limit (`ai_generations_monthly`). Checks happen on the server. Users can't delete AI rows or mark them as failed to reset their count.

**Setup:** put one key in `.env.local` and restart `npm run dev`:

- `GEMINI_API_KEY`: free tier from https://aistudio.google.com/apikey. Good for testing. On the free tier Google may use what's sent to improve its products, and there are daily limits, so use a paid key before real users sign up. The default model is `gemini-flash-latest`; set `AI_MODEL` to pin another.
- `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`: pay-as-you-go. To try AI on your own account while billing isn't built, put yourself on Pro in the Supabase **SQL Editor**:

```sql
update public.subscriptions
set plan_id = (select id from public.subscription_plans where code = 'pro')
where user_id = (select id from public.users where email = 'you@example.com');
```

## Job alerts

On Discover, set your search and filters and click **Get alerts**. Each alert runs straight after the daily fetch of new listings (or once a day, or on Mondays, as chosen). It notifies you under the bell, and by email if reminder email is set up. Nobody is told twice about the same listing, or about listings they've already saved or tracked, and other people's privately added listings are never included. Manage alerts at `/alerts`. Free allows 3 alerts, Pro 20 and Premium 50 (`job_alerts` in `subscription_plans.limits`). For more frequent checks, call `/api/cron/alerts` with `Authorization: Bearer CRON_SECRET`.

## Only open jobs

Every listing's own page is checked to make sure the job is still open:

- **Daily** (`/api/cron/verify`, 04:37 UTC): listings over 18 days old are re-checked every 2 days, then any that haven't been checked yet. It runs for up to about 4 minutes, 12 pages at a time.
- **When someone opens a job:** if it hasn't been checked in the last 12 hours, it's checked as the page loads ("Checking it's still open…"). If it has closed, the page shows that instead of the Apply button.
- **Closed** means clear signs only: the page is gone (404/410), its closing date has passed, it says so ("no longer available", "position filled", "applications closed"…), or a job link now goes to a general jobs page. Closed listings are marked *removed*, so imports don't bring them back.
- **Can't tell** (the site blocks checks, errors or times out) changes nothing; it's tried again later.
- **Discover rule:** anything over 3 weeks old only shows if it was confirmed open in the last 3 days.

Checks never visit private or local network addresses, follow at most 5 redirects (each one checked), stop after 8 seconds and read at most 400 KB.

## Phone app and push notifications

Worksphere installs like an app (it's a PWA): on Android, Chrome offers **Install app**; on iPhone, open it in Safari, then **Share → Add to Home Screen**. Settings → Phone app and notifications has the install button and turns push notifications on for that device. Reminders, job alerts and job emails then arrive as notifications, even when the app is closed. On iPhone, push only works from the installed app (iOS 16.4 or later).

Push needs VAPID keys. Generate them once with `npx web-push generate-vapid-keys`, then set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (e.g. `mailto:you@yourdomain.com`), and redeploy. Pushes go out when the scheduled jobs run (reminders, alerts, inbox sync) and when a forwarded email arrives. The service worker (`public/sw.js`) never caches pages or data; it only shows notifications and an offline page.

## Browser extension

The `extension/` folder is a Chrome extension (Manifest V3; also works in Edge and Brave). From any job page it:

- **Saves the job:** it reads the job details the page publishes (schema.org `JobPosting`, which most job boards and company careers sites include), falling back to the page title and description. You check the details, then save. If the job is already in Worksphere it's saved, not duplicated. Tick "Also start tracking it" to create the application or project too.
- **Fills application forms:** it puts your name, email, phone, city, location, website, current title and company into *empty* fields. It never fills passwords or file uploads, never overwrites what you've typed, and never submits.

Permissions are minimal: `activeTab` and `scripting` (it can only read the page you're on, and only when you click), plus `storage` for its settings. It talks to `/api/ext/me` and `/api/ext/save` with a connection code. Users create codes in **Settings → Browser extension**, and only a SHA-256 hash of each code is stored; they can disconnect any browser there. The API only answers browser-extension origins (CORS).

**Install for testing:** `chrome://extensions` → Developer mode → **Load unpacked** → choose the `extension` folder. Change `DEFAULT_SITE` in `extension/config.js` to your live address (users can also type it on the connect screen). **Publishing:** zip the folder's contents and upload them to the Chrome Web Store developer dashboard (one-off $5 registration). You'll need the privacy policy URL and a short description of the permissions above.

## Hiring on Worksphere

Employers (any signed-in user) can post jobs and freelance projects that people apply to inside Worksphere.

1. **Write** a post in *Hiring → New post*: description, pay, cover letter (off, optional or required), an optional price quote for freelance projects, and up to 10 screening questions (written or yes/no).
2. **Review:** *Send for review* puts it in *Admin → Job posts*. An admin approves it, or sends it back with a note saying what to fix.
3. **Pay and publish:** once approved, the employer pays (default **£29 for 30 days**, set `JOB_POST_PRICE_PENCE`, e.g. `4900` for £49) through Stripe Checkout. Payment publishes it straight away: through the Stripe webhook, and also when the employer lands back on the post page. Admins can also *Publish free*.
4. **Apply:** the listing appears on Discover (source "Worksphere") with an **Apply on Worksphere** button. Applicants send their profile, a CV from Documents, a cover letter, answers and (for projects) a price and delivery time. It's also added to their own tracker.
5. **Manage applicants:** the employer moves each one through New → Shortlisted → Interview → Offer → Hired / Not selected. The applicant's tracker updates to match. Employers can also rate applicants (1 to 5 stars), keep private notes and message them.
6. **Messages and updates:** both sides get a bell notification, a phone push if they turned it on, and an email if email is set up.
7. Posts **expire** after 30 days (daily job), or the employer can close them early.

Payments need `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. The webhook (`/api/billing/webhook`) must send `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Everything is enforced in the database: employers can't set their own status or payment, notes and ratings are never visible to applicants, and only the two people involved can read messages and the CV.

## Reminders and notifications

- **Automatic reminders:** a follow-up date on an application, project or saved listing creates a reminder. Each interview creates one a day before. A saved listing with a deadline creates one two days before it closes. These stay in step with the dates you enter, are removed when the record is closed, and reopen if you move the date.
- **Your own reminders** from the Reminders page or any application page. You can snooze, complete and delete them (automatic ones can only be completed or snoozed).
- **Delivery:** when a reminder is due it becomes a notification under the bell. This happens for you whenever you load a page, and for everyone in the daily `/api/cron/reminders` job.
- **Email (optional):** set `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain you've verified in Resend). The job sends one email per person listing their due reminders and respects each person's email settings (instant/daily, weekly on Mondays, or off). For emails more often than once a day, call `/api/cron/reminders` with `Authorization: Bearer <CRON_SECRET>` from an external scheduler (e.g. every 15 minutes).

## Insights

Worked out from your own records and their status history: applications sent, how often you heard back, interview rate, offers, typical wait for a reply; proposals sent, reply rate, win rate and revenue logged; and a list of things that have waited two weeks with no follow-up set. Pro and Premium also get weekly activity and results by source. Nothing is estimated.

## Listing checks and employer information

Each listing page shows automatic checks of its wording and source:

- **Warning signs** (each shows the words that triggered it): asking for a fee or deposit, gift cards or crypto, bank or ID details, money or parcel forwarding, moving to WhatsApp/Telegram, big earnings for no experience, pressure or "no interview", a personal email address for a company, and reports from other users.
- **Good signs:** the listing comes from the employer's own careers page (Greenhouse, Lever, Ashby, SmartRecruiters), and for freelance clients, what the platform says about payment and identity verification.
- **Outcomes:** "Check carefully", "Good signs", "Some information available" or "Not enough information". The app never says a listing is safe or verified.
- **About the employer:** how many open listings they have here, which sites list them, when first seen, and your own past applications to them.

## Database design notes

- **One shared `opportunities` table** holds the common fields. Type-specific fields go in `employment_details`, `freelance_details`, `contract_details` and `internship_details`.
- **`opportunity_source_records`** keeps each source's original payload next to the canonical record, for provenance and re-ingestion.
- **Deduplication** uses a unique `dedupe_key` (a normalised hash) on ingested listings. `(source_id, external_id)` is also unique, so re-running a sync can't create duplicates.
- **Unknown stays unknown:** fields like `sponsorship_available` and `payment_verified` are nullable, and null means "the source didn't say", never "no".
- **Applications** use one table with a `kind` (`employment` or `freelance`) and a status check per kind, so the two pipelines stay separate but share history, documents and reminders.
- **Append-only tables:** `application_events`, `document_versions`, `email_events` and `audit_logs` reject updates.
- **Email tracking** stores `pixel_requested` as exactly that. Nothing in the schema can record a message as "read".
- **Storage** is private. Files live under `<user_id>/…` and are served through short-lived signed URLs.

## Security

- RLS on every table. The service-role key is used only in server code: account deletion now, and ingestion and webhooks in later milestones.
- Sessions are checked with `auth.getUser()` (verified by the Auth server) on every protected page, not just in the proxy.
- Redirects after sign-in only allow same-site paths.
- The password reset form gives the same answer whether or not an account exists.
- Security headers: HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a permissions policy.
- Plan entitlements live in `subscription_plans.limits` / `features` and will be enforced server-side, not in the UI.

## Payments (Stripe)

Plans and prices live in the `subscription_plans` table (Free, Pro £9/month or £90/year, Premium £19/month or £190/year). Stripe charges; the webhook updates the user's plan. Nothing else can change a paid plan.

1. Create a Stripe account for the business (Stripe supports UK businesses; it does not support businesses registered in Nigeria).
2. In Stripe (start in **Test mode**): **Product catalogue → Add product** for Pro and Premium, each with a monthly and a yearly recurring price matching the table. Copy each price ID (`price_…`).
3. **Developers → API keys**: copy the secret key.
4. **Developers → Webhooks → Add endpoint**: URL `https://YOUR-DOMAIN/api/billing/webhook`, events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid`, `invoice.payment_failed`. Copy the signing secret (`whsec_…`).
5. **Settings → Billing → Customer portal**: turn on cancelling, updating payment methods, and switching between your Pro and Premium prices.
6. Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_ANNUAL`, `STRIPE_PRICE_PREMIUM_MONTHLY`, `STRIPE_PRICE_PREMIUM_ANNUAL`.

Testing locally: install the Stripe CLI and run `stripe listen --forward-to localhost:3000/api/billing/webhook`, use the `whsec_` it prints, and pay with card `4242 4242 4242 4242`. If you change prices in Stripe, update the amounts in `subscription_plans` too so the plans page shows the right price.

Deleting an account cancels its Stripe subscription first.

## Email: forwarding and Gmail/Outlook

**Forwarding (works for everyone):** each user gets a private address (Settings → Email). Emails forwarded there are matched to their applications. It needs an inbound-email service; these steps use Postmark:

1. Create a Postmark server and open its **Inbound** stream. Either use the inbound address Postmark gives you (`abc123@inbound.postmarkapp.com`) or point an MX record for a subdomain (e.g. `in.yourdomain.com`) at `inbound.postmarkapp.com`.
2. Set the inbound webhook URL to `https://worksphere:YOUR_SECRET@YOUR-DOMAIN/api/email/inbound` (the password part is your secret).
3. Set `INBOUND_EMAIL_SECRET=YOUR_SECRET` and `INBOUND_EMAIL_DOMAIN` to either the subdomain (`in.yourdomain.com`) or the full Postmark address (`abc123@inbound.postmarkapp.com`).

Other providers can post JSON `{ to, from, from_name, subject, text, html, message_id, date }` with `Authorization: Bearer YOUR_SECRET`.

**Gmail and Outlook connect (Premium):** read-only access to the inbox; only job-related messages are kept. Tokens are encrypted (AES-256-GCM) with `TOKEN_ENCRYPTION_KEY`. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.

- **Gmail:** in Google Cloud, create a project, enable the **Gmail API**, set up the **OAuth consent screen** (External), and create an **OAuth client ID** (Web application) with redirect URI `https://YOUR-DOMAIN/api/integrations/gmail/callback` (and `http://localhost:3000/...` for local testing). Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. `gmail.readonly` is a restricted scope: while the app is in **Testing**, only the test users you list (up to 100) can connect. Opening it to everyone requires Google's verification, including an independent security assessment, which takes weeks and costs money.
- **Outlook:** in the Microsoft Entra admin centre, **App registrations → New registration** (accounts in any organisation and personal Microsoft accounts), redirect URI `https://YOUR-DOMAIN/api/integrations/outlook/callback`, add delegated Graph permissions `Mail.Read`, `User.Read`, `offline_access`, and create a client secret. Set `MICROSOFT_OAUTH_CLIENT_ID` and `MICROSOFT_OAUTH_CLIENT_SECRET`. Publisher verification is recommended before launch.

Inboxes are checked by the daily `/api/cron/email` job and by **Sync now**. Nothing changes on an application until the user confirms: emails from a record's saved contact are linked automatically; other matches are suggestions in **Job emails**; status changes are offered as a button.

## Admin

`/admin` (admins only; others get a 404): overview numbers and sources needing attention; **Users** (search, set a plan by hand for support or testing, grant/remove admin); **Reports** (remove a listing or close reports); **Sources** (switch on/off, edit employer lists); **Logs** (each scheduled job run and the audit log). Every admin change is written to the audit log.

## Scheduled jobs

- `/api/cron/verify` daily: checks listings are still open (see "Only open jobs").

| Path | What it does | Schedule in `vercel.json` |
|------|--------------|---------------------------|
| `/api/cron/ingest?source=<key>` | Fetches one job site (one entry per site) | twice a day, each site in its own hour |
| `/api/cron/reminders` | Turns due reminders into notifications and sends reminder emails | daily 07:43 UTC |
| `/api/cron/email` | Syncs connected Gmail/Outlook inboxes | daily 08:11 UTC |

All need `Authorization: Bearer CRON_SECRET` (Vercel adds it automatically). Vercel's free plan runs each once a day; for more often, call them from an external scheduler. Each run is recorded in Admin → Logs. `/api/health` reports whether the database is reachable and which features are switched on (no secrets), for uptime monitoring.

## Going live checklist

1. Supabase: run `npx supabase db push --remote`; set **Authentication → URL Configuration** to your domain (plus `https://YOUR-DOMAIN/**` in redirect URLs); connect custom SMTP; consider the Pro plan for daily backups.
2. Vercel: import the repo, add every environment variable from `.env.example` (never the `NEXT_PUBLIC_` prefix on secrets), set `NEXT_PUBLIC_SITE_URL` to your domain, set the function region next to your database, add your domain.
3. `CRON_SECRET` set; check Admin → Logs after the first night.
4. Stripe in live mode: live keys, live prices, and a live webhook endpoint (repeat the Stripe steps).
5. Email: Resend sender domain verified (`RESEND_API_KEY`, `EMAIL_FROM`), Postmark inbound pointed at production.
6. AI: a paid key (Anthropic or OpenAI) rather than a free tier, so users' data isn't used for training.
7. Have the privacy policy and terms reviewed; they must mention Stripe, your AI provider, Postmark/Resend, and Gmail/Outlook access if you offer it (Google requires a privacy policy that covers Gmail data).
8. Make yourself an admin and check `/api/health` returns `"ok": true`.

## Deployment (Vercel + Supabase)

1. Push the repo to GitHub. CI runs lint, typecheck, tests and the build on every push.
2. Import the repo in Vercel and add the environment variables from the table above.
3. Run `npx supabase db push --remote` against the production project, then repeat the Auth configuration in step 3 with your production domain.
4. In Vercel, set **Settings → Functions → Region** to match your Supabase region (Ireland, eu-west-1 → `dub1`, which this project uses; London → `lhr1`; Frankfurt → `fra1`) so database calls stay fast for users worldwide.
5. Vercel provides HTTPS automatically. Add your custom domain under Project → Domains.

**Rolling back:** in Vercel, redeploy the previous deployment ("Promote to Production"). Database migrations only move forward, so to undo a schema change, write a new migration that reverses it. Back up with Supabase's daily backups (Pro plan) or `npx supabase db dump` before risky migrations.

## External services

| Service | Needed for | Status |
|---|---|---|
| Supabase | Database, auth, storage | Required now |
| Google OAuth (via Supabase) | "Continue with Google" | Optional |
| Job/freelance sources | Discovery | Milestone 3. Each is reviewed for terms and permissions first. |
| LLM provider (Gemini, Anthropic or OpenAI) | AI drafting and CV analysis (only the user's own profile and the listing are sent) | Milestone 5, optional |
| Resend (or similar) | Notification emails | Milestone 6 |
| Gmail / Microsoft Graph APIs | Inbox connect (needs Google/Microsoft app verification for public use) | Built, optional |
| Stripe | Subscriptions | Built, optional |
| Postmark (or similar) | Email forwarding address | Built, optional |

## Known limitations

- "Best match" sorting ranks the 300 newest results that fit the filters, not the whole database.
- Employer boards only cover the companies listed in their config; there is no public directory of every company. SmartRecruiters is capped at 100 jobs per company per run because each job needs its own request.
- On Vercel's free plan, push notifications for reminders go out when the daily reminder job runs, not at the exact minute.
- On Vercel's free plan, scheduled jobs run once a day, so reminder emails go out once a day. In-app reminders appear as soon as you open the app.
- Supabase's built-in email sender is rate-limited and doesn't allow custom templates. Its default confirmation links only work in the browser where the person signed up. Before launch, connect custom SMTP (e.g. Resend) in **Authentication → Emails → SMTP**, then apply the templates in `supabase/templates/`.
- Gmail connect needs Google's verification before the public can use it (see below). Until then, only test users you add in Google Cloud can connect.
- Admin plan changes are for support and testing; paying customers' plans are changed in Stripe.
- The privacy policy and terms are drafts. Have them reviewed before launch, especially for UK GDPR and Nigeria's NDPA if you serve users there.

## Troubleshooting

- **"Connect a database to continue"**: `.env.local` is missing the Supabase URL or anon key. Restart `npm run dev` after editing it.
- **Confirmation link says "invalid or expired"**: check that the email templates were updated (step 3) and that `/auth/confirm` is in Redirect URLs.
- **Not receiving emails**: Supabase's default sender is rate-limited. Set up custom SMTP, or check http://localhost:54324 when running locally.
- **"Account deletion isn't available yet"**: set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
- **`supabase db push` fails on storage policies**: make sure you're on a current Supabase CLI (`npx supabase@latest`).

## Error alerts (Sentry)

Set `NEXT_PUBLIC_SENTRY_DSN` in Vercel (from your Sentry project's Client Keys page) and redeploy. Errors on the server, in the browser and in scheduled jobs are sent to Sentry, which emails you when a new one appears. Only errors are sent: no performance tracing, no session replays, no IP addresses or cookies. Without the DSN, Sentry stays off.
