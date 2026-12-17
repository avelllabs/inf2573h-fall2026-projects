'use client';
import { pickBrowserVoice, voiceChoice } from '@/lib/voices';
import { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Voice for practice, using the browser's own speech services. Two separate things:
 *   hearing  — your words turned into text (SpeechRecognition). In Chrome this is processed by
 *              Google's speech service; Safari uses Apple's. GRID never receives or stores audio.
 *   speaking — the other person's lines read aloud (speechSynthesis), always with captions.
 * Typing is always available and is never a lesser mode.
 */

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart?: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;
const ctor = (): RecognitionCtor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};
export const canHear = () => !!ctor();
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/**
 * idle       nothing happening
 * starting   asked the browser to listen (first time this may show a microphone prompt)
 * listening  hearing you; `interim` updates as you speak
 * heard      stopped; `text` is what was heard, for you to check, fix or redo before it is sent
 */
export type HearState = 'idle' | 'starting' | 'listening' | 'heard';
/** Plain-language problems, never error codes. */
export type HearProblem = 'blocked' | 'nothing' | 'no-mic' | 'offline' | 'other' | null;

/** Seconds of silence, while listening, before a gentle "take your time" (never an auto-stop). */
export const QUIET_SECONDS = 8;

export function useHearing() {
  const [state, setState] = useState<HearState>('idle');
  const [text, setText] = useState('');
  const [interim, setInterim] = useState('');
  const [problem, setProblem] = useState<HearProblem>(null);
  const [quiet, setQuiet] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const finalText = useRef('');
  /** What was on screen when you tapped "done", in case the browser never sends a final result. */
  const snapshot = useRef('');
  const lastHeard = useRef(0);
  const wanted = useRef(false);

  useEffect(() => {
    if (state !== 'listening') return;
    const t = window.setInterval(
      () => setQuiet(Date.now() - lastHeard.current > QUIET_SECONDS * 1000),
      1000,
    );
    return () => window.clearInterval(t);
  }, [state]);

  const start = useCallback(() => {
    const C = ctor();
    if (!C) {
      setProblem('other');
      return;
    }
    rec.current?.abort();
    finalText.current = '';
    snapshot.current = '';
    setText('');
    setInterim('');
    setProblem(null);
    setQuiet(false);
    const r = new C();
    r.lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText.current = `${finalText.current} ${res[0].transcript}`.trim();
        else live += res[0].transcript;
      }
      lastHeard.current = Date.now();
      setQuiet(false);
      setInterim(`${finalText.current} ${live}`.trim());
      setState('listening');
    };
    r.onerror = (e) => {
      const map: Record<string, HearProblem> = {
        'not-allowed': 'blocked',
        'service-not-allowed': 'blocked',
        'no-speech': 'nothing',
        'audio-capture': 'no-mic',
        network: 'offline',
        aborted: null,
      };
      setProblem(e.error in map ? map[e.error] : 'other');
    };
    r.onend = () => {
      rec.current = null;
      // Prefer the browser's final words; fall back to what was showing if they were cut short.
      // (Merging the two would repeat the phrase: browsers send the final result after stop().)
      const fin = finalText.current.trim();
      const snap = snapshot.current.trim();
      const heard = snap.length > fin.length ? snap : fin;
      wanted.current = false;
      setInterim('');
      setText(heard);
      setState(heard ? 'heard' : 'idle');
      if (!heard) setProblem((p) => p ?? 'nothing');
    };
    rec.current = r;
    wanted.current = true;
    lastHeard.current = Date.now();
    setState('starting');
    try {
      r.start();
      setState('listening');
    } catch {
      setState('idle');
      setProblem('other');
    }
  }, []);
  /** Stop listening and keep what was heard, for review. */
  const finish = useCallback(() => {
    // Keep interim words too: people tap "done" mid-word, and losing their last phrase is worse.
    snapshot.current = interim;
    rec.current?.stop();
  }, [interim]);
  /** Throw away this attempt. */
  const cancel = useCallback(() => {
    wanted.current = false;
    // A deliberate stop is not a recognition problem: detach before aborting so onend can't report
    // "didn't catch anything".
    if (rec.current) {
      rec.current.onend = null;
      rec.current.onerror = null;
      rec.current.onresult = null;
      rec.current.abort();
    }
    rec.current = null;
    setProblem(null);
    finalText.current = '';
    snapshot.current = '';
    setText('');
    setInterim('');
    setQuiet(false);
    setState('idle');
  }, []);
  useEffect(() => () => rec.current?.abort(), []);
  return { state, text, setText, interim, problem, setProblem, quiet, start, finish, cancel };
}

/**
 * Reads the other person's lines aloud. Captions are always on screen; this is optional.
 * Uses the ElevenLabs voice the user picked (woman or man) when the server has a key, and the
 * closest browser voice otherwise, so speaking never depends on a network call succeeding.
 */
export function useSpeaking() {
  const [speaking, setSpeaking] = useState(false);
  /** 0..1 through the current line. Null if the engine doesn't report it. */
  const [progress, setProgress] = useState<number | null>(null);
  const voice = useRef<SpeechSynthesisVoice | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  /** Bumped on every say/stop, so a late audio response can't start after the user moved on. */
  const turn = useRef(0);
  /** Set when the server has no voice key, so we stop asking for the rest of the session. */
  const serverless = useRef(false);
  useEffect(() => {
    if (!canSpeak()) return;
    const pick = () => {
      voice.current = pickBrowserVoice(window.speechSynthesis.getVoices(), voiceChoice());
    };
    pick();
    window.speechSynthesis.addEventListener?.('voiceschanged', pick);
    window.addEventListener('grid:voice', pick);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', pick);
      window.removeEventListener('grid:voice', pick);
      window.speechSynthesis.cancel();
      audio.current?.pause();
    };
  }, []);
  const end = useCallback((done?: () => void) => {
    setSpeaking(false);
    setProgress(null);
    done?.();
  }, []);
  const browserSay = useCallback(
    (spoken: string, done?: () => void) => {
      if (!canSpeak()) return end(done);
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(spoken);
      if (voice.current) u.voice = voice.current;
      u.rate = 1;
      // Real progress only: some voices never report word boundaries, and then nothing is shown.
      u.onboundary = (e) => {
        if (e.name === 'word' || e.name === undefined)
          setProgress(Math.min(1, (e.charIndex + (e.charLength || 0)) / Math.max(1, spoken.length)));
      };
      u.onend = () => end(done);
      u.onerror = () => end(done);
      window.speechSynthesis.speak(u);
    },
    [end],
  );
  const say = useCallback(
    (text: string, done?: () => void) => {
      const me = ++turn.current;
      audio.current?.pause();
      if (canSpeak()) window.speechSynthesis.cancel();
      const spoken = text.replace(/\[[^\]]*\]/g, '').trim();
      if (!spoken) return end(done);
      setSpeaking(true);
      setProgress(null);
      if (serverless.current) return browserSay(spoken, done);
      void fetch('/api/voice', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: spoken, voice: voiceChoice() }),
      })
        .then(async (r) => {
          if (me !== turn.current) return;
          if (r.status !== 200) {
            if (r.status === 204) serverless.current = true;
            return browserSay(spoken, done);
          }
          const url = URL.createObjectURL(await r.blob());
          if (me !== turn.current) return URL.revokeObjectURL(url);
          const a = new Audio(url);
          audio.current = a;
          a.ontimeupdate = () => a.duration && setProgress(Math.min(1, a.currentTime / a.duration));
          const finish = () => {
            URL.revokeObjectURL(url);
            if (me === turn.current) end(done);
          };
          a.onended = finish;
          a.onerror = finish;
          await a.play().catch(() => {
            URL.revokeObjectURL(url);
            if (me === turn.current) browserSay(spoken, done);
          });
        })
        .catch(() => me === turn.current && browserSay(spoken, done));
    },
    [browserSay, end],
  );
  const stop = useCallback(() => {
    turn.current++;
    audio.current?.pause();
    if (canSpeak()) window.speechSynthesis.cancel();
    setSpeaking(false);
    setProgress(null);
  }, []);
  return { speaking, progress, say, stop };
}
