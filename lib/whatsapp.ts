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
