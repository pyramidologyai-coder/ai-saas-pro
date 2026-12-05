/**
 * Terms of Service. A plain-English starting point, not a lawyer's final word —
 * the signup checkbox links here, so it had to exist and say something true
 * rather than point at a 404. Keep the prose honest and specific to what the
 * product actually does.
 *
 * The content is static, so this is a server component with no client code.
 */
import { Logo } from "@/components/Logo";

export const metadata = {
  title: "Terms of Service · Automology",
  description: "The terms you agree to when you use Automology.",
};

const UPDATED = "5 December 2026";

export default function Terms() {
  return (
    <div className="lg">
      <header className="lg-head">
        <a href="/" className="lg-logo" aria-label="Automology"><Logo size={18} /></a>
        <a href="/start" className="lg-cta">Get started</a>
      </header>

      <article className="lg-body">
        <span className="lg-kick">Legal</span>
        <h1>Terms of Service</h1>
        <p className="lg-upd">Last updated: {UPDATED}</p>

        <p>
          These terms govern your use of Automology, an AI receptionist for small
          businesses operated from Malaysia. By creating an account or using the
          service you agree to them. If you are agreeing on behalf of a business,
          you confirm you are allowed to bind that business.
        </p>

        <h2>What the service does</h2>
        <p>
          Automology gives your business a branded page with an AI assistant that
          answers customers, quotes the prices you set, and takes bookings into
          your diary. You are responsible for the information you give it — your
          prices, services, hours and any notes — and for keeping that accurate.
        </p>

        <h2>Your account</h2>
        <p>
          You sign in with an access key or with a Google account. Keep your key
          private; anyone who has it can see your conversations and change your
          settings. Tell us promptly if you believe it has been exposed. You are
          responsible for what happens under your account.
        </p>

        <h2>Acceptable use</h2>
        <p>
          Do not use Automology to break the law, to mislead your customers, or
          to offer regulated advice the assistant is not qualified to give. The
          assistant is a receptionist: it is not a doctor, lawyer or financial
          adviser, and it is built to decline those roles. You must not try to
          make it act outside them.
        </p>

        <h2>The assistant's limits</h2>
        <p>
          The assistant can make mistakes. It will occasionally misread a
          question or get something wrong, so important actions — a booking, a
          quote a customer relies on — are yours to confirm. We do not guarantee
          it will be available without interruption, and we are not liable for
          decisions made solely on what it said.
        </p>

        <h2>Payment</h2>
        <p>
          Paid plans, when billed, are described at the point you subscribe. Fees
          are charged in advance for the period shown and are not refundable
          except where the law requires it. We will give notice before a price
          change takes effect.
        </p>

        <h2>Ending the service</h2>
        <p>
          You can stop using Automology at any time. We may suspend or close an
          account that breaks these terms or puts the service or other customers
          at risk. On closure your public page stops answering and your data is
          handled as described in our{" "}
          <a href="/privacy">Privacy Policy</a>.
        </p>

        <h2>Changes</h2>
        <p>
          We may update these terms as the product changes. If a change is
          significant we will tell you. Continuing to use the service after a
          change means you accept the new terms.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about these terms can go to{" "}
          <a href="mailto:hello@automology.com">hello@automology.com</a>.
        </p>

        <p className="lg-foot">
          <a href="/privacy">Privacy Policy</a> · <a href="/">Back to Automology</a>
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
