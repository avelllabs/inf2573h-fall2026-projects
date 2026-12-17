// Public PostHog survey definition. Keep question IDs stable when deploying.
export const STUDY_SURVEY = {
  "id": "01a146c1-3d20-0000-c866-b0af505e8fb9",
  "name": "Bloom usability round 1 \u2014 Final feedback",
  "questions": [
    {
      "id": "4d958bda-3cb8-4286-924c-c8375faa8ab1",
      "type": "rating",
      "question": "Overall, how would you rate your experience using Bloom today?",
      "display": "number",
      "scale": 7,
      "lowerBoundLabel": "Very poor",
      "upperBoundLabel": "Excellent",
      "optional": false,
      "buttonText": "Next"
    },
    {
      "id": "567a480b-6629-4b24-983e-6b21bd7fd5a2",
      "type": "rating",
      "question": "How interested are you in using Bloom again?",
      "display": "number",
      "scale": 7,
      "lowerBoundLabel": "Not at all interested",
      "upperBoundLabel": "Extremely interested",
      "optional": false,
      "buttonText": "Next"
    },
    {
      "id": "4e49be3e-d8ee-4bfb-9b75-0e1d46934ba5",
      "type": "rating",
      "question": "Overall, how easy or difficult was it to use Bloom?",
      "display": "number",
      "scale": 7,
      "lowerBoundLabel": "Very difficult",
      "upperBoundLabel": "Very easy",
      "optional": false,
      "buttonText": "Send feedback"
    }
  ]
} as const;
