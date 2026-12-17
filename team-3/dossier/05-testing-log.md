# Testing log

Every round of testing, its size, and what it changed.

| When | Round | Result | What it changed |
| :-- | :-- | :-- | :-- |
| Week 3 | Interviews, 2 people | Distance, cost and friends decide whether people go. No screener, so the findings are directional. | Travel time and budget became hard limits in every sketch. |
| Week 5 | Cross-team testing | No results were logged. | — |
| Week 7 | Midpoint reviewers | Branding read as "club night"; the North Star was too host-centric; self-reported attendance would be hard to keep up. | Led to the Sidekick pivot and the Good Nights North Star. |
| Week 10 | Synthetic stress test: 16 personas, 7 crews, 3 runs, both voices | 62 of 84 picks broke someone's limit. Both voices had 31 bad picks (p = 1.0). | Showed the limits to build next: per-person travel time, step-free access. |
| Nov 29 | Crew evals against 3,528 real listings | 74% of checks passed on the first run. 55% of listings had no price. After the fixes, 79%. | Picks now name who can't come; unpriced and thin listings rank lower. |
| From Nov 26 | Usability study, 18 testers (17 completed) | 13 of 17 comfortable sharing budget; Friend voice 78% vs 63% of picks accepted; event page start time right for only 18%. | See [`usability-testing/`](usability-testing/). Form link made the default. |
| Every push | Automated tests in GitHub Actions | 40 test files, about 410 tests (22 in a real browser). Render deploys only after they pass. | Last full run: 39 of 40 files passed. |

Crew eval details are in [`evals/`](evals/).
