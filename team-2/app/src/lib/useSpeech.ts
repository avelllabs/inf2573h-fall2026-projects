"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureTaskEvent, getTaskAnalyticsOwner } from "./task-analytics";
import { voiceError, type VoiceContext } from "./task-events";

// Voice typing with the browser's built-in speech recognition (Chrome, Edge, Safari).
// Chrome sends the audio to Google to turn it into text, so it needs an internet connection.

export type SpeechLang = "en-US" | "fr-CA";

// The two voice languages, for the EN/FR switch
export const SPEECH_LANGS: Record<SpeechLang, { short: string; name: string }> = {
  "en-US": { short: "EN", name: "English" },
  "fr-CA": { short: "FR", name: "French" },
};
export const otherLang = (l: SpeechLang): SpeechLang => (l === "en-US" ? "fr-CA" : "en-US");
const LANG_KEY = "bloom:v1:voice-lang";

type Alternative = { transcript: string };
type Result = ArrayLike<Alternative> & { isFinal: boolean };
type ResultEvent = { resultIndex: number; results: ArrayLike<Result> };
type ErrorEvent = { error: string };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((e: ResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function explain(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "Bloom can't use your microphone. Click the icon at the left of the address bar and allow Microphone. On a Mac, also turn on Google Chrome in System Settings → Privacy & Security → Microphone.";
    case "no-speech":
      return "Didn't hear anything. Click the mic and start speaking right away.";
    case "audio-capture":
      return "No microphone found. Check that one is connected and selected.";
    case "network":
      return "Voice typing needs an internet connection, because the browser sends the audio away to turn it into text.";
    case "language-not-supported":
      return "This browser can't do voice typing in that language. Try switching between EN and FR.";
    default:
      return "Voice typing stopped. Try again.";
  }
}

export function useSpeech(onFinal: (text: string) => void, context: VoiceContext = "step") {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lang, setLangState] = useState<SpeechLang>("en-US");
  const rec = useRef<Recognition | null>(null);
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => {
    let saved: SpeechLang = "en-US";
    try {
      if (localStorage.getItem(LANG_KEY) === "fr-CA") saved = "fr-CA";
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection and saved choice after mount
    setSupported(!!getCtor());
    setLangState(saved);
    return () => { const current = rec.current; rec.current = null; current?.abort(); };
  }, []);

  const setLang = useCallback((l: SpeechLang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {}
  }, []);

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    const owner = getTaskAnalyticsOwner();
    const track = (name: "voice_started" | "voice_transcription_completed" | "voice_failed", error?: string) =>
      captureTaskEvent(name, { voice_context: context, ...(error ? { error_type: voiceError(error) } : {}) }, owner);
    if (!Ctor) { track("voice_failed", "unsupported"); return; }
    if (!window.isSecureContext) {
      track("voice_failed", "insecure-context");
      setError("Voice typing only works on a secure page. Open Bloom at http://localhost:3000 instead of a network address.");
      return;
    }
    const previous = rec.current;
    rec.current = null;
    previous?.abort();
    const r = new Ctor();
    let transcribed = false;
    r.onstart = () => { if (rec.current === r) track("voice_started"); };
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      if (rec.current !== r) return;
      let pending = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const text = res[0]?.transcript ?? "";
        if (res.isFinal) {
          if (text.trim()) {
            if (!transcribed) { track("voice_transcription_completed"); transcribed = true; }
            onFinalRef.current(text.trim());
          }
        } else {
          pending += text;
        }
      }
      setInterim(pending);
    };
    r.onerror = (e) => {
      if (rec.current !== r) return;
      if (e.error !== "aborted") track("voice_failed", e.error);
      const msg = explain(e.error);
      if (msg) setError(msg);
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      setListening(false);
      setInterim("");
    };
    rec.current = r;
    setError(null);
    setInterim("");
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
      track("voice_failed", "start-failed");
      setListening(false);
      setError("Voice typing couldn't start. Try again in a moment.");
    }
  }, [lang, context]);

  const toggle = useCallback(() => (listening ? stop() : start()), [listening, start, stop]);

  return { supported, listening, interim, error, lang, setLang, toggle, start, stop, clearError: () => setError(null) };
}
