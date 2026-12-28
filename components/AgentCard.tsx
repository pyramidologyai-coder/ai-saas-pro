"use client";

/**
 * One AI employee, drawn as the business's own staff card: their logo and
 * two-colour band across the top, the agent's face, name and role, and the
 * ways a customer reaches it.
 *
 * Owners asked for something that looks like a person on their team, not a
 * row in a settings list. The card carries the business's identity, not
 * Automology's, because it is what they screenshot and send to staff.
 *
 * Links come from lib/reach.ts so the card, a share sheet and an email all
 * agree. An internal agent has no customer link at all; the card says where
 * it lives instead of showing a dead button.
 */

import { useState } from "react";
import { AgentFace } from "@/components/AgentFace";
import { reachLinks } from "@/lib/reach";
import type { Look, Trade } from "@/lib/looks";

export type CardAgent = {
  slug: string; name: string; department: string | null; audience: string;
  sector_id: string; is_primary: boolean; conversations: number;
};

export type CardBiz = {
  name: string; slug: string; domain: string | null; phone: string | null; logo_url: string | null;
};

export function AgentCard({ agent, biz, pair, look, trade, canEdit, onEditLook, onTalk }: {
  agent: CardAgent; biz: CardBiz; pair: [string, string];
  look?: Look | null; trade?: Trade; canEdit: boolean; onEditLook?: () => void;
  /** Opens the team chat on this agent. Left out for an agent that is not in it. */
  onTalk?: () => void;
}) {
  const [copied, setCopied] = useState<"" | "link" | "embed">("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const links = reachLinks(biz, agent, origin);
  const internal = agent.audience !== "public";
  const [a, b] = pair;

  async function copy(what: "link" | "embed", text: string | null) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1600);
    } catch { /* clipboard refused; the link is still openable */ }
  }

  return (
    <article className="ac" style={{ "--a": a, "--b": b } as React.CSSProperties}>
      <div className="ac-band">
        <svg className="ac-ghost" viewBox="0 6 120 172" aria-hidden>
          <circle cx="60" cy="28" r="17" fill="currentColor" />
          <g stroke="currentColor" strokeWidth="11" strokeLinecap="round" fill="none">
            <path d="M60 54V104M60 60L38 94M60 60L82 94M60 104L46 166M60 104L74 166" />
          </g>
        </svg>
        <div className="ac-biz">
          {biz.logo_url
            ? <img src={biz.logo_url} alt="" className="ac-logo" />
            : <span className="ac-logo ac-mono">{biz.name.trim().charAt(0).toUpperCase()}</span>}
          <span className="ac-bizname">{biz.name}</span>
        </div>
        <div className="ac-tags">
          {agent.is_primary && <span className="ac-tag">Main</span>}
          <span className="ac-tag">{internal ? "Staff only" : "Public"}</span>
        </div>
      </div>

      <div className="ac-body">
        <span className="ac-face">
          <AgentFace look={look} name={agent.name} color={a} size={76} radius={24} trade={trade} />
        </span>
        <h3 className="ac-name">{agent.name}</h3>
        <p className="ac-role">{agent.department ?? agent.sector_id}</p>
        <p className="ac-stat">
          <b>{agent.conversations}</b> {agent.conversations === 1 ? "conversation" : "conversations"}
        </p>

        {internal ? (
          <p className="ac-where">Staff only. Customers never see it.</p>
        ) : (
          <div className="ac-acts">
            {links.page && <a className="ac-go" href={links.page} target="_blank" rel="noreferrer">Open page</a>}
            <button type="button" className="ac-btn" onClick={() => copy("link", links.page)}>
              {copied === "link" ? "Copied" : "Copy link"}
            </button>
            <button type="button" className="ac-btn" onClick={() => copy("embed", links.embed)}>
              {copied === "embed" ? "Copied" : "Website code"}
            </button>
          </div>
        )}

        {onTalk && (
          <button type="button" className="ac-btn ac-talk" onClick={onTalk}>Talk to {agent.name}</button>
        )}

        {(links.tel || links.whatsapp || canEdit) && (
          <div className="ac-foot">
            {!internal && links.whatsapp && <a href={links.whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>}
            {!internal && links.tel && <a href={links.tel}>Call</a>}
            {canEdit && onEditLook && (
              <button type="button" onClick={onEditLook}>Change look</button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/** Styles for the card and its grid. Kept beside the component so the dashboard CSS stays untouched. */
export const AGENT_CARD_CSS = `
.ac-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 14px; }
.ac-grid > .pf-lookedit { grid-column: 1 / -1; }
.ac { position: relative; display: flex; flex-direction: column; background: #fff; border-radius: 22px;
      overflow: hidden; border: 1px solid #ECE7F0; min-width: 0; }
.ac-band { position: relative; height: 92px; padding: 12px 14px; display: flex; align-items: flex-start;
           justify-content: space-between; gap: 8px; overflow: hidden;
           background: linear-gradient(130deg, var(--a), var(--b)); color: #fff; }
.ac-ghost { position: absolute; left: 58%; top: 36px; height: 120px; width: auto; color: #fff; opacity: .2; }
.ac-biz { position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; }
.ac-logo { width: 30px; height: 30px; border-radius: 9px; background: #fff; object-fit: contain; padding: 3px; flex: none; }
.ac-mono { display: grid; place-items: center; padding: 0; color: var(--a); font-weight: 700; font-size: 15px; }
.ac-bizname { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ac-tags { position: relative; display: flex; gap: 5px; flex: none; }
.ac-tag { font-size: 11px; font-weight: 600; padding: 4px 9px; border-radius: 999px;
          background: rgba(255,255,255,.24); backdrop-filter: blur(6px); }
.ac-body { position: relative; padding: 0 16px 14px; display: flex; flex-direction: column; flex: 1; }
.ac-face { margin-top: -40px; align-self: flex-start; padding: 4px; background: #fff; border-radius: 28px; display: inline-grid; }
.ac-name { margin: 10px 0 0; font-size: 21px; line-height: 1.15; letter-spacing: -.01em; }
.ac-role { margin: 2px 0 0; font-size: 14px; color: #6B6577; text-transform: capitalize; }
.ac-stat { margin: 10px 0 0; font-size: 13px; color: #6B6577; }
.ac-stat b { color: #17131F; font-size: 15px; }
.ac-where { margin: 12px 0 0; font-size: 13px; line-height: 1.45; color: #6B6577; padding: 10px 12px;
            border-radius: 12px; background: #F6F3F8; }
.ac-acts { margin-top: 14px; display: flex; flex-wrap: wrap; gap: 6px; }
.ac-go, .ac-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 40px;
                  padding: 0 14px; border-radius: 999px; font-size: 14px; font-weight: 600;
                  text-decoration: none; cursor: pointer; font-family: inherit; }
.ac-go { color: #fff; background: linear-gradient(130deg, var(--a), var(--b)); border: 0; flex: 1 1 100%; }
.ac-btn { background: #fff; color: #17131F; border: 1px solid #E2DCE8; flex: 1 1 0; }
.ac-talk { flex: none; margin-top: 8px; }
.ac-foot { margin-top: auto; padding-top: 12px; display: flex; gap: 14px; flex-wrap: wrap; }
.ac-foot a, .ac-foot button { font-size: 13px; font-weight: 600; color: var(--a); background: none; border: 0;
                              padding: 8px 0; cursor: pointer; text-decoration: none; font-family: inherit; }
.ac-foot button { margin-left: auto; color: #6B6577; }
`;
