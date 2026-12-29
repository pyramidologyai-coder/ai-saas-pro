# Automology — Build Roadmap (full)

**As of 28 October 2026** · For: Tarek + partner · Pace: ~2 hours/day

The complete picture: every item from the platform spec (168 items across 4
tiers), plus a **live-reality overlay** where today's testing disagrees with
the status docs, plus the **design workstream** running in a separate chat.

---

## Latest — 6 December 2026 (newest; read before the Oct plan below)

Captured so nothing discussed gets lost. Items are in priority order as agreed
with Tarek.

A plain-words status snapshot of this date, with a verified/built/not-built
table, is in `docs/STATUS_2026-12-06.md`. A 16-slide deck telling the same
story (problem, solution, market, honest opinion) was published as a Claude
artifact, "Automology — Where We Are".

**Going live (27 Dec 2026) — investor demo 1 January 2027**
- 🟢 **Project status page, 28 Dec: `/project`** (`db/0066_project_page.sql`, run live).
  What is done, what is left, agents, pricing, design, system and security, with
  live counts. The owner opens it from Platform, edits the text there and makes a
  personal link for each person. The text is in `project_sections`, not in this
  repository, because the repository is public. Update it when things change.
  Since 29 Dec it also shows the five designs (`/project/designs`, with votes and
  notes) and a card for each kind of AI employee: what it knows, what was done, and
  its answer time counted from `ai_decision_log` (`db/0071_project_files.sql`, run
  live). The design page and its pictures are in `project_files`. HR's and business
  insights' answers are not timed until the cost logging for them is released.
  Also 29 Dec: a full cost section, a dated list of changes, a guide per reader (one
  for somebody new, one for the CEO), and questions and feedback, which alert the
  owner's phone and wait for an answer on the page (`db/0074_project_questions.sql`,
  run live). Email alerts start by themselves once the mailbox is connected.
  Later on 29 Dec: tasks and test accounts for the team, the monthly bill line by
  line, design votes sent with one press, and updates by email. A reader leaves an
  address, or the owner adds it, and "Email what changed" sends the newest day
  (`db/0078_project_mail.sql`, run live). Until the mailbox is connected it opens
  the owner's own mail app instead. Never sent for real yet.
- ✅ **Clients can open their own payroll, finance and HR (30 Dec, preview).** These
  agents are for each client's staff and money, never for Automology's own. Staff
  have tabs on `/staff/<slug>`. An owner or manager presses "Ask your team", or
  "Talk to" on the agent's card. That window used `/api/assistant`, which could only
  explain; HR, payroll and finance now go through `/api/chat`, where they act.
  `0079` (run live) keeps those conversations out of the chats page. Checked with
  stand-in replies only: nobody has yet run it signed in as an owner.
- **`practice-clinic` and `practice-salon` are the team's test businesses.** Made
  29 Dec. Their keys are on the project page, for the team only. Leave them be.
- ✅ `main` created and `master` replaced with the real project. Old project
  kept at `legacy-master-archive`; `v1.0.0` tagged as a version to return to.
- ✅ **Production works (27 Dec, `v1.1.0`).** The Supabase, Gemini, model and
  dashboard password variables now cover Production as well as Preview, and the
  old project's Production `NEXT_PUBLIC_SUPABASE_URL` was deleted. Checked on
  `reportclinics.vercel.app`: health 200, prices quoted, medication refused,
  forged WhatsApp messages refused. Still unchecked: signing in as master.
- ✅ **Stale database reads fixed.** Next cached Supabase responses, so health
  said 58 conversations while the database held 60. `supabaseAdmin()` now sends
  no-store on every request.
- ⛔ `automology.ai` serves a separate one-page site from a different Vercel
  **account**, not just another project. Whoever holds that account has to
  release it. The Resend mail records go in at Namecheap, and the login we have
  shows no domains, so the right one still has to be found.
- ⚠️ **Cron jobs are switched off in Vercel, on purpose.** Email automations are
  on for `damai-clinic` and `pyramidology-4`, and old alerts are waiting in the
  outbox. Clear those before switching cron back on.

- 🟢 **Clean edges, no gradients, 28 Dec, preview.** The gradient was tried on
  27 Dec and Tarek did not like the shading. The receptionist now stands in a
  frame: a photograph untouched with the second colour as one line under it, or
  the Simple figure in the first colour on the second. Do not bring back glows
  or photographs that melt into the colour.
- 🟢 **The page's opening screen on a phone is the same room, 27 Dec, preview.**
  The receptionist fills the screen with the headline standing in it, so opening
  the chat changes only the words. The footer has the Simple man cut into it.
  - Fixed on the way: the page header never stuck to the top while scrolling;
    dark greens and reds were treated as black and lost their second colour.
  - Damai's saved colour is now deep forest `#0B3B2E` (was blue). Same database
    as production, so the live page has the new colour with the old design.
- 🟢 **The customer chat is a room, 27 Dec, on the preview only.** One component,
  `components/ChatRoom.tsx`, on the business's page and in the website widget.
  Their colour edge to edge; the Simple man greets large, then steps back into
  the wall; a photograph melts into the colour like a video call.
  - A saved booking arrives as a ticket (calendar file, change or cancel,
    directions) and refused times come with free ones as buttons. Both are drawn
    from the diary, not from the model's wording. Price list one tap away.
  - Fixed on the way: tapping a service on a phone sent the message into a
    closed chat; the widget's close button sat on top of Send on a computer;
    leaving and coming back emptied the chat.
  - Not yet checked: a real phone, and the calendar file in WhatsApp's or
    Instagram's own browser.
- 🟢 **Every page redesigned, 27 Dec, on the preview only.** No blue and no
  Geist (Tarek turned both down). Automology itself is black, white and Outfit;
  colour comes from the businesses, with the Simple man cut huge into it.
  Landing, sign-in, signup, dashboard, chats, customer pages, bookings, portal,
  reviews, staff, agency, group, master, 404 and error pages.
  - Fixed on the way: fields drew at 13px because their font rule was invalid
    (iPhones zoom on tap at that size); clients' shared links and tabs carried
    Automology's name; phone modules rail, opening hours, finance figures and
    the chats list broke on a phone; Copy buttons said nothing.
  - Checked in a browser with sample data at 390 and 1440 wide. Not yet checked:
    signed in with real data, on a real phone, or the email templates.
  - Before this round: branch `draft-geist-blue`.
- ✅ **Sign-in codes and money hidden by role (27 Dec).** Every role was sent
  the owner's and the team's codes. Codes now go to the owner only, money to
  owner and manager, cut on the server in `lib/role-view.ts`. Codes seen before
  this still work, so a real clinic should start with fresh ones.
- ✅ **WhatsApp and Telegram for paying businesses, and "mark paid" (27 Dec).**
  Messages to a business off trial were refused by the website check. Tested end
  to end with stand-ins for Meta and Telegram; not yet with a real number.
- ✅ **"Mark handled" in Chats never worked; fixed 27 Dec (`0060`).**
  `resolve_escalation()` wrote a `resolved_by` column no migration had added,
  so it failed on every call and no escalation had ever been closed. Applied
  live; verified through `guarded_action` as owner (resolves) and viewer
  (refused). Still worth one press of the button on the preview.

**Agents, chat and knowledge base review (22–27 Dec 2026, branch `claude/adoring-clarke-66rsmq`)**
Read against the live database, not the migration files. Merged into
`mvp-rebuild` 27 Dec.
- ✅ **`db/0058_agent_rules_v2.sql`** — ran on the live database 27 Dec, after a
  dry run inside a transaction forced to abort. Verified there: 10 templates
  updated, 18 agents recompiled, 0 hours mismatches, `smoke_test()` 9/9,
  `knowledge_search` not callable by anon. Golden block F still to run live.
  - agents told to deny being an AI now tell the truth when sincerely asked
    (spec constraint 8 said so all along);
  - the booking rule asked for five details but said to book after four;
  - five templates let the business's notes override the safety rules;
  - ⛔→✅ **11 of 16 active agents quoted the wrong opening hours** — re-seeding
    (0053/0055) and `add_agent` used the template default, not what the
    business saved. Damai's support agents said "closed Saturday";
  - uploaded documents compiled in scrambled order (chunks share a timestamp);
  - no cap on knowledge in the prompt: now 12,000 characters, with the overflow
    found per message by `knowledge_search()`.
- 🟢 **Chat route**: the TODO rate limit is built (20/min per conversation in
  the database, 60/min per address per instance); body fields type- and
  shape-checked; dedupe key scoped to the business; a deliberate
  `[[ESCALATE]]` tag; the escalation detector no longer throws away a booking
  when the message says "manager" or "refund", and no longer answers an Arabic
  or Malay customer in English when the agent already handed over in their
  language; overflow knowledge appended. Build and type check pass; **not run
  against the live deployment** (no keys in the review environment).
- 🟢 WhatsApp webhook fails closed without `WHATSAPP_APP_SECRET`; the owner
  alert email escapes the escalation reason (model-written now).
- 🟢 `scripts/check_templates.py` lints exported templates against the
  contract; `compile.py` and `lib/compile.ts` reject any tenant key that is not
  a business fact. Golden tests: new block F (#31–37).

**Depth programme — "make it worth paying for" (started 19 Dec 2026)**
Tarek's call: the product felt level-1 (agents answer, they don't *do*). Audited
and confirmed — only the public agent (booking) and the owner assistant (figures
+ confirm) took any real action; HR/payroll/finance were FAQ personas with no
identity, no records, no actions. Containment is strong though: verified live
that a public agent refuses out-of-scope, won't leak another business, and
resists prompt injection. Four levers agreed, to build one by one, each rolled
out and verified live:
  1. **Real agent actions — DONE, verified live 19 Dec.** Public agents can now,
     on the same tag→validate→execute contract as booking (0056):
     reschedule an appointment in chat, cancel one, capture a lead/callback with
     an owner alert, and recall a returning customer by name. Reschedule/cancel
     reuse the 0030 token functions, so every guard still holds. Verified
     end-to-end on the deployment: booked → moved (DB row + rescheduled_from) →
     cancelled; lead row created on a single-agent clinic (a multi-agent one
     correctly hands over to a colleague instead); recall returns the last visit.
     Also hardened a Gemini reasoning-leak: thought parts are dropped in
     `lib/llm.ts`, the chat route strips any stray tag fragment, and the action
     instruction now resolves the date and confirms before emitting the tag.
  2. **Make HR real — DONE, verified live 20 Dec.** The HR agent was a policy
     FAQ with nothing behind it. Now a staff member signs in with their own
     access code (`/api/staff/login`, a signed staff cookie mirroring the tenant
     one, `lib/auth.ts`) and the HR agent acts on real records, same
     tag -> validate -> execute contract as booking (schema `db/0057_hr_records.sql`):
     tells them their own leave balance; files a leave request (capped at what
     remains, owner alerted via outbox); reads back a payslip. An owner/manager
     on the same agent gets the team view and approves or declines a pending
     request by its number — approval is the only path that moves days into
     "used", in the same statement that flips the status. The staff id comes
     from the session, never the model, so nobody reads a colleague's balance.
     The gate at the top of the chat route now opens for a signed-in staff
     member too. Verified end to end on the deployment: Farah (staff) sees
     "annual 8 of 14 left", files 8-9 Jan 2027, Kai (manager) sees it pending,
     approves it, her balance moves to used 2; the gate still refuses an
     anonymous caller (`staff_only`). Demo staff seeded on damai-clinic.
     The employee-facing page is built too: `/staff/<slug>` (phone-first, same
     shell as the customer portal) — the staff member signs in with their code
     and chats with the HR agent; verified live in the browser (Farah signed in,
     saw "annual 8 of 14 left"). Payroll/finance are still only HR; a dedicated
     payroll agent is a later add. Lever 2 is complete.
  3. Proactive outreach — reminders, win-back, review requests, owner briefing.
  4. Employee inbox — owner chats with any of their agents, switches between them.

**Done this week**
- ✅ **Voice polish** (free/browser path): phone numbers are now read out in
  small digit groups ("plus six zero, three, …") instead of as one enormous
  number — the fastest robotic tell. Voice ranking also prefers the new
  "multilingual" neural voices. The browser voices are still device-capped; the
  real "not AI" jump is a paid cloud voice (ElevenLabs / Google / Azure), which
  needs a provider pick + key + per-use cost — teed up for Tarek, not built.
  Voice output is audio on the device, so it can't be auto-verified — Tarek to
  listen on his phone.
- ✅ **Stripe is live and verified end-to-end (19 Dec 2026, test mode).**
  `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` set in Vercel; `/api/health`
  reports payments + stripe_webhook "set". Ran a real test checkout against
  `sunrise-hair` (card 4242): `checkout.session.completed` reached the webhook,
  the signature verified against the `whsec_`, and `set_subscription` flipped the
  row `trialing` → `active` with `provider_customer` + `provider_sub` stored. No
  code change was needed — it was always a keys problem.
  One cosmetic gap: `subscriptions.amount` stays null on the initial `completed`
  event (the event carries no price); it would fill on a later
  `customer.subscription.updated`. Patch the webhook to store amount on
  completion if we want it tidy — not blocking.
- ✅ **Team view cards** (commit 39e3686): each AI employee in the dashboard
  is a staff card with the business's logo, a two-colour band, and open page,
  copy link, website code, WhatsApp and call (from `lib/reach.ts`). Internal
  agents say where they live. Second colour read from the logo
  (`lib/logoColour.ts`) when its host allows CORS, else derived. Checked with
  sample data on a local page; not yet seen with a real logo on the deployment.
- ✅ **Three looks, three scenes** (27 Dec, seen locally with test data, not yet
  on the live preview). The live design was kept as the base; the stamped
  backdrop is gone and the "Simple man looks" artifact was rejected.
  - Simple: jointed figure sitting on the chat, two flat brand colours. It must
    not dance.
  - Realistic: large portrait that changes expression with the conversation.
    Nadia, Layla and Marcus. Luca needs a three-expression sheet from Gemini.
  - Own photo: framed over a nameplate, never animated. New uploads are kept
    sharper; photos uploaded before this need uploading again to benefit.
  - Second round, same day: each look has its own typeface (`lib/lookFonts.ts`),
    Simple is a full-colour poster with the figure sitting on the phone's chat
    bar, realistic is a full-screen cover. The first round is kept as the branch
    `draft-three-looks`, at Tarek's request.
  - Third round, same evening, on the customer page: White page, black
    headline at full size, the receptionist filling the rest of the phone's
    first screen, prices set like a menu, today's hours marked. Archivo
    condensed for Simple, Geist for text and for faces; no serif, he hates it.
    Plain blues now pair with sky instead of violet. Seen locally with test
    data on phone, tablet and desktop, not on the preview.
  - Kept as branches: `draft-live-blue` (landing page as he likes it, and
    the customer page that was live until 27 Dec), `draft-poster` (the second round).
  - Production has the second round, the poster: it went out with 8a791c4 on
    the evening of 27 Dec. The third round is on `mvp-rebuild` only.
  - **The "blue and black" design Tarek prefers is our own landing page**
    (`app/page.tsx`), confirmed by his screenshot. It was first misread as the
    demo clinic's page. Its next level is on `mvp-rebuild`: same white, black,
    grey second half and one Ultramarine, much larger, Geist instead of
    Bricolage, Nadia filling the hero and on the phone's first screen. Signup
    and login follow it. Every other page of ours only changed font so far, and
    the signed-in ones (dashboard, chats, agency, master) have not been looked
    at in the new font.
  - Next: carry the same language into the dashboard, then the customer page.
- ✅ **Per-agent public links** (commit e4b0d6c): the dashboard linked each
  public agent as `/demo/<slug>?agent=<slug>`, but the demo page ignored the
  param, so every link opened the primary. Now the demo page reads it, shows
  that agent (name, face, greeting via widget-config), and the chat routes to
  it (first turn only, so a later handover sticks). The chat route already
  refused an internal slug. Verified live: `/demo/damai-clinic?agent=farah`
  greets and answers as Farah, not Nadia. `lib/reach.ts` builds the card links
  (page/embed/tel/wa.me). This is the backend half of the **Team view** — the
  cards themselves (company-card look, logo, colour-from-logo) are Design's, in
  `components/AgentCard.tsx`, slotting into the dashboard "agents" module.
- ✅ **Signup**: Google-aware, consent captured, Terms/Privacy pages, "email me
  my lost key" recovery, and signing up while already registered now logs you
  in instead of making a duplicate. (0044, 0045; committed)
- ✅ **WhatsApp channel**: inbound webhook + owner-gated connect/list route +
  `channel_connections`/`channel_target` (0049). Live; waiting on Meta keys to
  actually carry traffic.
- ✅ **Staff assistant console**: the docked dashboard assistant now fronts any
  *internal* agent (owner insights, HR, payroll, finance) with a switcher, not
  just the insights bot. `/api/assistant` takes an agent slug, requires
  `audience=internal`; owner-only powers (live figures, `[[DO]]` booking action)
  stay gated on `sector_id=owner`; whole route is owner/manager only. (commit
  5c8d904) Test agent "Hana" (HR) seeded on damai-clinic for the live test.
- ✅ **Customer page + looks** (verified on the preview, 6 Dec):
  - Simple figure dressed for the trade; four people: man, woman, man in
    shemagh + iqal, woman in hijab. **Movement** on/off per agent in "Change
    look" (`look.still`). Dashboard picker itself not seen live (needs login).
  - The look sets the page atmosphere: Simple = bold; portrait/photo = calm
    serif theme.
  - **Phone chat**: bar fixed at the bottom → full-screen chat sheet that
    opens on the receptionist, one-tap questions, Back closes it, no iOS zoom,
    keyboard-safe. Figure hops once on scroll-down (max every 3.5s).
  - **Bug fixed (0050)**: public page could show an *internal* agent's name
    (Damai showed "Hana"); `get_widget_config` now picks public + primary.
  - **Arabic dialects**: runtime rule in `/api/chat` mirrors the customer's
    dialect, with marker words for Gulf, Egyptian, Levantine, Iraqi. Tested:
    Egyptian, Gulf, Iraqi all answered in dialect; MSA stays formal.
- ✅ **Voice, free (browser)** on `/demo` and `/embed`: mic replaces Send when
  the box is empty; speaker switch reads replies aloud (off by default).
  Robotic voices are never used: no natural voice = no speaker. Prices/times
  spoken naturally ("80 ringgit", "6 pm", "6 petang"). Embed iframe now has
  `allow="microphone"`. **Not verified: speaking into the mic on a real phone**
  (test browser has no mic) and how voices sound on real phones.

**Agent presets + built-in KB (the "make it amazing" work) (L)**
- Tarek: the preset rules are too basic; every sector agent should be genuinely
  deep and sector-specific, with a strong **built-in KB** ("our own KB, many
  rules, by sector and business"). An uploaded **employee handbook** must feed
  the KB; businesses can also add their own KB entries.
- ✅ **Foundational KB bug fixed (0051):** no sector template carried the
  `{{KNOWLEDGE}}` placeholder, so typed notes and uploaded handbooks were stored
  but never reached any agent — the KB feature was dead. 0051 adds `{{KNOWLEDGE}}`
  to every template (and every live agent), scopes knowledge per agent
  (`agent_slug is null or = slug`), stamps uploads with their agent, and makes
  `rebuild_prompt` recompile **all** active agents, not just the primary.
- ✅ **Audience regression fixed (0052):** a side effect of 0051 handed internal
  agents (HR etc.) the customer price list. The one compiler (`rebuild_agent`)
  now fills `{{SERVICES}}` for public agents only. Verified live: HR agent has
  the handbook, not the medical prices; public receptionist has the prices.
- ✅ **Public sector rules rewritten (0053):** salon, restaurant, fitness,
  support and general templates brought up to the depth of the clinic one —
  persona, a sector-specific expertise/safety boundary (no skin/scalp advice;
  no injury/diet advice; allergen caution in the kitchen; no made-up policy in
  support), rich handover triggers, and a per-sector playbook of the situations
  that actually come up. Existing agents of those sectors re-seeded and
  recompiled; smoke 9/9. Clinic left untouched (verified-live medical safety).
- ✅ **Internal rules done (0054):** the staff templates were already strong
  (each has its confidentiality line); the real defect was a dead, empty "WHAT
  YOU KNOW" / `{{SERVICES}}` block left over after 0052 stopped giving internal
  agents the price list. 0054 removes it and adds a per-sector **"WHAT YOU HELP
  WITH"** playbook to HR, payroll and finance (framed the safe way — the policy
  and the process, never a person's record or figure). Owner left untouched —
  no `{{SERVICES}}` slot and its `[[DO]]` actions are load-bearing. HR agents
  re-seeded; smoke 9/9. This closes out the "make it amazing" preset work.
- ✅ **Booking-intent fix (0055):** "book a meeting" to the clinic agent got a
  bare "how can I help?" instead of the booking flow. Each customer-facing
  template now has a "recognising a booking request" clause mapping everyday
  words (meeting, slot, come in, see someone, table) to the booking flow, asking
  one clarifying line first. Verified live on the Damai demo — Nadia now asks
  "did you mean an appointment?"; emergency safety (chest pain → 999 only) still
  holds after the clinic-template edit.

**Bug — login sometimes fails (S)**
- Candidate cause: `/api/login` swallows a *transient* `resolve_key` DB error
  and returns "key doesn't match any business", so a correct key intermittently
  reads as wrong and works on retry (`app/api/login/route.ts:58`). Fix:
  distinguish a transient error (ask to retry) from a real no-match. Need
  Tarek's exact symptom to be sure (wrong-key message? dashboard bounces back?
  Google "Access blocked"?).

**Requested — answers + build (M–L)**
- **Voice in the assistant**: customer chat is done (above). Left: the staff
  console, and a paid natural cloud voice as an option (sits with the avatar
  add-on). Original note: voice-in/voice-out, multi-language dialogue.
  What it needs: browser Web Speech API (free, quickest — speech-to-text in, and
  text-to-speech out) for the website/dashboard; for phone/WhatsApp voice, a
  telephony + STT/TTS provider (later). Scope as: add mic + speaker to the chat
  widget and the staff console first.
- **Easy multi-channel access for customers** to reach their assistant:
  WhatsApp (done, keys pending) → **Telegram** (easiest next: one bot token, one
  webhook, reuse `channel_connections`) → a **phone/SMS** path (provider needed).
  Goal: low-effort, accessible.

**Queued (need a decision or keys)**
- **Tiered pricing "more functions = more pay"** + **admin plan/price/feature
  editor**: `plans` table exists (Trial/Standard/Multi) but `features` are
  marketing bullets, not enforced flags — entitlement enforcement does not
  exist. Needs Tarek's mapping of which function sits in which tier. (L)
- **Role-scoped employee access** to internal agents (staff limited to what
  their role should see). Natural sequel to the console. (M)
- **Offers/discounts** on plans + **profile approval** queue. (M)
- **Avatar as paid extra** (Design owns the plans display; one free generation
  per business; amount not set — no figure anywhere yet). Recommended: a few
  short looping clips generated once per avatar (Google video model, roughly
  $1–3 per avatar from secondary sources; confirm on Google's price page), not
  per-minute live lip-sync. **Blocked on Tarek: the one-time fee amount.**
- ✅ **Reply speed** (6 Dec): functions ran in Washington (iad1) while the
  database is in Tokyo, so each of ~17 queries per reply crossed the Pacific.
  `vercel.json` now pins functions to `hnd1` (Tokyo; Hobby allows one region).
  Chat went from 7.6–12.1s to 2.2–3.8s; widget-config from 2.3s to ~0.5s.
  What is left is model time (1.4–3.1s). Next step if wanted: stream the reply
  so the first words appear in under a second.
- **Figure builder** ("create your own"): pick hair, clothing, colours. Later.
- `demo-dental-kl` has an **empty price list**; its "How much is a
  consultation?" suggestion triggers a staff escalation. Add services before
  showing it to anyone.

**Keys Tarek is providing (expected ~7 Dec)**
- 🔑 Stripe (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) · Meta WhatsApp
  (`WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, send token) · Resend DNS at
  Cloudflare ("DNS only") · Google OAuth consent-screen fix. I verify each live
  when set.

**Domain finding (21 Dec, from public DNS, not yet confirmed by Tarek)**
- `automoltgi.ai` does not exist (NXDOMAIN); almost certainly a typo.
- `automology.ai` does exist: DNS at Namecheap (not Cloudflare), root A record
  at 216.198.79.1 (looks like Vercel), Google Workspace mail (MX, SPF and a
  Google DKIM key present). No Resend records and no DMARC yet.
- So the Resend step is probably "add records in Namecheap Advanced DNS", not
  Cloudflare, and the earlier `contact.automology.com` plan may be moot. The
  Cloudflare "DNS only" warning applies only if the domain stays on Cloudflare.
  Needs Tarek to confirm which domain he bought.

**Environment**
- C: drive filled up (both sessions paused file writes); Tarek freed space
  (~2.6 GB) on 6 Dec. There is an untracked duplicate repo folder
  `ai-saas-pro-mvp-rebuild/ai-saas-pro-mvp-rebuild/` (older snapshot, not in
  git, never deployed) that only adds noise to local typechecks.

> **Read this first.** The status docs (`AUTOMOLOGY_ARCHITECTURE_COMPLIANCE.html`,
> `STATUS_REPORT`) mark an item "Built" when the code is **written and compiled**
> — roughly a third have never run against the live database. Two items they
> call "Built / verified" do **not** work on the live site today (see the
> reality check). Trust the live site, not the doc.

## Legend

- ✅ **Live** — verified working against the deployment today
- 🟢 **Built** — written & compiled; not re-verified live ("compiled ≠ working")
- 🟡 **Partial** — some of it exists (data model, or a module shell)
- ⛔ **Broken** — exists but does not work right now
- ⬜ **Not built**
- 🔑 **Blocked on a key/account**, not code
- Effort: **S** ≈ one session (≤2h) · **M** ≈ 2–3 sessions · **L** ≈ 4+ sessions

---

## Live reality check — where the docs are wrong

These are the gaps between "the doc says" and "I tested it today." This is the
part that actually matters.

| Item | Doc says | Live truth today |
|---|---|---|
| **Bookings save** | Built, verified | ⛔ **Broken** — agent says "booked", 0 rows saved. Fix (token limit) pending a clean deploy. |
| **Unified inbox** | Built | 🟡 `/dashboard/<slug>/inbox` since 0064 (28 Dec): read and reply, 30-minute hold, hand back. No notifications or assignment yet. |
| **Signup business types** | Self-serve signup: Built | ⛔ Also offers **internal** roles (owner/finance/hr/payroll) as public business types. |
| **Google on login** | — | ⛔ Button missing on the live page (backend works; old build deployed). |
| **Reminders / automations** | Needs `CRON_SECRET` | 🔑 `CRON_SECRET` is now **set** — so reminders are unblocked on the key, still blocked on email delivery + Vercel's 1-run/day limit. |

---

## Score (from the spec, weighted by what blocks a paying customer)

- **MVP / must-have: 22 of 24** — *but one of those 22 ("bookings save") is broken live, so treat it as 21 until we verify the fix.*
- **Necessary: 19 of 26**
- **Important (full platform): 21 of 44**
- **Later (scale/enterprise): 23 of 74**

The headline is honest: **almost done with the thing you can sell**, a third of
the way through the full platform. The two true must-have gaps are a Stripe key
and running the test set — *after* booking is fixed.

---

## By page

### `/` — Landing · ✅ loads · 🟢 design refresh in design chat
### `/start` — Signup · ✅ works · ⛔ offers internal roles as business types **(S)**
### `/login` — Sign in · ✅ key login · ✅ Google backend · ⛔ Google button missing live **(S)**
### `/auth/callback` — Google return · 🟢 exists, full sign-in not verified **(S)**
### `/demo/<slug>` — Customer page · ✅ renders, prices, hours, safety · ⛔ booking save · 🟢 4 languages + Arabic RTL (unverified) **(S)**
### `/embed/<slug>` — Website widget · 🟢 exists, not verified on a real site **(S)**
### `/my/<slug>` — Customer portal · 🟢 built (ahead of spec), not verified **(S–M)**
### `/b/<token>` — Cancel / reschedule · 🟢 worked in Sept; depends on bookings saving **(S)**
### `/review/<token>` — Leave a review · 🟢 built, not verified **(S)**
### `/dashboard/<slug>` — Business workspace · 🟢 data path runs; UI unverified (needs master password) **(M)**
### `/group/<org>` — Branches · 🟢 built, not verified **(S–M)**
### `/agency/<slug>` — Reseller · 🟢 built, isolation proven in DB, UI not verified **(M)**
### `/master` — Platform view · 🟢 built, overview runs, not verified live **(S)**
### `/api/health` — Status · ✅ works

---

## The 12 AI roles

- ✅ **Live:** Receptionist
- 🟢 **Built:** Customer Support, HR Assistant, Finance Assistant (+ extras: Payroll, Business Insights)
- 🟡 **Partial:** Marketing Manager (module only), Social Media Manager (module only), Review Manager (data only)
- ⬜ **Not built:** Executive Assistant, Sales Manager, Loyalty Manager, Operations Manager, Voice Agent

## The 10 channels

- ✅ **Live:** Website chat, Embedded widget
- 🟡 **Modelled** (conversation carries a channel + inbox filters by it; adding one = a webhook that writes a row): WhatsApp, Instagram, Facebook/Messenger, Email, SMS, Telegram, TikTok, Web forms
- ⬜ **Not built:** Voice calls
- Priority order for us: **WhatsApp** (where KL customers are) → Telegram (easiest) → Instagram

## Business workspace — 22 modules

- 🟢 **Built:** Home, Calendar/Bookings, Knowledge Base, AI Workforce, Business Settings, Team & Access, Analytics, Finance & Wallet, Integrations, Audit Log, Branches, Billing, Reviews, Automations, Marketing
- 🟡 **Partial:** Channels, Customers/CRM (records but no screen), Social Media, HR (agent only)
- 🟡 **Inbox:** first slice live on the preview (0064); see CLAUDE.md for what is verified
- ⬜ **Not built:** Support Tickets, Sales Pipeline, Loyalty, Operations, Voice & Calls

## Master admin — 16 sections

- 🟢 **Built:** Command Centre, Agencies, Businesses/Tenants, Platform Health, Audit Logs
- 🟡 **Partial:** Wallets & Billing, Model Routing / AI Costs, AI Workforce Catalogue, Sector Packs, Plans & Entitlements, Integrations, Events & Automations
- ⬜ **Not built:** Channels & Providers, Security & Compliance, Versions & Releases, Deployment Approvals

## Agency dashboard — 13 sections

- 🟢 **Built:** Overview, Clients, Onboarding, Branding, Usage & Billing, Client Performance, Team & Permissions
- 🟡 **Partial:** Packages & Pricing, Audit Logs
- ⬜ **Not built:** Workforce/Sector/Knowledge templates, Support cases
- ✅ All seven agency isolation restrictions hold (proven by `test_agency_isolation()`)

## Later tier (scale/enterprise — none block a customer)

Per-agent management page (6 of 18 sections) · Cross-agent event bus ⬜ ·
Intent/sentiment scoring ⬜ · Per-agent KPIs ⬜ · Sector packs (6 of 12) ·
Department Lead role ⬜ · Ordered escalation chain 🟡 (notifies everyone at
once) · Customer tags/loyalty/orders ⬜ · Request traces / dead-letter queue /
latency ⬜ · Long-term agent memory 🟡 (last 10 messages only) · Recurring
appointments, PDF invoices ⬜ · Social login / 2FA / file storage ⬜

---

## Design workstream (the separate design chat)

A parallel track. It produces the **look**; the result is uploaded to the same
pages here, so it touches several of the pages above.

- 🟢 **In progress (design chat):** premium, "alive" redesign — references Attio / Sintra / Marblism / Zendesk.
- Pages it will replace: **`/` landing, `/login` (Google-first), `/demo/<slug>` customer page**, and dashboard polish.
- Includes **realistic avatars** for the agents (generated images, not cartoons).
- ⬜ **Not done / our dependency:** each redesigned page still has to be **deployed** (same GitHub upload path), and the login redesign is what finally puts the Google button live.
- ⚠️ **Coordination risk:** both this chat and the design chat can edit the same page files. Whoever uploads last wins — agree who owns which file before uploading.

---

## Team chat

- 🟢 **One group for people and AI employees** (0067, 28 Dec) — dashboard, Team chat;
  employees join at `/staff/<slug>` with their own code. Pick who answers or write
  `@Name`; agents can call each other in, five replies at most. Owner insights,
  payroll and finance are kept out, because every employee reads the room.
  Tested against a stand-in model; real Gemini replies still want a look.
- ⬜ No notification when somebody writes: the chat has to be open. **(M)**

---

## Connections & infrastructure

- ✅ **Payments (Stripe)** — connected and verified live end-to-end (19 Dec, test
  mode). See the detailed note higher up.
  Starting a checkout needs the business's owner or manager, signed in (28 Dec);
  before that the route checked nobody.
- 🔑 **Email deliverability** — key set, sending domain unverified → spam.
  Diagnosed 19 Dec: Resend has **two subdomains, both "Failed"** —
  `support.automology.com` and `contact.automology.com` — because their DNS
  records were never added. Plan: use **`support.automology.com`**, set
  `EMAIL_FROM = Automology <hello@support.automology.com>`. Sending needs three
  records in the `automology.com` Cloudflare zone, all **DNS Only (grey cloud)** —
  two are **CNAME** (`rsend.support` → `rsend-apne1.forge.rmta.net`,
  `send.support` → `send.forge.rmta.net`) so proxying would break them — plus the
  DKIM TXT at `resend._domainkey.support` (`p=…` from the Resend page). Skip the
  MX "receiving" record (not needed for sending, and it conflicts). Root
  `automology.com` carries `v=spf1 -all` and an unrelated inbound MX to
  twsolutions — leave both; Resend sends via the subnub so they don't matter.
  **Blocked: Tarek's current Cloudflare login has no edit rights on the
  `automology.com` zone.** Needs the owning account, or a Member invite with DNS
  edit. ~5 min once in. **(M, partner's Cloudflare)**
- 🔑 **Supabase paid upgrade** — free tier pauses when idle (caused the 3-week blackout). **(S)**
- ⚠️ **Automations run once/day** on Vercel Hobby; external scheduler is the free workaround. **(S)**
- ⬜ **Error monitoring** — failures are currently silent. **(M)**
- ⬜ **Backups** beyond Supabase default · ⬜ **Staging environment** · ⬜ reads still use service_role (RLS bypassed server-side).
- ⬜ **Clean mock data** — remove junk tenants (`isolation-test`, `pyramidology`, `pyramidology-2`, test demos); keep Aurora, Halo, Forge, Sunrise. **(S)**

---

## The plan — 2 hours a day

### Week 1 — make the core real (demo-critical)
1. **Day 1** — Deploy the booking fix; verify a real booking row saves. Upgrade Supabase to paid.
2. **Day 2** — Fix the signup internal-roles bug; redeploy; verify only public types show.
3. **Day 3** — Clean mock data. Log into a dashboard; walk all 16 live modules; note what breaks.
4. **Day 4** — Verify `/my`, `/b`, `/review` live; fix small breaks.
5. **Day 5** — Stripe test keys; wire billing; run one test subscription end-to-end.

### Week 2 — make it arrive + first extra channel
6. **Day 6** — Email DNS on Cloudflare ("DNS only"); confirm a booking email reaches a real inbox.
7. **Day 7** — Verify handover live in chat; verify 4 languages + Arabic RTL; run the golden test set (≈30 checks).
8. **Day 8–9** — Build + test the **WhatsApp** channel (start Meta Business approval Day 1 — it's the long pole). Telegram as the quick win if WhatsApp approval stalls.
9. **Day 10** — Wire weekly/monthly report delivery + the daily "AI speaks first" summary (now email works).

### Week 3 — polish + stretch
10. ~~Build the unified inbox page~~ First slice done (0064). Next: tell the owner someone is waiting.
11. Voice via the free browser API.
12. Fold in the login/landing/customer-page redesign from the design chat (agree file ownership first).
13. Error monitoring (so failures stop being silent) + a staging environment.

### Later (only once a customer is paying)
Sales pipeline, loyalty, operations, support tickets, the remaining AI roles,
per-agent management page, event bus, CRM screen, deposits at booking.

---

*Rule we are keeping: "compiled" is not "working." Every 🟢/🟡 becomes ✅ only
after it is checked against the live site — not the code. The booking bug is
exactly why: the doc said "verified," and it wasn't.*
