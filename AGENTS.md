# Guide for coding agents

This repository holds six independent student projects from INF2573H (University of Toronto, Fall
2026). Humans should start with [`README.md`](README.md); this file tells an agent how to work here.

## Layout

```
team-1/  FridgePal      Expo (React Native) + Supabase      app code in mobile/
team-2/  Bloom          Next.js + Supabase + SwiftUI         app code in app/, native/
team-3/  SideQuest      plain Node.js, no dependencies       run sketch-2/, data in events/
team-4/  The Gathering  Next.js + Supabase realtime          app code at the folder root
team-5/  Forme          Expo (React Native) + Supabase       app code in health-app/mobile/
team-6/  Grid           Next.js + Supabase                   app code at the folder root
```

Each `team-N/` folder is a self-contained project with its own dependencies, lockfile and README. There
is no shared code, no root `package.json` and no workspace. Always `cd` into one team folder first.

## Before you do anything in a team folder

1. Read that team's `README.md`: what the product is, how to run it, and every environment variable.
2. If the folder has its own `AGENTS.md` or `CLAUDE.md` (team-4, team-6), follow it. It overrides this
   file inside that folder.
3. Read `dossier/README.md` for the design record: strategy, research, system map, evals, risk analysis.

## Running

- Node.js 22 covers every project.
- Five run with no keys on sample or local data (commands in the root README, "Run one in a minute").
  The Gathering needs a Supabase project.
- To add keys, copy that project's `.env.example` to the file name its README gives (`.env` or
  `.env.local`). Never create keys or sign up for services on the user's behalf.

## Rules

- **Never commit secrets.** No `.env` files, keys, tokens or keystores. The root `.gitignore` blocks
  `.env` and `.env.*` except `.env.example`.
- Keep changes inside one team folder unless the task is about the repository itself.
- The `dossier/` folders are the teams' coursework record. Don't edit or reformat them.
- Interview transcripts in the dossiers are anonymized. Don't try to identify participants.

## What these projects have in common

Every team designed around one rule: people must be able to see, question and override what the AI
proposes. To find where the human decides in a project, look for the "What we built" section of its
README, its system map, and its risk analysis in `dossier/`.
