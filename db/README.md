# Migrations

Run these in Supabase → SQL Editor, **in numerical order**, one at a time.
Confirm each succeeds before starting the next.

A file that errors halfway applies everything before the error and nothing
after it. Postgres won't warn you, and the next five files will appear to work
while the app doesn't. That has cost more time on this project than any other
single thing.

## After any migration

```sql
select verify_schema();   -- is everything present?
select smoke_test();      -- does everything actually run?
```

`verify_schema()` checks 34 tables, 18 columns and 74 functions, and names the
exact file to re-run if something is missing. It was written in 0031 and knows
nothing about most of what came later, so a green answer says little about files
after that. `smoke_test()` is the better sign: it calls the live paths, and a
function can exist and still throw the moment it's used.

`/api/health` reports the same thing, so you can check from a browser.

## The order

| File | What it adds |
|---|---|
| 0001 | tables, RLS scaffolding |
| 0002 | salon demo tenant |
| 0003 | wallet functions |
| 0004 | isolation test |
| 0005 | domain whitelist |
| 0006 | salon prompt |
| 0007 | branding columns |
| 0008 | clinic tenant, medical safety prompt |
| 0009 | bookings, `[[BOOK]]` tag |
| 0010 | booking timezone fix |
| 0011 | dashboard data, price editor |
| 0012 | prompt rebuild fix |
| 0013 | template-based prompts |
| 0014 | thread view, escalations, booking actions |
| 0015 | public page data |
| 0016 | self-serve signup, sector templates |
| 0017 | multi-agent, HR/payroll/finance |
| 0018 | team, marketing, finance, settings |
| 0019 | editable settings, enforced roles |
| 0020 | knowledge, email, billing |
| 0021 | branches, audit log, automations |
| 0022 | custom domains, send queue, analytics |
| 0023 | practitioners, notifications, credentials |
| 0024 | removes the pgcrypto dependency |
| 0025 | platform_data fix |
| 0026 | row-level security |
| 0027 | document upload |
| 0028 | master portal |
| 0029 | owner insights agent |
| 0030 | customer self-service |
| 0031 | schema verification |
| 0032 | roles made visible |
| 0033 | agencies (white-label resellers) |
| 0034 | booking flow: contact details, manage link, near misses |
| 0035 | customer portal, waitlist, reviews |
| 0036 | internal functions taken off the public API |
| 0037 | the last three public functions closed |
| 0038 | signup gives its agent a slug |
| 0039 | accounts: one person, many businesses |
| 0040 | dashboard writes fixed (`json` and `jsonb`) |
| 0041 | one agent hands over to another |
| 0042 | `search_path` pinned |
| 0043 | signup offers public business types only |
| 0044 | consent at signup, Google link |
| 0045 | lost key by email |
| 0046 | terms acceptance recorded |
| 0047 | a booking keeps its price — **see "A new database" below** |
| 0048 | a review only after the visit |
| 0049 | channels, WhatsApp first |
| 0050 | the public page names the public agent |
| 0051 | knowledge per agent |
| 0052 | price list for public agents only |
| 0053 | deeper rules, public agents |
| 0054 | deeper rules, internal agents |
| 0055 | booking requests in other words |
| 0056 | cancel, move and leave details in chat |
| 0057 | HR: leave and payslips |
| 0058 | agent rules v2 |
| 0059 | Telegram; row-level security on five tables |
| 0060 | `escalations.resolved_by` |
| 0061 | WhatsApp: each business its own Meta app |
| 0062 login_limit | limit on guessing keys |
| 0062 open_times | the diary's free times, for the agent |
| 0063 clinic_preparation | how to prepare for a service |
| 0063 session_role | sessions checked against the person, every request |
| 0064 | the owner answers from the inbox |
| 0065 | cost log for the staff assistant |
| 0066 | the project page |
| 0067 | team chat |
| 0068 owner_alerts | alerts to the owner's phone |
| 0068 outreach | reminders and other automatic messages, unsubscribing — not run on the live database on 29 Dec 2026 |
| 0068 reviews_waitlist_account | reviews, waiting list, customer account — not run on the live database on 29 Dec 2026 |
| 0068 expire_old_queue | **changes existing rows.** By hand, once, before switching the reminders on; not needed on a new database |
| 0069 groups_agencies | what a group or agency may open; adding a client and a group's key repaired |
| 0069 live_functions | nine functions that existed only on the live database |
| 0070 | unread messages in team chat |
| 0071 | files for the project page |
| 0072 | the platform's own mailbox |
| 0073 | payroll: pay records, a monthly run with approval, payslips with a breakdown |
| 0074 | questions, feedback and guides on the project page |
| 0075 | finance: expenses, staff claims paid through payroll, the month's money; payroll approval recomputes first |
| 0076 | finance: the same claim or expense twice within ten minutes is one |
| 0078 | project page: updates by email, and room for the design answers |
| 0079 | the chats page lists customers' chats only |

Several numbers are used twice, because more than one piece of work was under way
at once. Files that share a number do not depend on each other and run in the
order of their names. 0073 (payroll) was applied to the live database on
29 Dec 2026; its file comes with that work.

## A new database

Run `0069_live_functions.sql` once straight after 0046, and again in its turn.
0047 edits `today_briefing` in place, and that function is in no earlier file, so
without it 0047 stops with an error. Nobody has rebuilt from these files yet: this
comes from reading them against the live database.

Some files edit a function where it stands instead of holding the whole of it
(0047, 0048, 0050). For those, the newest full text in this folder is older than
what is live, and that is expected. To see what is live:

```sql
select pg_get_functiondef('public.today_briefing(text, integer)'::regprocedure);
```

## Groups and agencies

There is no page for creating these. An agency adds its own clients on its page;
the rest is done here. Each `create` answers with the key to sign in with.

```sql
-- a chain with several branches
select create_organisation('{"name":"Seri Clinics","email":"owner@example.com"}');
select add_branch('seri-clinics', 'owner',
  '{"name":"Seri Subang","sector":"clinic","branch_label":"Subang Jaya"}');

-- a reseller
select create_agency('{"name":"Kilat Digital","email":"hello@example.com"}');

-- a business that exists already joins a group, or an agency
update tenants set branch_label = 'Puchong',
  organisation_id = (select id from organisations where slug = 'seri-clinics')
 where slug = 'seri-puchong';
update tenants set agency_id = (select id from agencies where slug = 'kilat-digital')
 where slug = 'salon-melati';

-- and leaves again. The business keeps everything; the group or agency can no
-- longer open it, from the next request on.
update tenants set organisation_id = null, branch_label = null where slug = 'seri-puchong';
update tenants set agency_id = null where slug = 'salon-melati';
```

An agency's manager or agent opens a client's dashboard as its owner; an agency
viewer only looks. Somebody who works for a group has the same role in every
branch.

## If something breaks

1. Read the error. It names the column or function.
2. `select verify_schema();` — it tells you which file to re-run.
3. Every file is `create or replace` and safe to run again.

## Known traps hit on this project

- **pgcrypto isn't enabled** on every Supabase project. `0024` removes the
  dependency. Symptom: `gen_random_bytes does not exist`.
- **`json` has none of `jsonb`'s operators**: not `||`, `?`, `-` or `=`. Cast
  first. Symptom: `operator does not exist: json || json`.
- **`json_agg(x order by x.col)`** only works if the subquery selects `col`.
  Broke three times. Symptom: `column x.col does not exist`.
- **Two joined tables sharing a column name** need qualifying. Symptom:
  `column reference "status" is ambiguous`.
- **A function used before it's defined** in the same file. Postgres allows the
  definition but fails at call time.
