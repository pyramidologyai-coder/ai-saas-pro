"use client";

/**
 * Voice for the customer's chat, using only what the browser already has:
 * speech recognition to talk instead of type, and speech synthesis to hear
 * the reply. Both run on the customer's device, so they cost nothing per
 * message, unlike a cloud voice. The price is that quality and languages vary
 * by phone: an iPhone has good Arabic and Malay voices, some Android phones
 * have none for Malay. Anything unsupported simply does not show.
 *
 * Off by default for reading aloud. A page that starts talking on its own in
 * a clinic waiting room is a page people close.
 *
 * It must sound like a person at a desk, not a machine. Every device carries
 * a few old robotic voices beside its good ones (Windows' David and Zira,
 * eSpeak on some Androids, the Mac's novelty voices), and a browser left to
 * choose often takes one of them. So voices are ranked and the robotic ones
 * are never used. Where a phone has nothing better for a language the reply
 * is not read out at all: silence is better than a voice that makes the
 * business sound like a call-centre robot. Prices and times are rewritten the
 * way a receptionist says them, sentences are spoken one at a time so there
 * is a breath between them, and the pace is a touch slower than the default.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { LangCode } from "@/lib/i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */

const BASE: Record<LangCode, string> = { en: "en-GB", ms: "ms-MY", ar: "ar-SA", zh: "zh-CN" };

/**
 * The browser's own language tag if it is the same language, because it
 * carries the region: an Egyptian phone says ar-EG, and recognition tuned to
 * Egyptian Arabic hears Egyptian Arabic far better than one tuned to Saudi.
 */
function tagFor(code: LangCode): string {
  const own = typeof navigator !== "undefined" ? navigator.language : "";
  return own.toLowerCase().startsWith(code) ? own : BASE[code];
}

/**
 * Which language a reply is actually in. The receptionist answers in the
 * customer's language, which is not always the language the page is set to,
 * so the voice follows the text rather than the menu.
 */
export function replyLang(text: string, page: LangCode): string {
  if (/[؀-ۿ]/.test(text)) return tagFor("ar");
  if (/[一-鿿]/.test(text)) return tagFor("zh");
  return tagFor(page === "ar" || page === "zh" ? "en" : page);
}

/** "18:00" said the way a person says it: "6 pm", or "6 petang" in Malay. */
function clock(h: number, m: string, ms: boolean) {
  const twelve = h % 12 === 0 ? 12 : h % 12;
  const t = m === "00" ? String(twelve) : `${twelve}:${m}`;
  if (!ms) return `${t} ${h < 12 ? "am" : "pm"}`;
  const part = h < 12 ? "pagi" : h < 14 ? "tengah hari" : h < 19 ? "petang" : "malam";
  return `${t} ${part}`;
}

/**
 * The text as a person would read it out. Links, formatting marks, brackets
 * and emoji go, because spoken they are exactly what makes a voice sound like
 * a machine. In English and Malay, "MYR 80.00" or "RM 80" becomes
 * "80 ringgit" and 24-hour times become "9 am" or "6 petang". Arabic and
 * Chinese are left as written: their voices already read numbers naturally,
 * and an English word dropped into them would sound worse.
 */
function speakable(text: string, lang: string) {
  let s = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "");
  const l = lang.slice(0, 2).toLowerCase();
  if (l === "en" || l === "ms") {
    const ms = l === "ms";
    s = s
      .replace(/\b(?:MYR|RM)\s?(\d[\d,]*)(?:\.00)?\b/g, "$1 ringgit")
      .replace(/\b(\d+)\s?mins?\b/gi, ms ? "$1 minit" : "$1 minutes")
      // A time already followed by am or pm only loses its ":00".
      .replace(/\b(\d{1,2}):00(?=\s?(?:am|pm|a\.m\.|p\.m\.)\b)/gi, (_x, h) => String(Number(h)))
      .replace(/\b(\d{1,2}):(\d{2})\b(?!\s?(?:am|pm|a\.m\.|p\.m\.))/gi,
               (_x, h, m) => clock(Number(h), m, ms));
  }
  s = spellPhones(s);
  return s
    .replace(/\s*[()[\]]\s*/g, ", ")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A phone number said the way a person reads one out — in small groups of
 * digits with a breath between — not as one enormous number, which is the
 * fastest way to sound like a machine reading back a field. Matches an
 * international (+…) or local (0…) run; a date (2026-09-02) starts with 2 and a
 * price has already become "… ringgit", so neither is touched.
 */
function spellPhones(s: string) {
  return s.replace(/(\+\d[\d\s().-]{5,}\d|\b0\d[\d\s().-]{5,}\d)/g, (m) => {
    const plus = m.trim().startsWith("+");
    const digits = m.replace(/\D/g, "");
    const groups = digits.match(/\d{1,3}/g) ?? [digits];
    return (plus ? "plus " : "") + groups.join(", ");
  });
}

/** Voices that sound like a machine. Never used, whatever the language. */
const ROBOTIC = /\b(espeak|david|zira|mark|hazel|george|susan|heera|ravi|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|compact)\b/i;
/** Voices that announce themselves as the platform's best. */
const HUMAN = /natural|neural|premium|enhanced|siri|wavenet|journey|studio|multilingual/i;

function score(v: SpeechSynthesisVoice) {
  if (HUMAN.test(v.name)) return 3;
  if (ROBOTIC.test(v.name)) return -1;
  // Google's voices on Chrome and Android are streamed and sound natural.
  if (/google/i.test(v.name)) return 2;
  return 1;
}

/** The most human voice this device has for the language, or none. */
function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const all = window.speechSynthesis.getVoices().filter(v => score(v) > 0);
  const l = lang.toLowerCase();
  const pre = l.split("-")[0];
  const same = all.filter(v => v.lang.toLowerCase().replace("_", "-") === l);
  const near = same.length ? same : all.filter(v => v.lang.toLowerCase().startsWith(pre));
  return near.sort((a, b) => score(b) - score(a))[0];
}

/** One sentence at a time, so each is followed by a natural pause. */
function sentences(text: string) {
  return text.split(/(?<=[.!?؟。])\s+/).map(x => x.trim()).filter(Boolean);
}

export function useVoice(page: LangCode) {
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  // The browser or the customer refused the microphone. Without saying so the
  // button would just do nothing when pressed, which reads as broken.
  const [blocked, setBlocked] = useState(false);
  const rec = useRef<any>(null);

  useEffect(() => {
    setCanListen(!!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition));
    const synth = "speechSynthesis" in window;
    // Only offer reading aloud when the device has at least one voice that
    // does not sound robotic. Voices arrive after the page on Chrome.
    const check = () => setCanSpeak(window.speechSynthesis.getVoices().some(v => score(v) > 0));
    if (synth) {
      check();
      window.speechSynthesis.addEventListener?.("voiceschanged", check);
    }
    return () => {
      try { rec.current?.abort(); } catch { /* already stopped */ }
      if (synth) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.removeEventListener?.("voiceschanged", check);
      }
    };
  }, []);

  /**
   * Listen once. `onText` gets the words as they are recognised, so the box
   * fills while the customer talks; `final` is true when they have finished.
   */
  const listen = useCallback((onText: (text: string, final: boolean) => void) => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (rec.current) { try { rec.current.stop(); } catch { /* ignore */ } return; }
    window.speechSynthesis?.cancel();
    const r = new SR();
    r.lang = tagFor(page);
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let heard = "";
    r.onresult = (e: any) => {
      let text = "";
      let final = false;
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) final = true;
      }
      heard = text;
      onText(text, false);
      if (final) { heard = ""; onText(text, true); }
    };
    // Some browsers end without ever marking a result final. Whatever was
    // heard by then is what the customer said.
    r.onend = () => {
      rec.current = null;
      setListening(false);
      if (heard.trim()) onText(heard, true);
    };
    r.onerror = (e: any) => {
      heard = "";
      if (e?.error === "not-allowed" || e?.error === "service-not-allowed") setBlocked(true);
    };
    rec.current = r;
    setBlocked(false);
    setListening(true);
    try { r.start(); } catch { rec.current = null; setListening(false); }
  }, [page]);

  const speak = useCallback((text: string) => {
    if (!("speechSynthesis" in window)) return;
    const lang = replyLang(text, page);
    const clean = speakable(text, lang);
    if (!clean) return;
    const v = pickVoice(lang);
    // No human-sounding voice for this language on this phone: stay quiet.
    if (!v) return;
    window.speechSynthesis.cancel();
    const parts = sentences(clean);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = lang;
      u.voice = v;
      u.rate = 0.95;
      u.pitch = 1;
      if (i === 0) u.onstart = () => setSpeaking(true);
      if (i === parts.length - 1) u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(u);
    });
  }, [page]);

  const hush = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  /**
   * iPhones only allow speech that starts from a tap. Replies arrive seconds
   * after the tap, so the switch itself speaks a silent word to unlock it.
   */
  const unlock = useCallback(() => {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }, []);

  return { canListen, canSpeak, listening, speaking, blocked, listen, speak, hush, unlock };
}
