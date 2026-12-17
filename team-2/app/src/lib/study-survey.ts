import { STUDY_SURVEY } from "./study-survey-config";

export const participationKey = (owner: string) => `bloom:v1:study-participant:${owner}`;
export const surveyDoneKey = (owner: string) => `bloom:v1:survey:${STUDY_SURVEY.id}:${owner}`;
export const surveyProgressKey = (owner: string) => `bloom:v1:survey-progress:${STUDY_SURVEY.id}:${owner}`;
export type SurveyEventName = "survey shown" | "survey sent" | "survey dismissed";
export const isRating = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 7;

// The native PostHog protocol, restricted to this survey and its three numeric answers.
export function surveyProperties(name: string, raw: Record<string, unknown>): Record<string, unknown> | null {
  if (!["survey shown", "survey sent", "survey dismissed"].includes(name) || raw.$survey_id !== STUDY_SURVEY.id || raw.session_mode !== "account") return null;
  if (typeof raw.$survey_submission_id !== "string" || !/^[0-9a-f-]{36}$/i.test(raw.$survey_submission_id)) return null;
  const properties: Record<string, unknown> = {
    $survey_id: STUDY_SURVEY.id, $survey_name: STUDY_SURVEY.name,
    $survey_submission_id: raw.$survey_submission_id, session_mode: "account",
  };
  if (name === "survey sent") {
    const answers = STUDY_SURVEY.questions.map((question) => raw[`$survey_response_${question.id}`]);
    if (!answers.every(isRating)) return null;
    properties.$survey_completed = true;
    properties.$survey_questions = STUDY_SURVEY.questions.map((question, i) => ({ id: question.id, question: question.question, response: answers[i] }));
    STUDY_SURVEY.questions.forEach((question, i) => {
      properties[`$survey_response_${question.id}`] = answers[i];
      properties[i === 0 ? "$survey_response" : `$survey_response_${i}`] = answers[i];
    });
  } else properties.$survey_partially_completed = false;
  return properties;
}

export type SurveyProgress = Record<string, { confirmed: boolean }>;
// Local intent starts the sequence; cloud confirmation, not Garden navigation, opens the survey.
export function nextSurveyProgress(progress: SurveyProgress, name: string, properties: { idea_id?: string; idea_status?: string }): SurveyProgress {
  const id = properties.idea_id;
  if (name === "completion_started" && id) return { ...progress, [id]: { confirmed: false } };
  if (!id || !progress[id]) return progress;
  if (name === "idea_completed") return { ...progress, [id]: { ...progress[id], confirmed: true } };
  return progress;
}
export function surveyProgressComplete(progress: SurveyProgress) {
  return Object.values(progress).some((item) => item.confirmed);
}
