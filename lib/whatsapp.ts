/**
 * Sending a WhatsApp message through the WhatsApp Cloud API.
 *
 * The reply is sent from the business's own number (its phone_number_id) with
 * the token that business authorised, so each tenant's messages come from their
 * own WhatsApp line. The token is passed in by the caller — it is read from the
 * channel_connections row, never from the model and never logged.
 *
 * A send failure is returned, not thrown: an inbound webhook must still answer
 * Meta with 200, or Meta retries and the customer is answered twice.
 */

const GRAPH_VERSION = process.env.GRAPH_API_VERSION ?? "v21.0";

export async function sendWhatsAppText(args: {
  phoneNumberId: string;   // the business's WhatsApp number id (the external_id we matched on)
  to: string;              // the customer's wa_id (their number, digits only)
  text: string;
  token: string;           // the business's WhatsApp access token
}): Promise<{ ok: boolean; error?: string }> {
  if (!args.token) return { ok: false, error: "no_token" };
  if (!args.to || !args.text) return { ok: false, error: "nothing_to_send" };

  // WhatsApp rejects a body over 4096 characters outright. Our replies are far
  // shorter, but a runaway reply should be trimmed, not bounce the whole send.
  const body = args.text.length > 4096 ? args.text.slice(0, 4093) + "..." : args.text;

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${args.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${args.token}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: args.to,
          type: "text",
          text: { preview_url: false, body },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) {
      const t = await res.text();
      console.error(`whatsapp send ${res.status}: ${t}`);
      return { ok: false, error: `${res.status} ${t}`.slice(0, 300) };
    }
    return { ok: true };
  } catch (e: any) {
    console.error("whatsapp send failed:", e?.message ?? e);
    return { ok: false, error: String(e?.message ?? e).slice(0, 300) };
  }
}

/**
 * Ask Meta whether this token can really use this number, before we store it.
 *
 * A wrong pair saves perfectly well and then fails at the worst moment: the
 * customer writes in, the agent composes a reply, and the send is refused where
 * only the server log can see it. One read here turns that into a message on
 * the screen of the person holding the token.
 *
 * It proves the token can see the number, not that Meta will deliver to our
 * webhook. Only a real message proves that.
 */
export async function checkWhatsAppNumber(phoneNumberId: string, token: string): Promise<
  | { ok: true; phone: string | null; name: string | null }
  | { ok: false; reason: "token_rejected" | "number_not_found" | "meta_unreachable" }
> {
  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}` +
        "?fields=display_phone_number,verified_name",
      { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) },
    );
    const j = await res.json().catch(() => null);
    if (res.ok && j?.display_phone_number) {
      return { ok: true, phone: j.display_phone_number, name: j.verified_name ?? null };
    }
    console.error(`whatsapp check ${res.status}: ${j?.error?.message ?? "no detail"}`);
    if (res.status >= 500 || res.status === 429) return { ok: false, reason: "meta_unreachable" };
    // 190 is Meta's code for a token that is wrong, expired or revoked.
    if (res.status === 401 || j?.error?.code === 190) return { ok: false, reason: "token_rejected" };
    return { ok: false, reason: "number_not_found" };
  } catch (e: any) {
    console.error("whatsapp check failed:", e?.message ?? e);
    return { ok: false, reason: "meta_unreachable" };
  }
}
