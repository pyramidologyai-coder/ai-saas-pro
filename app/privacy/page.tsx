/**
 * Privacy Policy. Written to match what the system actually does, and to be the
 * lawful basis the signup consent checkbox refers to: transactional email is
 * sent because it is necessary to provide the service; marketing email is sent
 * only to owners who ticked the box. Keep the two clearly separated here,
 * because that distinction is the whole point of the consent record.
 *
 * Static content, so a server component with no client code.
 */
import { Logo } from "@/components/Logo";

export const metadata = {
  title: "Privacy Policy · Automology",
  description: "What data Automology holds, why, and the choices you have.",
};

const UPDATED = "5 December 2026";

export default function Privacy() {
  return (
    <div className="lg">
      <header className="lg-head">
        <a href="/" className="lg-logo" aria-label="Automology"><Logo size={18} /></a>
        <a href="/start" className="lg-cta">Get started</a>
      </header>

      <article className="lg-body">
        <span className="lg-kick">Legal</span>
        <h1>Privacy Policy</h1>
        <p className="lg-upd">Last updated: {UPDATED}</p>

        <p>
          This policy explains what Automology holds about you, why we hold it,
          and the choices you have. It is written to meet Malaysia's Personal
          Data Protection Act. Automology is the data controller for the account
          data described here; a business using Automology is the controller for
          its own customers' data.
        </p>

        <h2>What we collect</h2>
        <p>
          When you sign up we hold your business details — name, type, hours,
          prices and services — and a contact email, either typed in or taken
          from the Google account you sign in with. We hold the conversations
          your assistant has with your customers, and any bookings it makes, so
          that you can see them. We hold basic technical logs needed to run and
          secure the service.
        </p>

        <h2>Why we use it</h2>
        <p>
          We use your data to provide the service: to run your page, answer your
          customers, save bookings, and show you your dashboard. We use your
          contact email to send you essential messages — your dashboard key,
          booking alerts and important service notices. These are necessary to
          provide what you signed up for, so we send them whether or not you
          have opted in to anything else.
        </p>

        <h2>Marketing email — your choice</h2>
        <p>
          Separately, we will send you occasional tips and product updates only
          if you ticked the box for them at signup. That is the only thing that
          consent covers. You can change your mind at any time: every such email
          has an unsubscribe link, and opting out never affects the essential
          messages above or your use of the service.
        </p>

        <h2>Google sign-in</h2>
        <p>
          If you sign in with Google we receive your name and email address from
          Google to identify you and link your business to your account. We do
          not receive your Google password, and we do not read your Gmail,
          contacts or other Google data.
        </p>

        <h2>Who we share it with</h2>
        <p>
          We do not sell your data. We share it only with the providers that run
          the service on our behalf — hosting, our database, our email sender and
          the AI model that generates replies — and only to the extent they need
          it to do that job. Where the law requires it, we may disclose data to
          authorities.
        </p>

        <h2>Where it is held</h2>
        <p>
          Our database is hosted in the Asia-Pacific region. Some providers may
          process data elsewhere; where they do, we rely on their contractual
          safeguards for that transfer.
        </p>

        <h2>How long we keep it</h2>
        <p>
          We keep your account and conversation data for as long as your account
          is open, and for a reasonable period afterwards to meet legal and
          accounting duties, after which it is deleted or anonymised.
        </p>

        <h2>Your rights</h2>
        <p>
          You can ask to see the personal data we hold about you, to correct it,
          or to have it deleted, and you can withdraw a consent you gave. Write
          to us and we will respond within the time the law allows.
        </p>

        <h2>Contact</h2>
        <p>
          For any privacy question, or to exercise a right above, email{" "}
          <a href="mailto:privacy@automology.com">privacy@automology.com</a>.
        </p>

        <p className="lg-foot">
          <a href="/terms">Terms of Service</a> · <a href="/">Back to Automology</a>
        </p>
      </article>

      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.lg {
  --ink: #0B0B14; --mut: #55556A; --fade: #9C9CB0; --line: #E6E6EE; --b: #3A2EFF;
  min-height: 100vh; background: #fff; color: var(--ink);
  font-family: "Bricolage Grotesque", system-ui, sans-serif;
}
.lg-head {
  position: sticky; top: 0; z-index: 10; display: flex; align-items: center; justify-content: space-between;
  padding: 14px clamp(18px, 4vw, 40px); border-bottom: 1px solid var(--line);
  background: rgba(255,255,255,.85); backdrop-filter: blur(16px) saturate(170%);
  -webkit-backdrop-filter: blur(16px) saturate(170%);
}
.lg-logo { text-decoration: none; color: var(--ink); }
.lg-cta { font-size: 14px; font-weight: 600; color: var(--b); text-decoration: none; }
.lg-cta:hover { text-decoration: underline; }
.lg-body { max-width: 680px; margin: 0 auto; padding: clamp(40px, 7vw, 80px) clamp(20px, 5vw, 24px) 100px; }
.lg-kick { display: block; font: 500 11px "Geist Mono", ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--b); margin-bottom: 12px; }
.lg-body h1 { font-weight: 780; font-size: clamp(34px, 5vw, 48px); line-height: 1; letter-spacing: -.04em; margin: 0; }
.lg-upd { font-size: 13.5px; color: var(--fade); margin: 12px 0 36px; }
.lg-body h2 { font-weight: 700; font-size: 20px; letter-spacing: -.02em; margin: 36px 0 10px; }
.lg-body p { font-size: 16px; line-height: 1.65; color: var(--mut); margin: 0 0 16px; }
.lg-body a { color: var(--ink); text-decoration: underline; }
.lg-body a:hover { color: var(--b); }
.lg-foot { margin-top: 48px; padding-top: 24px; border-top: 1px solid var(--line); font-size: 14px; }
`;
