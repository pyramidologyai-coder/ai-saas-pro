# Nano Banana brief: Simple man by Automology

What Nano Banana is for here, and what it is not:

- **For:** deciding the look. It shows a finished-looking screen in seconds, so
  you can try ten moods and keep the one you love. Also for the things code
  cannot draw: realistic agent portraits, background scenes, textures.
- **Not for:** the product itself. Its images are pictures, not pages. Text in
  them is often misspelt, buttons don't work, and a font in an image cannot be
  named reliably. Every screen you approve gets rebuilt in code by Claude,
  matched to the picture.

So: Nano Banana chooses, Claude builds.

---

## Folder

```
design/nanobanana/
  BRIEF.md                         this file
  refs/
    simple-man.png                 the figure, standing   (attach to every run)
    simple-man-hand-raised.png     the figure, one hand up
  out/                             put what you keep here, named as below
```

Drop the images you like into `out/` with the exact file names in the table,
then tell Claude "nanobanana out is ready". If you made several versions of
one screen, add `-a`, `-b`: `03-chat-phone-a.png`.

---

## How to run each screen

1. New chat in Gemini (Nano Banana Pro if you have it; it handles text best).
2. Attach both files from `refs/`.
3. Paste the **Brand block** below.
4. Paste one **Screen prompt** from the table, and pick the aspect ratio shown.
5. Ask for changes in plain words ("warmer", "less text", "bigger figure")
   until you like it. Save it to `out/`.

One screen per chat keeps it from mixing screens together.

---

## Brand block (paste first, every time)

```
Brand: "Simple man by Automology". Simple man is the product, Automology is
the company. It is an AI receptionist for clinics and salons: it answers
customers in chat, quotes real prices and books appointments.

The mascot is the attached stick figure: a solid round head and five thick
rounded lines for the body. Keep it exactly this simple. No face, no clothes,
no shading, no cartoon style, no 3D. It never dances. It may stand, or raise
one hand as in the second image.

Mood: a clifftop beach club in Bali at sunset. Warm, calm, expensive, airy.
Big soft gradients like a sunset sky, sand-coloured grounds, lots of space.
Modern 2026 product design, like a premium phone app. Not corporate, not
techy, no neon, no purple-on-black.

Colours: a two-colour gradient, never one flat colour.
  Dusk (preferred): electric blue #3A2EFF into coral #FF6A3D, on sand #F4EBE1
  Lagoon: teal #00A99A into lime #C4EF4F, on white
  Afterglow: pink #FF4D8D into amber #FFB547, on deep plum #170C17

Type: one modern, wide, warm sans-serif for headings, a clean sans for text.
Must look good in Arabic too.

People shown anywhere must be a mix: Arab, White, Black, Latino, South Asian,
East Asian, Southeast Asian. Professional, real, not stock-photo smiling.
```

---

## Screens

| File | Aspect | Screen prompt |
|---|---|---|
| `01-landing-desktop.png` | 16:9 | The website's first screen on a laptop. Top bar: the logo (stick figure + "Simple man", small "by Automology" under it), links Pricing and Log in. Left: big headline "Your front desk, answered day and night.", one line under it, a gradient button "Start free" and an outline button "See it live". Right: a low sunset sun as a large gradient circle, and the stick figure standing in front of it, large and faded, one hand raised. |
| `02-landing-phone.png` | 9:16 | The same first screen on a phone. Logo at the top, headline, buttons, the faded figure and sun filling the lower half. |
| `03-chat-phone.png` | 9:16 | A clinic's customer chat on a phone, the screen a patient sees. Gradient header with a round avatar of the white stick figure, name "Nadia", "Damai Clinic, replies now". Chat bubbles: agent "Hi, I'm Nadia. Ask me about prices, or I can book you in." Customer "How much is a general consultation?" Agent "It's RM 80 and takes about 20 minutes. Shall I find you a time?" Below: small chips "Prices", "Book a visit", "Hours", and a rounded input "Ask anything" with a gradient microphone button. The stick figure very faded in the chat background. |
| `04-chat-phone-arabic.png` | 9:16 | The same chat, right to left, all in Gulf Arabic. Checks the type works in Arabic. |
| `05-chat-phone-portrait.png` | 9:16 | The same chat, but the agent is a realistic professional portrait (a woman receptionist, Southeast Asian, natural light) instead of the stick figure. Calmer, more editorial version of the same brand. |
| `06-signup-colours-phone.png` | 9:16 | Signup step "Pick your colours" on a phone. A grid of rounded cards, each a two-colour gradient with a small white stick figure and a name (Dusk, Lagoon, Afterglow, Coral reef, Ocean, Mango, Batik, Jade, Rose gold). One card selected. A live preview of the chat header on top in the chosen pair. A button "Continue". |
| `07-dashboard-desktop.png` | 16:9 | The business owner's dashboard on a laptop. Left sidebar with the logo and sections: Overview, AI employees, Services, Knowledge, Bookings, Settings. Main area: greeting "Good morning, Damai Clinic", four number cards (conversations today, bookings this week, revenue booked, reply time), and a list of today's bookings. Light, airy, the gradient used sparingly. |
| `08-team-cards-desktop.png` | 16:9 | Dashboard page "AI employees": three cards like company staff ID cards. Each has a gradient band on top with the clinic's logo and name, a round avatar overlapping the band, the agent's name and role (Nadia, Reception / Omar, Dental desk / Maya, HR, staff only), a conversation count, and buttons "Open page", "Copy link", "Website code". |
| `09-dashboard-phone.png` | 9:16 | The same dashboard on a phone: greeting, the four numbers as a 2x2 grid, today's bookings, a bottom tab bar. |
| `10-logo.png` | 1:1 | The logo alone on sand: the stick figure in a soft rounded square with the gradient, "Simple man" beside it, "by Automology" small underneath. Then the same logo in white on the gradient. Then the figure alone as an app icon. |
| `11-background-desktop.png` | 16:9 | A background only, no text, no UI: sand ground, a huge low sunset sun as a soft gradient, the stick figure standing far away on the horizon line, very faded. Calm, a lot of empty space at the top-left for text. |
| `12-background-phone.png` | 9:16 | The same background for a phone. |
| `13-portraits.png` | 1:1 | A 3x3 grid of realistic head-and-shoulders portraits for AI receptionists: professional, warm, plain soft backgrounds in the brand gradient colours. One each: Arab man, Arab woman in hijab, White woman, Black man, Latina woman, South Asian man, East Asian woman, Southeast Asian woman, Southeast Asian man. Same lighting and framing for all. |

Start with 01, 03 and 07. If those three feel right, the rest follow.

---

## What Claude does with them

- Takes the colours, spacing, corner shapes and mood from your picks and
  builds them as real pages, phone first.
- Picks the closest real fonts with Arabic support and shows them in the live
  page, not as a font list.
- Uses 11, 12 and 13 as actual image files on the site (after you approve
  them), because those are pictures, not layout.
- Ignores any wording in the images. Real wording comes from the product.

Check before using any portrait commercially: Google's terms for images you
generate. Nothing generated here may imitate a real person or another brand.
