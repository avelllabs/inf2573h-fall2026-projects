# Sketch 0

A small probe, not a product. It tests opportunity C from `synthesis/opportunity-tree-v2.md` ("I forget what they told me"): after a chat, the user's messy notes are shown **under the questions they wrote before the chat**, with unanswered questions marked.

Experiment C1 (see the tree): does this beat a plain summary? Show it to 3 people.

## Agency choices
- The app **proposes** a sort. The user can move any line (the dropdown on each line).
- Works after the chat only. Nothing is recorded, sent, saved, or looked up.
- The matcher is plain keyword overlap on purpose. A smarter model would hide whether the *idea* works behind the model's quality.
- Sample data is adapted from `Artifact-1.md`.

## Run
```
npm install
npm run dev
```
Stack: Vite, React, TypeScript, Tailwind v4, shadcn/ui (radix, nova preset).
