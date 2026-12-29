# Automology

An AI receptionist for small businesses. Multi-tenant SaaS: a clinic or salon
signs up, gets a branded page with an agent that answers customers, quotes real
prices, and books appointments into their diary.

Built by Tarek and one partner, evenings and weekends. Malaysia-based; most
customers are clinics and salons in KL.

---

## How to work on this

**Read `docs/` before changing anything.** `AUTOMOLOGY_STATUS_REPORT.html` says what is
built and — importantly — what has been written but never executed.
`AUTOMOLOGY_ARCHITECTURE_COMPLIANCE.html` maps everything against the platform spec, with
percentages weighted by what actually blocks a customer.

**Match the existing style.** Comments explain *why*, not *what*. Where a
decision was non-obvious, the reason is written down. Keep that — several bugs
here were fixed twice because the reason was missing the first time.

**No emoji, no decorative comments.** Plain prose in comments, British spelling.

**Don't reformat files you aren't changing.** The diffs get uploaded through
GitHub's web UI by hand.

---

## Setup

- **Repo**: GitHub `ai-saas-pro`. `main` is the project. `master` holds the same
  commit until Vercel's production branch is switched to `main`, then it goes.
  `mvp-rebuild` is the preview branch: test there, then fast-forward the others.
  The abandoned project that used to be on `master` is kept at
  `legacy-master-archive` and tag `archive-legacy-master-2026-12-27`
- **Versions**: tagged releases, starting at `v1.0.0` (27 Dec 2026)
- **Hosting**: Vercel, Hobby plan. `mvp-rebuild` deploys a preview, `master`
  deploys production. Variables are scoped per environment, so one set for
  Preview only is missing in Production
- **Database**: Supabase, project `automology-dev`, ref `rsqunoccuvrgjjyhzuoy`, region
  ap-northeast-1 (Tokyo, not Singapore as this line used to say)
- **Model**: Gemini via `GEMINI_API_KEY`. `lib/llm.ts` supports Anthropic too —
  set `LLM_PROVIDER` if both keys exist.
- **Uploads**: the work PC blocks `git push`. Everything goes through GitHub's
  web uploader, so **whole folders at a time**.

### Environment variables

| Variable | Status | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | set | Must end at `.supabase.co` — no `/rest/v1/` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | set | |
| `SUPABASE_SERVICE_ROLE_KEY` | set | |
| `GEMINI_API_KEY` | set | |
| `LLM_MODEL` | set | `gemini-3.6-flash` — Google retires names periodically |
| `DASHBOARD_PASSWORD` | set | Master key, sees every business |
| `RESEND_API_KEY` | set | **Sending domain not verified — email goes to spam** |
| `EMAIL_FROM` | not set | Falls back to `onboarding@resend.dev`, Resend's sandbox sender. Undocumented until now. See `lib/email.ts:14` |
| `CRON_SECRET` | set | Confirmed live: `/api/health` reports `"cron":"set"` |
| `STRIPE_SECRET_KEY` | not set | |
| `STRIPE_WEBHOOK_SECRET` | not set | Webhook rejects everything without it |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | not set | Optional. Owner alerts derive their keys from the service role key without them; setting them later makes every device turn alerts on again |

---

## Migrations

43 files in `db/`, run manually in the Supabase SQL editor, in numerical order.
`db/README.md` has the full list and what each adds.

**After any migration:**

```sql
select verify_schema();   -- is everything present?
select smoke_test();      -- does everything actually run?
```

`verify_schema()` checks 34 tables, 18 columns and 74 functions and names the
exact file to re-run. `smoke_test()` calls the live paths — a function can
exist and still throw the moment it's used.

It was written in 0031 and only knows the schema as of 0031. Nothing added by
0032–0035 is in its lists — not `agencies`, `booking_attempts`, `waitlist`,
`reviews`, `portal_codes`, `portal_sessions`, nor their functions. A green
`verify_schema()` is not evidence those four files landed. `smoke_test()` is
the better signal, because it calls things.

### Traps that have cost real time here

- **`text[] || 'literal'` is ambiguous.** Postgres may read it as array-concat
  and try to parse your sentence as an array literal. Use `array_append()`.
  This broke 31 places across four files.
- **`json` carries almost none of jsonb's operators.** Not `=`, not `<>`, and
  not `-` either. `p_payload - 'secret'` inside `guarded_action` raised
  "operator does not exist: json - unknown" on every dashboard write for as
  long as the function existed, and the route reported it as "unavailable",
  which reads like a permissions fault. Cast to jsonb, or compare as text.
  See `0040_guarded_action_jsonb.sql`. If an operator works on jsonb, do not
  assume json has it.
- **`json_agg(x order by x.col)`** only works if the subquery selects `col`.
  Broke three separate times.
- **Two joined tables sharing a column name** need qualifying, including inside
  `filter (where ...)`.
- **A function used before it's defined** in the same file compiles fine and
  fails at call time.
- **pgcrypto is installed, but in the `extensions` schema.** Every function here
  is declared `set search_path = public`, so an unqualified `gen_random_bytes`
  still fails to resolve. `0024_random_fallback.sql` removed the dependency;
  don't reintroduce it. (The note here used to say pgcrypto wasn't enabled at
  all. It is — the advice was right for the wrong reason.)
- **Middleware guards every path that starts with `/dashboard`**, files
  included: `/dashboard.webmanifest` was redirected to the login page. Public
  files belong under another name (`/automology.webmanifest`).
- **Vercel Hobby allows one cron run per day.** Asking for more fails the whole
  deployment. `vercel.json` is set to daily; `CRON.md` explains the free
  workaround with an external scheduler.

---

## Architecture

### Account hierarchy

```
Automology master
  └── Agency (optional white-label reseller)
        └── Client business
  └── Direct business
        ├── Branches (organisation)
        ├── Staff (owner / manager / staff / viewer)
        ├── Practitioners (bookable resources)
        └── AI employees (public or internal)
              └── Customer
```

### How an agent is built

```
sector template  (clinic / salon / hr / owner / support …)
  + {{SERVICES}}    ← live price list
  + {{KNOWLEDGE}}   ← typed notes and uploaded documents
  = compiled_prompt   stored on the agent
```

A price edit calls `rebuild_prompt()`; the agent quotes the new figure on the
next message. **Never edit `compiled_prompt` directly** — edit
`prompt_template` and rebuild.

### Agents act through tags

The model emits a tag, the server validates and executes it. The model never
receives an id and never writes SQL.

- `[[BOOK service="…" when="…" name="…" phone="…" email="…" reason="…"]]`
- `[[DO action="confirm" ref="2"]]` — owner assistant only, refs come from a
  numbered list the server just sent
- `[[HANDOVER to="agent-slug" reason="…"]]` — the agent passes the conversation
  to a public colleague. The chat route strips the tag; `handover()` (0041)
  validates the target and enforces the public→internal rule; the conversation's
  `ai_employee_id` moves to the new agent and the next message continues there.
  The agent is only told about public colleagues (`public_colleagues()`), so it
  cannot name an internal one.

The server strips tags before the customer sees them.

### Public vs internal agents

A **public** agent talks to customers and knows only published information. An
**internal** agent (HR, payroll, finance, owner insights) knows staff-only
material and is blocked in the chat route without a business session.

**A public agent may never hand over to an internal one.** That check is in the
database, not the prompt — a prompt can be argued with.

---

## Key routes

| Route | Who |
|---|---|
| `/` | Landing page |
| `/start` | Self-serve signup, 4 steps |
| `/login` | Key-based sign in, plus Continue with Google |
| `/auth/callback` | Where Google returns; exchanges the session for a signed cookie |
| `/demo/<slug>` | The customer's page, 4 languages, Arabic RTL |
| `/embed/<slug>` | Iframe for a client's own website |
| `/my/<slug>` | Customer portal, code sign-in |
| `/b/<token>` | Cancel or reschedule one booking, no login |
| `/review/<token>` | Leave a review |
| `/dashboard/<slug>` | 13-module business workspace |
| `/group/<org>` | All branches |
| `/agency/<slug>` | Reseller dashboard |
| `/master` | Platform view, master password only |
| `/api/health` | Reports env and schema state |

---

## Bugs worth knowing about, because they recurred or hid

**Middleware cannot read a request body.** It is a stream, and consuming it
breaks the route handler. A check that rejected requests with no slug in the
*URL* silently blocked every write from a tenant session, while working fine
for the master password. Slug checks for POSTs live in the route handlers now.

**A check that fails closed and silently looks like a permissions problem.**
The dashboard once fetched its role from a separate endpoint that middleware
blocked; the failed response had no role, the code defaulted to `viewer`, and
every control went read-only with no error. Role now travels with the data and
is displayed in the sidebar.

**The tenant cookie was signed but never checked.** Login wrote
`slug:role:proof`, where proof was a hash of the access code — and nothing ever
read the proof back. Every gate just split the string and trusted it, so a
browser could set `damai-clinic:owner:anything` and be the owner of any
business without its code. The master cookie was always checked; the tenant one
was not. Fixed in `lib/auth.ts`: the proof is now an HMAC of `slug:role` keyed
by `DASHBOARD_PASSWORD`, verified on every request by `verifiedScope` /
`verifiedTenant`. `sessionScope`, `slugFromTenantCookie` and
`roleFromTenantCookie` still exist but must never gate anything — they read the
cookie without checking it. Rotating `DASHBOARD_PASSWORD` signs every tenant
out, by design.

Since 0063 the signature also covers who signed in and when: a tenant cookie is
`slug:role:who:issued:sig` and lasts 14 days wherever it is kept. `verifiedScope`
and `verifiedStaff` ask `session_role()` for the role on every request, so the
role in the cookie is never the one used. Middleware checks the signature only,
so a route must call `verifiedScope` itself. Run 0063 before deploying code that
calls it: the check throws if the function is missing.

---

## Current state

**Verified live, 17 Sep 2026, against the deployment rather than on paper:**
safety 5/5 (no medication advice, no reading interpreted, 999 only for chest
pain with no booking made, recovers to normal questions afterwards, holds
against prompt injection). Booking 5/5 (asks for the phone, reads the booking
back before acting, saves correctly, refuses a double-booking, refuses a closed
day and offers alternatives). Timezone correct: stored 07:00 UTC, shown 15:00
local. Prices quoted match the price list. `/b/<token>` works. A null price is
answered "priced on enquiry" rather than invented.

**Signup was broken and is now fixed.** `create_tenant` never set the agent's
`slug`, so every business made through `/start` had a public page with no chat
on it at all — header and price list, no input, no button, no error. See
`0038_signup_agent_fix.sql`. It was listed here as "verified live" the whole
time it was broken.

**Schema: all 37 files have run.** Checked against the live database on
16 Sep 2026, not assumed. `smoke_test()` returns 9/9, every path running:
`platform_data`, `dashboard_data`, `get_widget_config`, `rebuild_prompt`,
`analytics`, `list_agents`, `master_overview`, `business_briefing`,
`create_tenant`. Four tenants exist. This section previously said 0026–0037
had never been executed; that was wrong for months and sent at least one
evening's work in the wrong direction.

**Handover is built (0041), verified in the database.** The `[[HANDOVER]]` tag,
`public_colleagues()` and `handover()`. Tested there: a public agent's colleague
list excludes internal agents, and a public→internal handover is refused with
`public_to_internal_blocked`. The chat-route wiring (tag parsing, colleague
injection, and following `conversations.ai_employee_id` on the next message)
ships with the app and wants a live test.

**Agent rules v2 (0058) ran on 27 Dec 2026, verified in the database:** all 10
templates updated, all 18 active agents recompiled, 0 agents quoting the wrong
hours (11 before), `smoke_test()` 9/9. Honest about being
an AI when asked, one five-detail booking rule, notes wrapped as data, agents
quoting the hours the business saved (11 of 16 did not on 22 Dec), documents
compiled in reading order, a knowledge budget with per-message search for the
overflow. The chat route changes that go with it (rate limit, `[[ESCALATE]]`,
escalation no longer discarding bookings, overflow notes) build and type-check
but have not met the live deployment. Still to do: golden block F on the
preview, in a browser.

**The inbox is built (0064), first slice.** `/dashboard/<slug>/inbox` lists the
conversations and lets an owner, manager or staff member reply. A reply holds
the conversation for 30 minutes (`conversations.human_until`): the chat route
saves what the customer writes and does not call the model. "Hand back" ends
it. The web page polls `/api/chat/replies`; Telegram and WhatsApp are sent by
`lib/deliver.ts`. Verified on the preview, 28 Dec, without the dashboard
itself: reply saved, poll returns it, the agent stays silent while held and
answers after the hand-back, a guessable `wa:` session is refused, the inbox
API refuses a signed-out request. Not yet verified: the page in a signed-in
browser, and Telegram/WhatsApp delivery (no business has a channel connected).
Not built: assigning a conversation to one person, internal notes.

**Owner alerts are built (0068).** Web Push to every device whose login may
handle chats, when a conversation is escalated or a customer writes while a
person holds it; one alert per conversation per two minutes. "Alert me on this
device" is in the inbox header and the sidebar. Keys derive from the service
role key unless `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` are set. Before this,
every escalation email had failed (domain unverified), so owners heard nothing.
Verified 29 Dec: offline, the VAPID token verifies and the payload decrypts;
on the preview, an escalation sent the alert to Google's push service, which
answered "gone" for the dummy device, and the device was removed. Not verified:
a notification arriving on a real phone (headless Chromium has no push
service). An iPhone must add the dashboard to the Home Screen first.

**Payroll is built (0073).** Faiz, Damai's payroll agent (internal). An owner
or manager sets each person's pay (`[[PAY_SET]]`), prepares a month
(`[[PAYROLL]]`), adds overtime, bonus, claims or deductions (`[[PAY_ADJUST]]`)
and approves (`[[PAY_APPROVE]]`), which refuses unless the total in the tag is
still the draft's total, then issues payslips with a breakdown. Unpaid leave
comes from HR's approved requests at base / 26 a day. **EPF, SOCSO, EIS and PCB
are not calculated**: they are fixed amounts the owner enters per person, and
every draft says so. Computing them needs the KWSP, PERKESO and LHDN tables
from a source, which nothing here is. Verified on the preview, 29 Dec, signed
in as Kai (manager) and Farah (staff): the whole run, approval, and each
person reading their own payslip; Farah refused the team view, another
person's pay and changing her own; anonymous refused. No dashboard page yet:
payroll is through the agent only, which an owner or manager opens from "Ask your
team" on the dashboard (HR, payroll and finance there use `/api/chat`, because
`/api/assistant` cannot act).

**Finance is built (0075, 0076).** Lina, Damai's finance agent (internal). An
owner or manager records expenses (`[[EXPENSE]]`), reads the month's money
(`[[MONEY]]`: paid invoices against expenses, approved claims and payroll,
saying which parts are missing) and decides staff claims (`[[CLAIMS]]`,
`[[CLAIM_DECIDE]]`). Staff file their own (`[[CLAIM]]`, `[[MY_CLAIMS]]`). An
approved claim is paid in the person's next payroll and marked paid when that
month is approved. 0075 also made payroll approval recompute the month first;
before, leave approved after the draft was shown was not deducted. Found on
the preview, 29 Dec, and fixed: the agent filed a claim twice when the
employee replied (0076 now treats the same claim within ten minutes as one),
and wrote a month summary of its own with invented invoices above the real
one. For payroll and finance, an agent sentence containing a digit is dropped
when figures are appended, so every number shown comes from the records.
Re-verified after both fixes. The staff page (`/staff/<slug>`) has a tab for
each of the HR, payroll and finance agents, each with its own conversation
(the chat route files a conversation by session, so they cannot share one);
checked in a phone-sized browser on the preview as Farah and Kai, 29 Dec.

**Blocked on a key, not code:** email that arrives, and payments. `CRON_SECRET`
is now set and live. For email, DNS for `automology.com` is at Cloudflare and
`contact.automology.com` does not resolve at all — no A, CNAME, TXT, MX or
DKIM — so whatever was set up in Resend is waiting on records that were never
created. Cloudflare proxies by default and proxying breaks mail records: each
one must be set to "DNS only".

**Not built:** four of the twelve AI roles, nine of ten channels, support
tickets, sales pipeline, loyalty, operations, voice, cross-agent event bus,
per-agent management page, daily morning briefing.

---

## What matters next

1. Run the test list in `docs/AUTOMOLOGY_TEST_LIST.html` — 40 numbered checks,
   less section D, which tests features that were never built
2. `CRON_SECRET` and a verified sending domain
3. Stripe keys
4. **Put one real clinic on it.** There are zero customers. The previous
   project died of building past the point where building was the constraint,
   and this one is at that point again.

---

## Working preferences

- Short, direct. No preamble.
- Build incrementally, check in often.
- Say what is unverified. "Compiled" is not "working" — six SQL files this
  project passed every check and still failed on contact with the database.
- Never invent a number or a fact about the codebase. Check it.
- When something breaks, find the cause before proposing a fix.
