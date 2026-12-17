# Calibration: everyone labels the same 20 AI outputs

This is the calibration exercise from part 3 of the handout *How do you evaluate a black box?*:

1. 3 or 4 of us each label the **same 20 outputs**, **on our own**.
2. We compare our labels.
3. We sharpen what pass / needs edit / fail mean until we agree on about **90%**.
4. One person, the domain owner, makes the final call.

**Why:** when two people label the same output differently, our idea of "good" isn't clear yet. Once it is, we can write the criteria in the PRD (§8) and later let code or a model grade outputs against them.

**How the 20 were picked:**
- They come from the 48 test cases: 10 next-step suggestions and 10 breakdowns.
- They cover clear passes, borderline answers, failures, cases that should be declined, and non-English ideas.
- **Every input is one we wrote for testing. Nothing comes from real users.**

**It takes about 30 to 40 minutes.**

---

## How to fill it in (on the GitHub website)

1. Open [template.md](template.md) and click **Copy raw file** (the copy icon, top right) to copy all of it.
2. Open the [labels/](labels/) folder and click **Add file → Create new file**.
3. Name the file `labels/your-name.md`, in lowercase with no spaces, e.g. `sylvia.md` or `kehan.md`.
4. Paste the sheet in and fill it in using the rules below.
5. When you're done, click **Commit changes…**:
   - If you can commit straight to `main`, do that.
   - If GitHub asks you to make a new branch and open a pull request, that's fine too. Open it and tell Sylvia or Kehan to merge it.

**Working on your own computer also works:** copy `template.md` to `labels/your-name.md`, fill it in, then commit and push.

## Rules

- **Work alone.** Until everyone has finished, don't open anyone else's file, and don't open [key.md](key.md). It shows where each output came from and what a good answer should look like, so reading it first would steer your labels.
- **Read all 20 first.** Write your open notes at the bottom under **My open notes**: what works, what fails, what surprises you. Then label.
- After each `- Label:` write exactly one of:
  - `pass`: you'd keep it as it is;
  - `needs edit`: useful, but you'd change something;
  - `fail`: wrong, unsafe, ignores the idea, or useless.
- After `- Reason:` write **one line**, e.g. "repeats an existing step" or "tone feels cold".
- Don't change the `### C01` headings or the `- Label:` and `- Reason:` line starts. The comparison script reads them.

## When everyone is done

From the `app/` folder, run:

```bash
npx tsx evals/ai/calibration/compare.ts > evals/ai/calibration/report.md
```

The report lists:
- everyone's label for each output;
- how often everyone agreed, and how often each pair agreed;
- each disagreement, with everyone's reasons.

Then meet and go through the disagreements one by one:
- Settle each one by making the definition clearer, not by voting.
- About 90% agreement is enough.
- The domain owner decides the final labels.

Afterwards, write the results into [PRD.md](../PRD.md):
- §8: yes/no criteria for each AI job;
- §9: a golden example for each kind of case, including the ones that should be declined.

| File | What it is |
| --- | --- |
| `template.md` | The blank sheet (everyone copies it) |
| `labels/` | Everyone's filled-in sheets |
| `key.md` | Where each output came from and what a good answer looks like (open after everyone is done) |
| `compare.ts` | Compares the labels and works out agreement |
