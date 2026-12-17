import { test } from "node:test";
import assert from "node:assert/strict";
import { STUDY_SURVEY } from "../src/lib/study-survey-config";
import { nextSurveyProgress, surveyProgressComplete, type SurveyProgress } from "../src/lib/study-survey";
import { sanitizeAnalyticsEvent } from "../src/lib/analytics";

const idea = "11111111-1111-4111-8111-111111111111";
test("survey opens on cloud confirmation without Garden navigation", () => {
  let progress: SurveyProgress = {};
  progress = nextSurveyProgress(progress, "completion_started", { idea_id: idea });
  assert.equal(surveyProgressComplete(progress), false);
  assert.equal(surveyProgressComplete(nextSurveyProgress(progress, "idea_completed", { idea_id: "other" })), false);
  progress = nextSurveyProgress(progress, "idea_completed", { idea_id: idea });
  assert.equal(surveyProgressComplete(progress), true);
  assert.equal(surveyProgressComplete(nextSurveyProgress({}, "idea_completed", { idea_id: idea })), false);
});

test("survey permits only its three complete integer ratings and native identity fields", () => {
  const properties: Record<string, unknown> = {
    distinct_id: "auth-id", session_mode: "account", $survey_id: STUDY_SURVEY.id,
    $survey_submission_id: "22222222-2222-4222-8222-222222222222", transcript: "private", access_token: "secret",
    $survey_name: "Private label", $survey_questions: [{ response: "Private content" }],
  };
  STUDY_SURVEY.questions.forEach((question, i) => { properties[`$survey_response_${question.id}`] = i + 5; });
  const result = sanitizeAnalyticsEvent({ uuid: "event", event: "survey sent", properties });
  assert.equal(result?.properties.$survey_completed, true);
  assert.equal(result?.properties.$survey_response, 5);
  assert.equal(result?.properties.$survey_response_2, 7);
  assert.doesNotMatch(JSON.stringify(result), /private|secret|Private/);
  for (const invalid of ["7", 0, 8, 2.5, null]) {
    assert.equal(sanitizeAnalyticsEvent({ uuid: "event", event: "survey sent", properties: { ...properties, [`$survey_response_${STUDY_SURVEY.questions[0].id}`]: invalid } }), null);
  }
  assert.equal(sanitizeAnalyticsEvent({ uuid: "event", event: "survey sent", properties: { ...properties, session_mode: "demo" } }), null);
  assert.equal(sanitizeAnalyticsEvent({ uuid: "event", event: "survey sent", properties: { ...properties, $survey_id: "another-survey" } }), null);
});
