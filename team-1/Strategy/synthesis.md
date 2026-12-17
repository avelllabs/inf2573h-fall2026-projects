---
week: 3
status: archived
source: interview-transcript.md (1 group interview, ~13 min, several unlabeled participants)
superseded_by: opportunity-solution-tree.md
---

> **Archived.** This was a first-pass synthesis from the auto-transcribed recording
> only. It's superseded by [`opportunity-solution-tree.md`](../opportunity-solution-tree.md),
> which cross-checks the same interview against a speaker-labeled transcript, carries
> page/timestamp locators per quote, and names a single target opportunity with
> proposed tests. Kept here for history; don't cite this file as current.

# Synthesis: fridge inventory app

**Caveats**
- One group interview, so this is a first-pass tree. Every quote is verbatim from the machine transcript, with the timestamp so you can check it against the audio. Speakers are not labeled. Some quotes are from different people.
- Transcription errors are left as-is: "desert" is probably "dessert", and "teaches" is probably "takes".
- Anything without a quote is tagged `[assumption]`.

## 1. Opportunities (with receipts)

| # | Opportunity (their problem) | Exact words | Time |
|---|---|---|---|
| O1 | **Food gets forgotten once it is out of sight** | "it gets pushed to the back of the fridge where you don't often see it" | 04:19 |
| | | "we completely forgot about it because we don't really have time to cut up fruits" | 07:20 |
| | | "for like a good week and a half we just forgot about it" | 05:08 |
| | | "after maybe one or two consumptions we just kind of tend to forget about it" | 02:24 |
| O2 | **They lose track of how much is left and when to use it** | "just tracking how much you've consumed how much is left when it should be consumed" | 05:34 |
| | | "with change of situations you don't actually remember" | 05:24 |
| O3 | **They find out too late that something has spoiled** | "when you actually do go looking for it it's like damn my whole block of cheese is actually really bad now and I have to throw it out" | 04:32 |
| | | "oh we have that maybe we could just make something with the cottage cheese but then it had already gone bad" | 05:16 |
| O4 | **Impulse buys never become routine, so they get forgotten** | "a lot of the purchases are impulse based and not something that we consume on a regular basis" | 02:16 |
| O5 | **Wasting food feels bad, especially the good stuff** | "it feels terrible because a lot of times it's the good stuff" | 02:31 |
| | | "recently grapes went bad that hurt because we don't eat enough fruits" | 12:04 |
| O6 | **They want to finish what they have instead of buying more** | "whatever is there let me make something with what remains rather than going to get more ingredients" | 08:50 |
| | | "this week we're not getting any groceries we're just going to try and finish everything that's in the fridge" | 10:50 |
| | | "we saved it by making desert out of it" | 07:58 |
| O7 | **Leftovers get boring, so they stop eating them** | "we also get sick and tired of looking at the same things that are left un-consumed" | 10:56 |
| O8 | **They judge freshness by senses and intuition, not dates** | "a combination of the listed expiration date and also just like experience" | 12:30 |
| | | "no like research I'm not looking up how long it teaches to go bad" | 12:50 |
| | | "this is smelling a certain way is that good is that bad" | 12:58 |
| O9 | **A partly used item forces a use-it-now decision** | "you use it as much as you can right then and there just to either get rid of it because you don't know when the next time is that you'll be using that product" | 06:42 |
| O10 | **Fridge space and layout are a constraint** | "It's difficult to kind of fit everything like on all of the shelves" | 01:27 |
| | | "We actually bought a second fridge" | 01:16 |

### Existing workarounds (evidence, not opportunities)
- **Placement as a reminder.** "the things that will expire very quickly are sort of in your face as soon as you open it right in front of you" (03:13). They already use position to signal urgency.
- **Time-boxing cooked food.** "if something is cooked on like Monday you know you have like three days to kind of get rid of it" (02:47).
- **Weekly rhythm.** "the first four days I have classes and my sister does too so we're all really busy so we try to just like have something in bulk that doesn't really go bad quickly" (09:06). "Sundays or Saturdays I'm like okay I'm going to meal prep for the week" (11:26).

### Inferred but not quotable
- `[assumption]` **Logging items is worth the effort.** Nobody mentioned logging, tracking apps or receipts. The closest quote is O2, which is a need to track but not a stated wish to log.
- `[assumption]` **Alerts would change behavior.** Nobody asked for reminders or notifications. The forgetting stories are about not seeing the item, and that is not the same as wanting a ping.
- `[assumption]` **They want recipe suggestions.** They plan meals from what remains (O6) and did not say they lack ideas.
- `[assumption]` **A pixel or hand-drawn style matters to users.** Nothing in the interview supports it.
- `[assumption]` **Shelf-life estimates would be trusted.** O8 suggests they trust their own senses more than dates.
- Fridge temperature also came up ("the cottage cheese would not have gotten bad if the fridge temperature was actually slightly lower", 05:44). It is quoted once and probably out of scope, so it is parked here.

## 2. The tree

```
OUTCOME: Weekly Food Items Saved  (North Star)
├── O1  Food gets forgotten once out of sight           ← 4 quotes, several people
│   ├── Fridge home screen that puts oldest / at-risk items front and center
│   ├── "Forgotten" shelf: items untouched for N days
│   └── Alert when an item has sat untouched  [assumption]
├── O3  They find out too late that food has spoiled    ← 2 quotes
│   ├── Freshness colors visible without opening a detail screen
│   └── Days-left indicator on every item
├── O2  They lose track of what's left and when to use it  ← 2 quotes
│   ├── Quick "how much is left" adjust (e.g. half / quarter / almost gone)
│   └── Quantity + opened-date on partial items
├── O6  They want to finish what they have              ← 3 quotes
│   ├── "Use up what I have" recipe suggestions, expiring items first
│   └── "No-grocery week" mode: what can I make from what's here
├── O4  Impulse buys get forgotten                      ← 1 quote
│   └── Extra-visible nudge for items bought outside the usual routine  [assumption]
├── O5  Wasting food feels bad                          ← 2 quotes
│   └── Show "saved" progress, not just "wasted"
├── O8  They judge by senses, not dates                 ← 3 quotes
│   └── Treat dates as estimates; let users mark "still good" / "smells off"
├── O9 / O7 / O10  thin evidence, one quote each
└── [assumption]  Logging is worth it
    ├── Receipt scan
    └── Manual quick-add
```

- Opportunities are phrased from their life. "The fridge home screen" is a solution and sits below O1.
- **Receipt scan** and **notifications** are your headline features and sit under `[assumption]` branches. No quote supports them yet.

## 3. Wire ONE path

**Strongest branch: O1, "food gets forgotten once out of sight."** It has the most quotes, from several people, in unprompted stories (cheese, cottage cheese, apples). It also matches the workaround they already use: "in your face as soon as you open it."

**The one change to make in Sketch 0:** make the pixel-fridge home screen show the items most at risk at the front, in the most visible spot, with a days-left label. Do this before adding any new feature.

I have not seen your Sketch 0, so adapt this to whatever screen it has. Keep it to that single change.

**How to test it:** show the screen to the same kind of people and ask, "When was the last time you found something at the back of your fridge that had gone bad? What would you have needed to see?" Then check whether the front-and-center view would have prevented it.

## Logbook: what did you hear that you did not want to hear?

Candidates for you to confirm or replace:
- Nobody mentioned logging items, and the current workarounds (placement, intuition, meal prep) are free. Your build asks for effort they don't currently spend.
- Several people already plan meals from what's left, so recipe recommendations may be less needed than assumed.
- People trust smell and experience over dates, so date-based alerts may not match how they decide.
