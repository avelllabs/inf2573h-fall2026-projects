# LinkedIn and GRID: what to integrate, and what not to

Research and design notes, 26 Nov 2026. Position: LinkedIn is where the network lives; GRID is where
you get better at the conversations that build it. LinkedIn context belongs in GRID only where it
makes a specific conversation, practice session or follow-up better, and only when the user brings it.

## 1. What LinkedIn data is realistically accessible

| Route | What it gives | Who can use it | Fit for GRID |
| --- | --- | --- | --- |
| Sign In with LinkedIn (OpenID Connect, self-serve) | Signed-in member's name, photo, email, locale. No positions, education, skills or connections | Any app | Sign-up convenience only |
| Profile, positions, connections APIs | Full profile, network | Partner programs only (closed to new consumer apps since 2015) | Not available |
| Member Data Portability API (DMA) | The member's full LinkedIn data, with consent, renewed yearly | Members in the EU/EEA/Switzerland only; app must accept extra terms | Future, regional |
| "Get a copy of your data" export | CSVs: Profile, Positions, Education, Skills, Certifications (minutes); Connections with name, company, position, connected-on date (up to ~24 h). Emails only where the connection allows it | Every member, for their own data | Feasible now |
| Profile "Save to PDF" | A resume-style PDF of a profile. Own profile: unlimited. Others': capped (reported 100/month) | Every member | Feasible now (own); careful for others |
| Copy and paste from a profile page | Whatever the user can already see | The user, by hand | Feasible now, user-initiated |
| Scraping, enrichment APIs, automated extensions | Anything | Against LinkedIn's User Agreement. Proxycurl shut down in July 2025 after LinkedIn sued | Never |

Sources: Microsoft Learn, "Sign In with LinkedIn using OpenID Connect"; Microsoft Learn, "Member Data
Portability APIs" and "Member Snapshot API"; LinkedIn Help 50191 (download your data); LinkedIn
newsroom 2025 (Proxycurl); Affinity and Capsule help (Connections.csv import); Dex and folk extension
docs.

## 2. How similar products use LinkedIn

- Personal CRMs (Dex, folk) sync connections through a browser extension and flag title changes.
  Powerful, but they mirror LinkedIn and sit close to its terms. GRID should not become this.
- CRMs (Affinity, Capsule) import the Connections.csv export. Low risk, manual, periodic.
- Resume tools import the user's own profile PDF to prefill a resume.
- Pattern worth copying: the user's own export as the source of truth, re-imported when they like.
  Pattern to avoid: silent sync and bulk-importing a whole network as "relationships".

## 3. Audit: where GRID already touches LinkedIn

| Area | Today | Gap |
| --- | --- | --- |
| Onboarding | Resume upload or paste ("…or LinkedIn About section") | No mention that your own LinkedIn PDF works |
| Settings → Professional background | Reads your export (profile, positions, education, skills, certifications, connections) or a paste; you pick items; provenance labels | Imported context was used in one place only (a practice prompt) |
| Adding people | Paste a headline or signature; Grid fills fields. Pick connections from the export | No way to keep someone's background with provenance; "Connected on LinkedIn" lost the date |
| Prep | Uses goal, role, company, your history | Knows nothing about their path or what you share, so questions stay generic |
| Learn / practice | Uses your role from LinkedIn once | Practice can't rehearse the real person's context |
| Recommendations | Grounded in your own logs | Misses one honest, timely reason to reach out: a new role |
| Skills / growth | Derived from activity | LinkedIn skills unused (correctly never read as gaps) |
| Follow-up | LinkedIn message and 300-character invite note; "Copy and open LinkedIn" | Always opened the messaging page, even for an invite note, which must be sent from their profile |

## 4. Opportunities, by feasibility

### Feasible now (built in this pass)

1. **Their background, from a profile you paste** (person page and Plan a chat). Copy what you see on
   their public profile, paste it, Grid lifts headline, roles, schools and skills line by line
   (`readProfile`, deterministic, no AI, no lookup). You tick what to keep. Each fact is stored with
   source "from their profile, as you pasted it" and the date; one click removes all of it.
2. **In common**, from your own export and their paste (`sharedGround`): exact overlaps only, on
   schools, companies and skills, labelled with both sources. Nothing about them is inferred.
3. **A question from their path**: the latest move in their pasted history becomes one prep
   question whose why says where it came from. Shown as "Their path" in the plan checklist. The real
   AI prompt is told to use these facts only as stated and to cite them.
4. **Follow-up opens on their profile** when you saved its address, which fixes invitation notes
   (Connect → Add a note lives on the profile, not in messaging).
5. **New roles among your people**: re-uploading Connections.csv compares only people already in
   GRID, by full name; changed roles show as before → after, with "Update" and "Plan a check-in".
   Connections already in GRID are no longer offered twice; added ones keep their connected date.
6. **Onboarding hint**: your own LinkedIn "Save to PDF" works where a resume is asked for.

### Prototype / simulated next

- **Practice with their context**: the practice partner takes the person's kept headline and path,
  so you rehearse the actual opener ("I saw you moved from Shopify to Fable…").
- **Evidence for skills you list**: when a captured chat clearly shows a skill you list on LinkedIn,
  offer to save it as a story you can use (never as a missing-skill gap).
- **Upload their profile PDF** instead of pasting, through the same reader and review step.
- **New-role recommendation card** on Home, fed by the export comparison, through the existing
  recommender pipeline (candidate → eligibility → ranking → explanation) with its own evidence.

### Future integration

- Sign In with LinkedIn for faster sign-up (name, photo, email only).
- DMA portability for EU/EEA/Swiss members, replacing manual exports with consented, yearly-renewed
  access, scoped to the user's own profile and connections.
- Any ongoing sync only with explicit, revocable consent and a visible "last updated" date.

### Deliberately not doing

Scraping or enrichment; looking anyone up; bulk-importing connections as relationships; reminders
for people who are only connections; reading LinkedIn skills as gaps; posting or messaging on the
user's behalf.

## 5. Principles applied

- **User control**: nothing arrives without a paste or an upload; every item is ticked, editable
  and removable.
- **Provenance**: every fact says where it came from and when; shared ground names both sources.
- **Consent**: other people's details are limited to what their public profile shows the user, and
  the user chooses what to keep. Avoid sensitive details.
- **Grounded personalization**: deterministic parsing and exact matching; the AI may use kept facts
  only as stated and must cite them.

## 6. Engineering notes

- `Person.background` (array of `{kind, text, org, years, source, added_at}`) and
  `Person.linkedin_url` are new optional fields. Supabase needs `background jsonb` and
  `linkedin_url text` on `people` before this ships beyond the demo.
- Code: `src/lib/linkedin.ts`, `src/components/their-background.tsx`, tests in
  `tests/linkedin.test.ts`.
