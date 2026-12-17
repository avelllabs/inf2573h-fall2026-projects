"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useBloom } from "@/lib/store";
import { STUDY_SURVEY } from "@/lib/study-survey-config";
import { canAnswerSurvey, captureSurvey, captureSurveyShown, finishSurvey, subscribeSurvey, surveyIsLive, surveySnapshot } from "@/lib/study-survey-client";

export function StudySurvey() {
  const pathname = usePathname();
  const owner = useSyncExternalStore(subscribeSurvey, surveySnapshot, () => null);
  // Keep the policy and the connector's permission page clear; unfinished feedback stays pending until they return.
  return owner && pathname !== "/privacy" && !pathname.startsWith("/oauth") ? <SurveyForUser key={owner} owner={owner} /> : null;
}

function SurveyForUser({ owner }: { owner: string }) {
  const { notify } = useBloom();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);
  const [answers, setAnswers] = useState<(number | null)[]>([null, null, null]);
  const [submissionId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    void surveyIsLive(controller.signal).then((live) => {
      clearTimeout(timeout);
      if (!controller.signal.aborted && live && canAnswerSurvey(owner)) setReady(true);
    });
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [owner]);

  useEffect(() => {
    const element = dialog.current;
    if (!ready || !element || !canAnswerSurvey(owner)) return;
    element.showModal();
    captureSurveyShown(owner, submissionId);
    return () => { if (element.open) element.close(); };
  }, [ready, owner, submissionId]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!answers.every((answer): answer is number => answer !== null)) return;
    if (!captureSurvey("survey sent", owner, submissionId, answers)) {
      setError("Feedback couldn't be sent. Please try again.");
      return;
    }
    finishSurvey(owner, "sent");
    notify("Thank you for helping Bloom grow.", "Your feedback helps us improve Bloom.");
  }

  return (
    <dialog ref={dialog} className="study-survey" aria-labelledby="study-survey-title" aria-describedby="study-survey-description" onCancel={(event) => event.preventDefault()}>
      <form onSubmit={submit} className="study-survey-panel">
        <p className="eyebrow">A final check-in · 3 questions</p>
        <h2 id="study-survey-title" className="h2">How was Bloom?</h2>
        <p id="study-survey-description" className="sub">Rate your experience from 1 to 7. Your ratings are linked to your signed-in account in PostHog for this study. Please answer all three questions to finish the study.</p>
        {STUDY_SURVEY.questions.map((question, index) => (
          <fieldset className="study-survey-question" key={question.id}>
            <legend>{index + 1}. {question.question}</legend>
            <div className="study-survey-options">
              {Array.from({ length: 7 }, (_, offset) => offset + 1).map((rating) => (
                <label key={rating} className={`study-survey-option ${answers[index] === rating ? "selected" : ""}`}>
                  <input type="radio" name={question.id} value={rating} checked={answers[index] === rating} required onChange={() => setAnswers((previous) => previous.map((answer, i) => i === index ? rating : answer))} />
                  <span>{rating}</span>
                </label>
              ))}
            </div>
            <div className="study-survey-bounds"><span>1 · {question.lowerBoundLabel}</span><span>7 · {question.upperBoundLabel}</span></div>
          </fieldset>
        ))}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="row study-survey-actions">
          <button type="submit" className="btn btn-dark" disabled={answers.some((answer) => answer === null)}>Send feedback</button>
        </div>
      </form>
    </dialog>
  );
}
