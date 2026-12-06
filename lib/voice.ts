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

/** What not to read out: links, and the asterisks and hashes of formatting. */
function speakable(text: string) {
  return text.replace(/https?:\/\/\S+/g, "").replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim();
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const all = window.speechSynthesis.getVoices();
  const l = lang.toLowerCase();
  const pre = l.split("-")[0];
  const same = all.filter(v => v.lang.toLowerCase().replace("_", "-") === l);
  const near = same.length ? same : all.filter(v => v.lang.toLowerCase().startsWith(pre));
  // The better voices on each platform announce themselves in the name.
  return near.find(v => /natural|neural|premium|enhanced|google/i.test(v.name)) ?? near[0];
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
    setCanSpeak(synth);
    // Voices load after the page on Chrome; asking once makes them arrive.
    if (synth) window.speechSynthesis.getVoices();
    return () => {
      try { rec.current?.abort(); } catch { /* already stopped */ }
      if (synth) window.speechSynthesis.cancel();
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
    const clean = speakable(text);
    if (!clean) return;
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = replyLang(clean, page);
    const v = pickVoice(u.lang);
    if (v) u.voice = v;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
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
