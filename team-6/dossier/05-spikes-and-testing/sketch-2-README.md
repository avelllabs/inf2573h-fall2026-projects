# Sketch 2 — after the coffee chat

A flat, calm re-skin and one-flow rebuild of the Sorted Notes idea (opportunity C, experiment C1).
This is a probe, not a product: it runs on fake data, uses plain rules instead of a model, saves
nothing and sends nothing.

## The one flow

After a coffee chat the user:

1. sees the questions they wrote **before** the chat (fixed for this sketch), and pastes their messy
   notes;
2. gets the notes sorted **under those questions**, with each question marked **Answered** or
   **Not answered**;
3. moves any note to a different question or to **Not matched**;
4. sees **next steps** read from the notes, and a **follow-up draft** labelled
   "Draft only. Nothing is sent.".

Everything the app produces is a *suggestion* with **Accept / Edit / Reject**. The user's own words
render plain.

## References (what I took from each)

No `design/references/` folder exists in this repo, so I used the material that is present:

| File | What I took from it |
|---|---|
| `docs/spec.md` | The single wired path, the Must-Have acceptance criteria, the non-goals (no scores, no NSA, no LinkedIn, no auto-send, no capture during the chat), and the "Done" testable criteria. |
| `agency/mentra-agency-review.md` | "Accept / edit / reject" on every AI output, "from your notes: …" sourcing, remove the unsourced claim, the draft label, no LinkedIn/send. |
| `agency/system-map.md` | The blast-radius table: calendar read-only, emails draft-only, no send, no LinkedIn; the AI proposes, the user decides. |
| `sketch-1/mentra_v1_mockup (1).html` | **Content only, not style** — the sample chat (Sarah Chen), key insights, action items and the thank-you draft, adapted into `src/data/sample.ts`. |
| `Artifact-1.md` | The original mockup text behind the sample action items and draft. |

> Asked me for `design/mentra-agency-review.md`, `design/system-map.md` and
> `design/mentra_v2_mockup.html`; those paths do not exist. I read the real files above instead.

## Style rules and how they are met

- **Flat.** No gradients, glow, blur or glassmorphism anywhere.
- **Two accents.** Deep green (`--accent`) for answers/primary actions and warm ochre
  (`--accent-2`) for open/suggested; everything else is neutral.
- **Fonts.** Source Sans 3 for text and Playfair Display for headings, loaded from Google Fonts in
  `src/index.css`. No other fonts.
- **Tokens only.** All values live in `src/styles/tokens.css`; `src/index.css` maps them into Tailwind
  so components use semantic utilities, and no component hard-codes a colour or size.
- **Layout.** Plain rows separated by 1px dividers (`divide-line`, `Divider`); panels only where
  content needs grouping (next steps, draft). No nested cards.
- **Radius.** 10px everywhere — every Tailwind radius token is pinned to `--radius`, so even
  third-party primitives comply. **Shadows: none.**
- **Icons.** Lucide only, default stroke, no emoji.
- **No stat tiles, progress rings, streaks, points or scores.**
- **Accessibility.** Body copy is 16px; interactive targets are ≥44px; all text pairs were checked
  and pass WCAG AA (contrast ≥ 4.5:1 — lowest measured pair is 5.16:1); a visible focus ring is
  defined in `:focus-visible`; `prefers-reduced-motion` disables the one animation.
- **Motion.** A single 150ms fade/slide (`.appear`) when the sorted results appear, and nothing else.

## Agency rules and how they are met

- AI-suggested text is labelled **Suggested** with **Accept / Edit / Reject** (`SuggestedLabel`,
  `SuggestionActions`).
- The user's own text looks plain.
- Every AI output is sourced with **"from your notes: …"** — the suggested placements, the next
  steps, and the draft's takeaway/ask list — or it is not shown.
- Nothing is sent or posted. The draft offers **Copy** and **Open in my email** (a `mailto:` hand-off
  to the user's own client) and no send action. No LinkedIn. No scoring.

## States

| Component | Empty | Loading | Error | Success | Disabled |
|---|---|---|---|---|---|
| `PastePanel` | "Paste at least one line" hint, submit disabled | "Sorting your notes…" live region, field + button disabled | `role="alert"` message + **Try again**, user's text kept | transitions to the sorted view | submit disabled when empty/loading |
| `SortedNotes` / `QuestionGroup` | question with no matches → "Not answered" + guidance | n/a | n/a | note placed under a question → "Answered" | move control disabled while a row is being edited |
| `NotMatched` | "Every line is under a question." | n/a | n/a | rows present | — |
| `NextSteps` / `ActionItemRow` | "Nothing read as a next step." | n/a | n/a | kept item becomes a plain checkbox | buttons disabled when a row is locked |
| `FollowUpDraft` | "Draft my follow-up" prompt | n/a | out-of-date warning when notes changed | editable draft + Copy/email | copy disabled when draft empty |
| Buttons / inputs | — | `aria-busy` | `aria-invalid` | — | `disabled` styling on every variant |

The **error state** is reachable on purpose: tick "Make the next sort fail" in the demo bar.
The sort is simulated with a short timeout so loading is real.

## Files

Created under `sketch-2/` only — no other sketch or route was touched.

- Config copied from `sketch-1` (same stack): `package.json`, `tsconfig*`, `vite.config.ts`,
  `index.html`, `components.json`, `.oxlintrc.json`, `.gitignore`, `public/`.
- `src/styles/tokens.css` — the only place raw values live.
- `src/index.css` — font import, token→Tailwind mapping, base type, focus, the one animation.
- `src/data/sample.ts` — fake data.
- `src/lib/types.ts`, `src/lib/sort.ts`, `src/lib/assist.ts`, `src/lib/utils.ts` — types, matcher,
  next-step/draft rules.
- `src/components/ui/` — `button`, `text-area`, `text-input`, `field`, `status-tag`, `panel`,
  `divider`, `select-field`.
- `src/components/` — `AppHeader`, `DemoBar`, `PastePanel`, `SortedNotes`, `QuestionGroup`,
  `NoteRow`, `NotMatched`, `NextSteps`, `ActionItemRow`, `FollowUpDraft`, `Suggested`.
- `src/App.tsx`, `src/main.tsx`.

## Run

```
cd sketch-2
npm install
npm run dev
```

## Things I was unsure about

- **Reference paths.** `docs/spec.md` exists, but the three `design/…` files and a
  `design/references/` folder do not. I read `agency/…` and the mockup in `sketch-1/` instead.
  See the table above.
- **"Route" vs app.** Sketch 0 and 1 are separate Vite apps, so I made `sketch-2/` a sibling app
  rather than adding a client-side route inside an existing one. Easy to move if you meant a router
  route.
- **"from your notes" on a sorted note.** The note *is* the user's own words, so the AI output is the
  *placement*, not the text. The suggested rows cite "from your notes" anyway.
- **Fonts.** You chose Google Fonts `@import`, which needs network access at runtime and sends an
  unauthenticated request to Google. The app still works offline, just in the fallback stack.
- **Rejected placements.** Rejecting a note's suggested placement moves it to **Not matched** (the
  note is the user's, only the *placement* is dismissed); rejecting a next step dismisses it, with
  Undo.
- **Re-sort vs manual corrections.** Re-sorting keeps a line's settled state when the same line is
  still present, but does not keep per-line *moves* across a changed question set (the P1 nice-to-have
  in the spec). Called out rather than silently claimed.
- **Draft staleness.** Editing a note inline (or going back and re-sorting) flags an existing draft as
  out of date; it is never silently rewritten.
- **No new dependencies** were added; the font choice you picked keeps it that way.
