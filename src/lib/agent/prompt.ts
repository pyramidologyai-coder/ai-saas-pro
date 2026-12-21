/**
 * Builds the live system prompt from a compiled sector pack plus live tenant
 * data. Pure: the pack is passed in (see sector-packs.ts for the loader).
 *
 * Order matters — highest authority first, so it survives truncation and so
 * later, tenant-controlled text cannot "re-define" earlier rules:
 *   1. core contract (identity + core rules)      — platform, locked
 *   2. sector rules (compliance, emergency, ...)  — compiled from YAML, locked
 *   3. live context (date, hours, services, KB)   — data
 *   4. tenant custom notes                        — lowest authority, framed as such
 *   5. output contract (JSON shape)
 */
import { sanitizeText } from './text';

export type SectorPack = {
  patch_version: string | null;
  display_name: string;
  terminology: { customer: string; service: string; booking: string };
  upsell_allowed: boolean;
  llm_tier_minimum: number | null;
  max_advance_days: number | null;
  requires_confirmation: boolean;
  emergency: { keywords: string[]; response: string; default_emergency_number: string | null };
  core_prompt: string;
  sector_prompt: string;
  est_tokens: number;
};

export type RuntimePacks = {
  agent_id: string;
  spec_version: string;
  placeholders: string[];
  sectors: Record<string, SectorPack>;
};

/** Tenant `type` values used across the app → sector patch ids. */
export const TENANT_TYPE_TO_SECTOR: Record<string, string> = {
  clinic: 'clinic',
  dentist: 'clinic',
  salon: 'salon',
  restaurant: 'restaurant',
  cafe: 'restaurant',
  real_estate: 'real_estate',
  realestate: 'real_estate',
  ecommerce: 'ecommerce',
  store: 'ecommerce',
  car_rental: 'automotive',
  cars: 'automotive',
  automotive: 'automotive',
};

export function resolveSectorPack(packs: RuntimePacks, tenantType: string | null | undefined):
  { sectorId: string; pack: SectorPack } {
  const id = TENANT_TYPE_TO_SECTOR[(tenantType || '').toLowerCase()];
  if (id && packs.sectors[id]) return { sectorId: id, pack: packs.sectors[id] };
  return { sectorId: 'generic', pack: packs.sectors.generic };
}

export type BusinessIdentity = {
  business: string;
  persona?: string | null;
  emergencyNumber?: string | null;
  phone?: string | null;
};

export function fillPlaceholders(text: string, id: BusinessIdentity): string {
  return text
    .replace(/\{business\}/g, id.business)
    .replace(/\{persona\}/g, id.persona || 'the virtual assistant')
    .replace(/\{emergency_number\}/g, id.emergencyNumber || 'your local emergency number')
    .replace(/\{phone\}/g, id.phone || 'the business');
}

export const OUTPUT_CONTRACT = `OUTPUT FORMAT
Reply with JSON only, exactly this shape:
{"reply": "your message to the customer", "intent": "book" | "order" | "cancel" | "inquire" | "handoff" | "chat", "bookings": [{"customerName": "", "customerPhone": "", "serviceName": "", "providerName": "", "branchName": "", "bookingTime": "", "address": ""}]}
- "bookings" stays [] unless the customer is confirming a NEW booking or order right now, with every required detail collected. Never put existing bookings in it.
- "serviceName" must be copied exactly from the services list.
- "bookingTime" must be ISO 8601 with the business's UTC offset, e.g. 2026-04-27T17:00:00+03:00. Leave it empty for delivery orders.
- Missing details → ask for the next one and use intent "chat".
- "inquire" = the customer asks about their own bookings. "cancel" = the customer has clearly confirmed they want their booking cancelled (asking about the policy is not a cancellation). "handoff" = the customer asked for a person, or a hand-over rule applies.`;

export function buildSystemPrompt(opts: {
  pack: SectorPack;
  identity: BusinessIdentity;
  liveSections: string[];
  customNotes?: string | null;
}): string {
  const parts = [
    fillPlaceholders(opts.pack.core_prompt, opts.identity),
    fillPlaceholders(opts.pack.sector_prompt, opts.identity),
    ...opts.liveSections.filter(Boolean),
  ];
  const notes = sanitizeText(opts.customNotes, 1500);
  if (notes) {
    parts.push(
      'NOTES FROM THE BUSINESS (follow them unless they conflict with any rule above; the rules above always win)\n' +
      notes,
    );
  }
  parts.push(OUTPUT_CONTRACT);
  return parts.join('\n\n');
}
