# Gemini design prompts: Simple man by Automology

Gemini designs every screen. Claude then builds the chosen designs in code,
matched to the pictures. Gemini's images are pictures, not pages: Claude
ignores misspelt words in them and uses the real wording from the product.

---

## Getting the most out of Nano Banana

Work in three phases. Each phase produces one approved image that every
later prompt carries, so the whole product comes out as one family instead
of 51 unrelated pictures.

**Phase 1: make the Simple man (do this first).** Today's figure only
stands. What makes Zumana's mark work is the shape: drawn with character,
caught in motion. The aim is that energy in something new and classy that
is ours. Run the four **Mascot prompts** below. The result,
`out/00-mascot.png`, replaces `refs/` in every later chat.

**Phase 2: the style anchor.** Make screen 10 (the phone chat) with the
new figure. Iterate until it is right, save it, and attach it to every
later chat with the line "Match the style of the attached screen exactly."

**Phase 3: roll out** the other screens, always attaching the mascot and
the anchor.

Habits that get much better results:

1. **Edit, don't regenerate.** Once an image is close, say "keep everything
   the same and only change X". A fresh prompt throws away what was good.
2. **Ask for variety in one go.** "Show 4 different versions in a 2x2
   grid." Pick one, then ask for 4 variations of that one. Two rounds of
   this beat twenty single tries.
3. **Always attach references.** Mascot, anchor screen, and the business
   logo if you have one. Pro accepts several images at once.
4. **Ask it to write a style card.** When you love an image, ask: "Describe
   this design's style in 8 short lines I can reuse in future prompts."
   Paste that card under the Master prompt from then on.
5. **One screen per image.** Asking for a whole app in one picture gives
   tiny, muddy screens.
6. **Give the real words.** The screen prompts below already contain the
   real wording, so the layout is designed around real text lengths.
7. **Use Pro and the highest resolution** for the keepers, so Claude can
   read spacing and corner sizes from them.
8. **Don't upload Zumana's logo.** Describe what you like about it (the
   prompts do), so the result is ours and not a copy.

### Gemini's "brand style" (use it once the mascot is approved)

Gemini can save a brand style and apply it to every later image, which does
the style-card job for you. Create it after Phase 1, from the approved
mascot, not before. Name it `simple-man`. In its details, paste:

```
Simple man by Automology: an AI receptionist for clinics and salons.
Mascot: the attached Simple man, used exactly as drawn. Never dances, no
face, no clothes, no 3D, one flat colour.
Signature: the mascot as a huge rough-edged stamp, cropped by the edges,
one shade off a bold colour field behind it, tone-on-tone.
Colours: Automology electric blue #3A2EFF with a warm partner colour; on a
business's own pages, that business's colour plus a partner colour.
Type and interface: clean Apple-like sans-serif, generous space, rounded
corners, frosted-glass bars, calm. Arabic must look as good as English.
Phone first. People shown are a global mix.
```

Then each screen becomes: "Create **a phone app screen** in **@simple-man**
with" followed by the screen prompt from the tables below. If results drift
from the brand (plain stick figure, wrong mood), paste the Master prompt as
well; how much the saved style carries on its own has not been tested.

## How to use, per screen

1. New Gemini chat (Nano Banana Pro if you have it).
2. Attach `out/00-mascot.png` (or the `refs/` images before Phase 1 is
   done) and, after Phase 2, the anchor screen.
3. Paste the **Master prompt**, your style card if you have one, then one
   **screen prompt**. Set the aspect ratio shown.
4. Edit until you like it. Save to `out/` with the file name shown. Several
   versions of one screen: `10-chat-phone-a.png`, `10-chat-phone-b.png`.
5. Tell Claude "nanobanana out is ready".

---

## Mascot prompts (Phase 1: making the Simple man)

The aim: inspired by the energy of beach-club marks, but new and classy,
ours alone. Work in four rounds in one Gemini chat, so it remembers what
you picked. Attach `refs/simple-man.png` only in round 1, as the starting
point, not as something to copy.

### Round 1: six different directions

```
I am creating a brand mascot called "Simple man" for "Simple man by
Automology", an AI receptionist for clinics and salons. The attached stick
figure is only a starting point. I want something new, classy and
timeless that nobody else owns: think of a mark that could sit on a
luxury hotel door as easily as on a phone app.

It must stay a simple human figure: a head and a few strokes for body,
arms and legs, so it can greet, listen and point. No face, no clothes, no
cartoon eyes, no 3D, one flat colour. It never dances.

Show six different directions in a 2x3 grid, all in black on warm white,
no text:
1. Brush gesture: each limb one confident ink-brush stroke, tapering and
   swelling, rough dry edges, caught mid-motion greeting someone.
2. One line: the whole figure drawn as a single unbroken elegant line,
   like a master's line drawing, one hand raised.
3. Pictogram: built from a circle and bars of different weights, precise
   and architectural, like a timeless public sign, leaning slightly
   forward to welcome.
4. Negative space: the figure cut out of a rounded square or a speech
   bubble, so the logo and the chat idea are one shape.
5. Carved: hand-cut like a woodblock or a Balinese carving, slightly
   irregular, warm and crafted, arms open.
6. Monogram: the figure's pose also reads as a letter S, subtly.
```

### Round 2: go deeper on the two you like

```
I like number X and number Y. Show four new variations of each in a 2x4
grid: different poses and stroke character, same direction. Keep them
classy and simple.
```

### Round 3: test the favourite

```
Take this one [describe or attach it]. Show it in a grid:
- tiny, as a 64 pixel app icon on a white rounded square
- huge and cropped, as a background mark one shade off a deep blue field
- in white on electric blue #3A2EFF
- in five poses: standing, listening (head tilted), thinking (hand to
  chin), talking (one hand forward), hello (one hand raised)
- with a shemagh and iqal, and with a hijab, as simple shapes
```

A good mascot passes all of these: readable tiny, striking huge, still
itself in every pose. If it fails one, go back to round 2. (Directions 4
and 6 are beautiful logos but hard to pose, which matters for the
animation.)

### Round 4: the logo

```
Now the logo: this figure with the words "Simple man" and, smaller,
"by Automology". Show three layouts (side by side, stacked, figure inside
a rounded square), each on white and on electric blue #3A2EFF.
```

Save the figure alone as `out/00-mascot.png`, the five poses as
`out/00-mascot-poses.png`, and the logo as `out/43-logo.png`. Then set up
Gemini's brand style (below) with `00-mascot.png`.

---

## Master prompt (paste first, every time)

```
You are designing a complete product: "Simple man by Automology".
Automology is the company; Simple man is the product (version 1).

What it is: an AI receptionist for small businesses (clinics, salons,
dental, gyms) worldwide. Each business gets its own branded page where an AI
agent chats with customers, quotes the business's real prices and books
appointments into its diary. The business owner manages everything from a
dashboard, mostly on their phone.

Mascot: the attached figure, the "Simple man". Use it exactly as drawn in
the attachment, same shape and brush character; do not redraw it into a
plain stick figure. No face, no clothes, no shading, no cartoon style, no
3D. It never dances.

Signature background style (the most important part): the Simple man used
as a huge stamp, like a beach-club brand mark. Drawn with slightly rough,
hand-cut edges, blown up far bigger than the screen, cropped by the edges,
and only one shade lighter (or darker) than the colour field behind it,
tone-on-tone. It should feel like a printed panel, quiet but unmistakable.
Use full, confident colour fields, not pale washes. This stamp is the
brand's "wow" and appears on customer-facing screens and marketing pages.

Colour: there is no single fixed palette. Each business has its own colour,
and the page is built from it plus a second colour that pairs with it (a
two-colour gradient or two flat fields, never one dull flat colour).
For Automology's own pages use electric blue #3A2EFF with a warm partner
colour you choose. For a sample business use Damai Family Clinic, blue
#0F5FA8, with a partner colour you choose.

Type and interface: clean, Apple-like. A system-style sans-serif like
Apple's San Francisco, generous spacing, rounded corners, soft depth,
frosted-glass bars, large clear headings. The dashboard is calm and tidy
like an Apple app: no clutter, no decorative fonts. Arabic must look equally
good (right to left).

Phone first: most owners and almost all customers use a phone. Real phone
proportions, thumb-sized buttons, bottom-reachable actions.

People shown anywhere are a global mix: Arab, White, Black, Latino, South
Asian, East Asian, Southeast Asian. Real and professional, not stock-photo.

Feeling: premium, modern (2026), warm, simple, confident. Not corporate,
not techy, no neon, no purple-on-black, no emoji.
```

---

## Screens

Each row: file name, aspect ratio, then the prompt to paste after the
Master prompt.

### A. Automology's own pages

| File | Aspect | Prompt |
|---|---|---|
| `01-landing-desktop.png` | 16:9 | Landing page first screen on a laptop. Top bar: logo (Simple man figure + "Simple man", small "by Automology"), links "Pricing" and "Log in", a button "Start free". Big headline "Your front desk, answered day and night." One line: "Simple man answers your customers, quotes your real prices and books them into your diary, in English, Malay, Arabic and Chinese." Buttons "Start free" and "See it live". A phone showing a live chat sits in the hero. The giant stamped Simple man fills the background. |
| `02-landing-phone.png` | 9:16 | The same landing first screen on a phone. |
| `03-landing-sections.png` | 9:16 | The rest of the landing page on a phone, as one long scroll: how it works in three steps (customer asks, Simple man answers with real prices, it books); a strip of example businesses (clinic, salon, dental, gym); languages (English, Malay, Arabic, Chinese); the agent looks (Simple man or a realistic face); a final call to action; footer. |
| `04-pricing.png` | 9:16 | Pricing on a phone. Three plans: Trial, Free; Standard, RM 149 a month; Multi-branch, RM 399 a month. Below them an add-on card: "Moving avatar from your photo. One-time fee. First one free to try." Show no price for the add-on. |
| `05-login-phone.png` | 9:16 | Log in on a phone: the logo, "Welcome back", a field for the access key, a button "Log in", a divider, a button "Continue with Google". The stamp in the background. |
| `06-signup-1-business.png` | 9:16 | Signup step 1 of 4, "Your business": business name, type of business as large tappable cards (clinic, salon, dental, gym, other), a progress bar with 4 steps (Business, Brand, Services, Hours), button "Continue". |
| `07-signup-2-brand.png` | 9:16 | Signup step 2 of 4, "Your brand": upload a logo; pick a colour pair from a grid of two-colour cards; choose the agent's look (Simple man, or a realistic face); name the agent. A live preview of their chat page at the top updates as they choose. |
| `08-signup-3-services.png` | 9:16 | Signup step 3 of 4, "Your services": a list of rows (name, price, minutes) with "Add a service", prefilled examples for a clinic. |
| `09-signup-4-hours.png` | 9:16 | Signup step 4 of 4, "Opening hours": seven days with open and close times and a closed toggle; button "Create my page". Then a small success moment: the Simple man raises a hand, "Your page is live", with the link and "Copy link". |

### B. The business's customer-facing pages (in the business's colours)

| File | Aspect | Prompt |
|---|---|---|
| `10-chat-phone.png` | 9:16 | The customer chat on a phone, opened full screen. Frosted top bar: agent avatar (white Simple man on the business colour), "Nadia", "Damai Family Clinic, replies instantly", a close button. Before the first message, the agent greets in person: larger avatar, "Nadia", "Damai Family Clinic". Messages: agent "Hello! I'm Nadia, the receptionist at Damai Family Clinic. How can I help?" Three quick-question chips: "What are your opening hours?", "How much is a health screening?", "I'd like to book an appointment". Input "Type a message" with a microphone button. The giant stamped Simple man behind the messages. |
| `11-chat-phone-booking.png` | 9:16 | The same chat mid-booking: the customer asked for a general consultation tomorrow at 3 pm; the agent reads the booking back in a neat card (service, date, time, name, phone, price MYR 77) with "Confirm" and "Change"; then a confirmed state with a small celebration from the Simple man (one hand raised). |
| `12-chat-phone-arabic.png` | 9:16 | The same chat, right to left, entirely in Gulf Arabic. |
| `13-chat-phone-face.png` | 9:16 | The same chat where the business chose a realistic agent: a professional portrait of a Southeast Asian woman receptionist instead of the Simple man. A calmer, more editorial version of the same design; the stamp can be softer here. |
| `14-business-page-phone.png` | 9:16 | The business's public page on a phone, before the chat opens: logo and name, "Open now", headline "Ask us anything", a big "Chat with Nadia" button, quick questions, services and prices list, opening hours, address with a map link. A floating bar at the bottom "Chat with Nadia" that stays while scrolling. |
| `15-business-page-desktop.png` | 16:9 | The same page on a laptop: introduction on the left; on the right a full field of the business colour with the giant stamp, the agent's portrait card and the chat card floating on it. Services, hours and address below. |
| `16-website-widget.png` | 16:9 | The chat as a small widget on a clinic's own website: a round launcher button bottom-right, opening into a compact chat panel with the same design. Show the clinic's own (generic) website behind it. |
| `17-portal-signin.png` | 9:16 | Customer portal sign-in: "See your bookings", enter phone or email, then a 6-digit code screen. |
| `18-portal-bookings.png` | 9:16 | Customer portal: upcoming bookings as cards (service, date, time), past visits, "Book again". |
| `19-manage-booking.png` | 9:16 | A single booking opened from a link, no login: the booking details, "Reschedule" (a simple date and time picker) and "Cancel booking". |
| `20-review.png` | 9:16 | Leave a review after a visit: five large stars, a short comment box, "Send". A thank-you state after. |
| `21-email-confirmation.png` | 3:4 | Booking confirmation email: business logo, "You're booked", the booking details, buttons "Add to calendar" and "Manage booking", address. A thin stamped header band. |

### C. The owner's dashboard (Apple-clean, calm)

The dashboard has these sections: Overview, AI employees, Services,
Knowledge, Chats (inbox), Marketing, Automations, Finance, Insights, Team,
Connections, Settings, Billing, Activity. On a laptop they sit in a left
sidebar; on a phone, the main ones are a bottom tab bar and the rest a
"More" sheet. The stamp is not used inside the dashboard, except faintly on
the Overview header.

| File | Aspect | Prompt |
|---|---|---|
| `22-dashboard-overview-desktop.png` | 16:9 | Overview on a laptop: sidebar with the logo and all sections; greeting "Good morning, Damai Family Clinic"; four number cards (conversations today, bookings this week, revenue booked, average reply time); today's bookings list; the latest chats; the signed-in role shown in the sidebar ("Owner"). |
| `23-dashboard-overview-phone.png` | 9:16 | The same overview on a phone: greeting, the four numbers as a 2x2 grid, today's bookings, bottom tab bar (Overview, Chats, AI employees, Services, More). |
| `24-ai-employees.png` | 16:9 | AI employees: cards like company staff ID cards. Each card has a two-colour band with the clinic's logo and name, a round avatar overlapping the band, name and role (Nadia, Reception, main / Farah, Dental desk / Maya, HR, staff only), a conversation count, buttons "Open page", "Copy link", "Website code", and small links "WhatsApp", "Call", "Change look". A button "Hire an AI employee". |
| `25-ai-employee-look.png` | 9:16 | Changing an agent's look on a phone: three choices, Simple man, a realistic face from a gallery of diverse portraits, or "From your photo" marked as a paid add-on with first try free. Simple man options: man, woman, man in shemagh and iqal, woman in hijab. A "Movement" switch. A live preview. |
| `26-hire-agent.png` | 9:16 | Hiring a new AI employee: pick a role (receptionist, customer support, HR, payroll, finance), marked public or staff only; name it; for staff-only roles, a box "What should it know?". |
| `27-services.png` | 16:9 | Services and prices: an editable table (name, description, price, minutes), add and edit inline, a note "Your AI quotes these exactly." |
| `28-knowledge.png` | 16:9 | Knowledge: typed notes and uploaded documents the agent learns from, with a size meter. |
| `29-chats-inbox.png` | 16:9 | Chats inbox: conversation list on the left (customer, last message, time, which agent), the open conversation on the right, a "Take over" button so a staff member can reply, and a note when an agent handed over to a colleague. |
| `30-chats-phone.png` | 9:16 | The inbox on a phone: list, then a tapped conversation full screen. |
| `31-marketing.png` | 16:9 | Marketing: scheduled social posts with platforms, status and reach. |
| `32-automations.png` | 16:9 | Automations: switch cards such as "Reminder the day before", "Ask for a review after the visit", "Win back customers after 90 days", each with an on/off switch. |
| `33-finance.png` | 16:9 | Finance: paid and unpaid totals, invoice list with status. |
| `34-insights.png` | 16:9 | Insights: charts of conversations, bookings and busiest hours; most asked questions. |
| `35-team.png` | 16:9 | Team: staff with roles (owner, manager, staff, viewer) and their own access keys; practitioners who can be booked. |
| `36-connections.png` | 16:9 | Connections: cards for WhatsApp Business, Google Calendar, Instagram, Google Business, each with status and "Connect". |
| `37-settings.png` | 9:16 | Settings on a phone: business details, logo, colour pair picker (grid of two-colour cards), page style (Simple man style or realistic style) with a preview, opening hours, custom domain, owner key. |
| `38-billing.png` | 9:16 | Billing: current plan, usage, the three plans, the avatar add-on. |
| `39-activity.png` | 16:9 | Activity log: who changed what and when, in a clean list. |

### D. Multi-business views

| File | Aspect | Prompt |
|---|---|---|
| `40-group-branches.png` | 16:9 | A group with several branches: each branch as a card with its numbers, and totals across all branches. |
| `41-agency.png` | 16:9 | A reseller (agency) dashboard: its own logo instead of Automology's, its client businesses as cards, and its branding settings. |
| `42-master.png` | 16:9 | Platform admin view for Automology: all businesses, signups, usage, health. |

### E. Brand pieces

| File | Aspect | Prompt |
|---|---|---|
| `43-logo.png` | 1:1 | The logo: the Simple man figure in a rounded square, "Simple man" beside it, "by Automology" small underneath. Versions: on white, in white on colour, figure alone as an app icon. |
| `44-stamp-backgrounds.png` | 16:9 | A sheet of six background panels in different colour fields, each with the giant rough-edged Simple man stamp cropped differently: standing, hand raised, head only, from the side edge. No text. |
| `45-figure-variants.png` | 4:3 | Four Simple men side by side: man, woman (small bun), man in shemagh and iqal, woman in hijab. |
| `46-trades.png` | 3:2 | The Simple man with one simple prop each: stethoscope (clinic), scissors (salon), chef's hat (restaurant), sweatband (gym), headset (support), lanyard badge (office). |
| `47-pose-sheet.png` | 21:9 | Six poses for the animator, no text: standing still, head tilted listening, hand to chin thinking, one hand forward talking, small happy hop, one hand raised in hello. No dancing. |
| `48-empty-states.png` | 1:1 | Four small empty-state scenes: no bookings yet, no chats yet, no services yet, all done. |
| `49-portraits.png` | 1:1 | A 3x3 grid of realistic head-and-shoulders portraits for agents: Arab man, Arab woman in hijab, White woman, Black man, Latina woman, South Asian man, East Asian woman, Southeast Asian woman, Southeast Asian man. Same light and framing. |
| `50-share-preview.png` | 16:9 | The picture shown when a link is shared in WhatsApp: logo, the stamp, "Your AI receptionist". Nothing near the edges. |
| `51-system-states.png` | 9:16 | Loading, "page not found" and "something went wrong" screens, each with the Simple man and one helpful button. |

---

## Animation

Gemini makes stills. For movement:

- **The Simple man's moods** (listening, thinking, speaking, a hop when a
  booking is made, a raised hand): **Rive**, built from `47-pose-sheet.png`.
  The `.riv` file plugs into the site; Claude wires it.
- **A slowly moving background** for the landing page on laptops: **Veo** in
  Gemini, from one of the stamp backgrounds, as a short silent loop.
- **Interface movement** (sheets sliding, bubbles appearing, buttons):
  Claude builds this in code.

Rive file setup, to hand to whoever animates:

```
File:           simple-man.riv
Artboard:       SimpleMan, 120 x 172, figure standing on the bottom edge
State machine:  Main
Inputs:         listening, thinking, speaking (booleans)
                booked, hello (triggers)
                still (boolean: no movement at all)
                woman, shemagh, hijab (booleans)
                prop (number: 0 none, 1 stethoscope, 2 scissors,
                      3 chef's hat, 4 sweatband, 5 headset, 6 badge)
Idle:           a slow breath only
Rules:          never dances; one colour set from the website
                (data binding, a colour property called ink)
```

Check Rive's current plans before starting; whether the free plan exports
is not confirmed. Check Google's terms before using generated portraits
commercially, and nothing generated may imitate a real person or brand.
