# Bloom Pro: pricing analysis and recommendation (v2)

Draft for the team, Nov 25, 2026. It answers feedback #9 from the midpoint critique ("add a business model tied to the North Star") and the Week 9 logbook question: who pays, for what, and why that model doesn't push Bloom into the pressure tactics our research warned against.

v2 changes: adds labor and running costs, a break-even model, current market pricing data, and raises the recommended price from CA$2.99 to CA$4.99 a month.

Dec 3 update: section 3 now matches what the iPhone app's upgrade screen (`native/Bloom/Pro.swift`) actually offers. Pro makes AI step suggestions and team gardens unlimited. The AI assistant connector is free for everyone (`docs/mcp.md`), and extra flowers and a season recap move to ideas for later.

---

## 1. The recommendation in one line

**Bloom Pro: CA$4.99 a month or CA$34.99 a year. Free keeps the full core loop. Pro makes AI step suggestions and team gardens unlimited, and never locks anything the North Star depends on.**

The old StoreKit price (2.99) was only a placeholder. Section 5 shows why it would be very hard to cover costs at that price. The iPhone app now uses CA$4.99 / CA$34.99 (see "Open items").

---

## 2. What the course asks of a business model

From the Week 1 to 5 slides, the midpoint brief and our own logbook.

| Course idea | Where | What it means for pricing |
|---|---|---|
| The North Star is "not revenue," but it "moves before the money" | Week 2, North Star template and "one number for the value you create" | Revenue should follow blooms. Pro can't become a second goal that competes with the North Star. |
| Steer by the inputs, not the star | Week 2 | We don't raise revenue by pushing people. We raise it by improving the inputs (return, meaningful step, finish), which makes Pro worth paying for. |
| The vanity-metric trap | Week 2 | Subscriber count alone isn't success. Pro works only if Pro users bloom more, not just use more AI. |
| "Is a human better off, or just more engaged?" and "design is a moral act" | Week 2 | Whoever pays shapes what Bloom optimizes for (our Week 9 note). We charge for capacity and delight, never for pressure. |
| "Spend money" sits on the human-decides end of the autonomy ladder | Week 1 | The purchase must be fully the person's decision: price visible, no tricks, easy cancel. |
| Reinforcing loops, Limits to Growth, Shifting the Burden | Week 4 | We want a value loop (more blooms → more trust → more Pro → better AI and privacy → more blooms), not an engagement loop. A paywall on the core loop would cap our own growth. |
| Prioritize by leverage and agency risk (RICE + agency risk) | Week 5 | Pro features are chosen by how much they help people finish and how little they risk agency. |
| Pretotypes need "skin in the game: a click that costs, a real email, or a dollar" | Week 5 | We test the price with real paywall taps, not "would you pay?" |
| Business Model Canvas: customer segments, revenue streams, cost structure | Week 9 logbook | Section 8 fills in the blocks that pricing touches. |

---

## 3. What Free and Pro include

| | Free | Pro |
|---|---|---|
This is what the iPhone app's upgrade screen shows (`native/Bloom/Pro.swift`). Pro is sold only in the iPhone app, through the App Store. The web app has no upgrade: its Settings page shows "Your plan: Free" and how many AI step suggestions are left this month.

| | Free | Pro |
|---|---|---|
| Ideas, steps, reminders, voice capture | ✓ | ✓ |
| Garden, flower album, your week | ✓ | ✓ |
| AI step suggestions (one idea → several small steps, or a fresh plan for a stuck idea) | 14 a month, then Bloom's built-in rules | Unlimited |
| Team gardens (Together) | 1 | Unlimited |
| People per team garden | Up to 6 (you included) | Unlimited |
| Use Bloom from your AI assistant (Claude, ChatGPT or any MCP client) | ✓ | ✓ |

The 14 suggestions reset on the 1st of each month. Planting a new idea and re-planning a stuck one both count toward them.

**Ideas for later, not built yet:** extra flower species and garden themes, and a season recap of what bloomed this term or year. If we add them, they would be calm Pro extras, never something the core loop needs.

**Why these and not others:**

- **Nothing the North Star depends on is locked.** Capturing, the first step, reminders, the garden and finishing all stay free. When the 14 AI breakdowns are used, Bloom's rules still suggest steps (already how `PlantSheet.swift` works), so nobody is blocked from blooming.
- **Pro sells more help, not less pressure.** Pro only lifts limits on things that cost us money or serve groups. It adds no streaks, scores or reminders. This is the Finch pattern: most features free, and paying feels like a gift, not a debt.
- **More team gardens are for groups, which is where Pro grows.** Free keeps Together whole: one garden of up to six people is enough for a friend group or a project team. Someone running several groups, or a bigger class or club, is exactly the "team plan" audience in section 8, and they get the most from shared gardens once they sync. Existing gardens and people are never removed; only starting, joining or adding beyond the limit asks for Pro.
- **The connector stays free.** The person's own assistant does the thinking, so it costs us nothing beyond hosting and doesn't use Bloom's AI suggestions (`docs/mcp.md`).
- **No streaks, scores or locked progress**, per research theme 4 and P3/P4.

---

## 4. What Bloom costs to run

All amounts in CAD per month. Exchange rate about 1.38.

### Running costs

| Item | Estimate | Notes |
|---|---|---|
| Vercel Pro | ~$28 | Web app and API |
| Supabase Pro | ~$35 | Accounts, gardens, sync |
| Apple Developer Program | ~$11 | US$99 a year |
| Domain, email, misc | ~$5 | |
| AI (Gemini 3.1 Flash-Lite, paid tier) | ~$0.001 per breakdown | ~600 input + ~200 output tokens. A Free user at the full 14 costs ~$0.014. A heavy Pro user at 150 costs ~$0.15 |
| **Fixed subtotal** | **~$80** | Plus about $0.01 per active user for AI |

### Labor

Even as a side project, someone has to fix bugs, answer support emails, keep up with iOS updates and ship small improvements.

| Assumption | Value |
|---|---|
| One part-time maintainer (design + development) | 10 hours a week |
| Rate (junior designer/developer in Toronto) | ~$35 an hour |
| **Labor per month** | **~$1,515** |

**Total to break even: about CA$1,600 a month.** This doesn't pay back the build we've already done, and doesn't include marketing. It is the minimum to keep Bloom alive and cared for.

**Key point:** AI is the smallest cost. Labor is about 95% of the total. So price is set by value and by what it takes to support people's time, not by tokens.

---

## 5. Will it make money? Three price options

Assumptions:

- 60% of payers choose yearly and 40% monthly (yearly plans usually dominate in health and self-care apps).
- Apple keeps 15% (Small Business Program).
- 3% to 5% of monthly active users pay. This is an assumption for a generous freemium app like Finch. Market data on freemium conversion is lower and is covered below.

| Option | Monthly / Yearly | We keep per payer per month | Payers needed to break even | Active users needed at 5% paying | At 3% paying |
|---|---|---|---|---|---|
| A (old placeholder) | $2.99 / $19.99 | ~$1.87 | ~850 | ~17,000 | ~28,500 |
| **B (recommended)** | **$4.99 / $34.99** | **~$3.18** | **~500** | **~10,000** | **~16,700** |
| C | $7.99 / $49.99 | ~$4.84 | ~330 | ~6,600 | ~11,000 |

### What the market data says

- In RevenueCat's State of Subscription Apps 2026 (115,000+ apps), the common price points are about US$7.99 to $9.99 a month and US$29.99 to $39.99 a year. The median yearly price rose to about US$34.80.
- Higher-priced apps earn about 6x more per payer in the first year (US$62.19 vs US$10.69). But lower-priced apps keep users longer: 36% median retention vs 23%.
- Freemium apps convert only about 2.1% of downloads to paid within 35 days, vs 10.7% for hard paywalls.
- Only 17% of new apps reach US$1,000 a month in recurring revenue within two years, and Productivity is one of the hardest categories.

### Reading the options

- **A is too low.** It needs about 70% more paying users than B to cover the same costs. CA$2.99 is also roughly what Goblin Tools charges once for a whole app, so it signals "small utility," not "ongoing care." The 2.99 was fine as a placeholder but won't sustain a maintainer.
- **C fits the market average but not Bloom today.** Our Pro is still light, our users are mostly students, and our research warns that pressure (which a high price creates) turns ideas into obligations. A higher price also lowers retention, which hurts input 1 (return within 7 days).
- **B is the middle.** Our yearly price (CA$34.99, about US$25) sits just under the market's US$29.99 to $39.99 band, and our monthly price is well below the common US$7.99 to $9.99. That keeps us in the "lower-priced" group that retains better, while covering costs with about 40% fewer payers than A.

### Honest answer to "will we make money?"

At CA$4.99, Bloom breaks even at about 500 paying users, which means roughly 10,000 to 17,000 active users. That's realistic for a niche app with a clear audience, but not guaranteed. The goal of this price is **sustainability** (pay for running Bloom and one part-time person), not fast profit. That matches our North Star template, which says the North Star is "not revenue."

If we later want real profit, the lever is not raising the price. It is growing the audience (section 8, school and team plans) and improving the inputs that make Pro worth keeping.

---

## 6. Market comparison

| App | What it does | Price | What it tells us |
|---|---|---|---|
| Goblin Tools | AI "Magic ToDo" breaks tasks into steps | Website free. iOS app CA$2.99 one time | Breakdowns alone are almost a commodity. Pro needs more than unlimited AI. |
| Finch | Self-care pet, calm rewards | Finch Plus about US$40 to US$70 a year, most features free | Closest in feeling. People pay yearly for delight on top of a generous free tier. |
| Tiimo | Visual AI planner for ADHD and autism | Reported about US$6 to US$12 a month, or US$48 to US$80 a year | The top of our range for a full planning app. |
| Market average | RevenueCat SOSA 2026 | ~US$7.99 to $9.99 a month, US$29.99 to $39.99 a year | Bloom at CA$4.99 / CA$34.99 sits below the average monthly price and just under the yearly band. |

Prices checked Nov 25, 2026. Tiimo's price varies a lot between sources, so we quote a range.

---

## 7. Rules for the paywall (what we won't do)

- **Show the price before the tap.** Done in the iPhone app: the paywall shows "CA$34.99 a year (about CA$2.92 a month)" and "CA$4.99 a month", and the button says the price. Until App Store Connect has the products, the app shows these list prices and says Pro isn't on sale yet if someone taps.
- **Offer Pro only when someone asks for more**, for example after the 14th breakdown, as a quiet note next to Bloom's rule-based steps. Never on wilting plants, on return after a break, or in reminders.
- **Never lock the garden, finished shelf, reminders or Together.** Together stays free with one team garden of up to six; Pro only lifts that limit, and the note appears only when someone tries to go past it.
- **No streaks, countdowns, "only today" offers or guilt copy.**
- **Easy cancel:** the paywall's "Cancel anytime" opens Apple's own subscription settings.
- **No auto-converting free trial for now.** Free already lets people try the AI 14 times. If we add a trial later, send a reminder before it charges.
- **Student-friendly option to test later:** a lower yearly price for verified students. Our main audience is students, and lower prices retain better.

---

## 8. Business Model Canvas: the blocks pricing touches

| Block | Bloom |
|---|---|
| Customer segments | People with many unfinished personal ideas, mostly students and young professionals. Later: schools and small teams. |
| Value proposition | Turn a vague idea into a small first step, and feel good coming back to it, without the pressure of a to-do app. |
| Revenue streams | Pro subscription (main). Later: a school or team plan (one payer, many users), which suits our "Together" gardens. |
| Cost structure | Mostly labor (~95%), then hosting, Apple fee, and a small AI cost. |
| Key metric link | North Star: ideas bloomed per active user per month. Revenue is read alongside it, never instead of it. |

---

## 9. How we'll know the price is right

| Question | Measure | What would tell us we're wrong |
|---|---|---|
| Is 14 a month the right Free limit? | Share of monthly active Free users who hit 14 | Over ~15% hit it: the limit is too tight and may be slowing input 2. Raise it. |
| Do people want Pro at this price? | Paywall views → upgrade taps → purchases (a real tap is our "skin in the game" pretotype) | Very few taps after the quota runs out: Pro doesn't offer enough yet. |
| Is CA$4.99 the blocker? | 4 quick price questions (Van Westendorp) with 5 to 8 testers: too cheap, a bargain, getting expensive, too expensive | Most "getting expensive" answers fall below CA$4.99. Then test CA$3.99 / CA$29.99. |
| Does Pro help people finish? (guardrail) | Ideas bloomed per active user per month, Pro vs Free | Pro users use much more AI but don't bloom more: we're selling engagement, not value. |
| Does Free still work? (guardrail) | Free users' 30-day finish rate before and after the paywall ships | It drops: the paywall is getting in the way of the core loop. |

---

## 10. Questions to expect in the final pitch

**"How does Bloom make money?"**
A freemium subscription. The core loop is free forever. Bloom Pro (CA$4.99 a month or CA$34.99 a year) makes AI step suggestions and team gardens unlimited. Using Bloom from your own AI assistant is free for everyone.

**"Will you actually be profitable?"**
Our costs are about CA$1,600 a month, mostly one part-time maintainer. At CA$4.99 we break even at about 500 paying users. The aim is sustainability, not fast profit, which fits our North Star being about finished ideas, not revenue.

**"Doesn't charging for AI hurt your North Star?"**
No. When the 14 breakdowns are used, Bloom's own rules still suggest steps, so nobody is blocked. We also track blooms per user for Free and Pro to make sure Pro adds value instead of engagement.

**"Why not CA$2.99? Or US$9.99 like other apps?"**
At CA$2.99 we'd need about 70% more payers to cover the same costs. At the market's US$7.99 to $9.99, we'd need to lock more features or add pressure, and higher-priced apps keep fewer users. CA$4.99 sits between the two.

**"Why not ads?"**
Ads reward time spent in the app, which is the engagement trap from Week 2. Subscriptions reward people finding Bloom worth keeping.

**"How did you test the price?"**
(Fill in after running section 9.)

---

## Open items for the team

- [x] Agree on the Pro feature list in section 3: unlimited AI step suggestions and team gardens, as on the iPhone upgrade screen. The connector stays free; extra flowers and a season recap are ideas for later
- [ ] Replace token estimates with real averages from the `Bloom AI quality` PostHog dashboard
- [x] Update `Bloom.storekit` to CA$4.99 monthly and add a CA$34.99 yearly product, then show both prices on the paywall (iPhone app)
- [ ] Create the two products (`ca.inf2573.bloom.pro.monthly`, `ca.inf2573.bloom.pro.yearly`) in App Store Connect so TestFlight and the App Store can sell them
- [x] Team gardens on Free: 1 garden, up to 6 people; unlimited on Pro (iPhone app; nothing existing is removed)
- [ ] Check with testers that one garden of six feels generous enough (if many Free users hit it, raise it)
- [ ] Run the price questions with 5 to 8 testers and add results to section 9

## Sources

- RevenueCat, State of Subscription Apps 2026 (summarized by RevenueCat, 9to5Mac and SaaStr)
- Gemini API pricing, ai.google.dev, and third-party summaries (Oct 2026)
- App Store listings for Goblin Tools and Finch, and review sites for Tiimo (checked Nov 25, 2026)
- Course slides Weeks 1 to 5, midpoint brief, `dossier/midpoint-critique.md`, the team logbook, `native/Bloom/Pro.swift`, `native/Bloom/Views/PlantSheet.swift`
