"use client";

import type { VoiceContext } from "@/lib/task-events";
import { otherLang, SPEECH_LANGS, useSpeech } from "@/lib/useSpeech";

// Joins spoken text onto what is already typed
export function appendSpoken(current: string, spoken: string) {
  const base = current.trim();
  return base ? `${base} ${spoken}` : spoken;
}

type Props = {
  onText: (text: string) => void;
  context?: VoiceContext;
  className?: string;
  label?: string; // what is being dictated, for screen readers
};

// EN/FR switch + mic button, with a status line for live text and errors.
// The buttons and the status line are separate so a parent can place them.
export function VoiceControls({ onText, className = "", label = "voice typing", context = "step" }: Props) {
  const speech = useSpeech(onText, context);
  if (!speech.supported) return null;

  return (
    <>
      <div className={`voice ${className}`}>
        <button
          type="button"
          className="voice-lang"
          onClick={() => speech.setLang(otherLang(speech.lang))}
          aria-label={`Voice language: ${SPEECH_LANGS[speech.lang].name}. Click to switch to ${SPEECH_LANGS[otherLang(speech.lang)].name}.`}
          disabled={speech.listening}
        >
          {SPEECH_LANGS[speech.lang].short}
        </button>
        <button
          type="button"
          className={`mic ${speech.listening ? "on" : ""}`}
          onClick={speech.toggle}
          aria-pressed={speech.listening}
          aria-label={speech.listening ? `Stop ${label}` : `Start ${label}`}
        >
          {speech.listening ? (
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          )}
        </button>
      </div>
      {speech.listening && (
        <p className="listening" aria-live="polite">
          <span className="listening-dot" aria-hidden="true" />
          {speech.interim ? speech.interim : speech.lang === "fr-CA" ? "J’écoute… cliquez sur le carré quand vous avez fini" : "Listening… click the square when you're done"}
        </p>
      )}
      {speech.error && <p className="form-error voice-error" role="alert">{speech.error}</p>}
    </>
  );
}
