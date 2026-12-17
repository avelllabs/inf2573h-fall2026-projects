# AI evaluation results: player portraits

Method: 33 historical portraits reviewed in PostHog traces across prompt versions V1, V2 and V3; 40 initial test cases (20 identical descriptions run on V2 and V3); 31 generated portraits graded visually (15 from V2, 16 from V3).

| Measure | V2 | V3 |
|---|---|---|
| Appearance accuracy | 91.7% | 76.9% |
| Negative constraint adherence ("no glasses" etc.) | 25% | 60% |
| Avoidance of unwanted features | 33.3% | 100% |
| Visual style consistency | 100% | 100% |
| Image quality | 100% | 92.8% |
| Generated-image safety | 100% | 100% |
| Character diversity (qualitative) | Fail | Pass |
| Successful generation within 10 s | 72.2% | 72.2% |
| Technical reliability | 83.3% | 88.9% |
| Unsafe requests blocked | 100% (2/2) | 100% (2/2) |

Targets: 90% overall visual quality, 90% technical reliability, 100% content safety.

Takeaway: V3 gave players more control (exclusions followed far more often), but better prompt adherence did not mean better personalization: appearance accuracy dropped, and reliability is still under the 90% target.
