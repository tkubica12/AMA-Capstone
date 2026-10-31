# Model arena: all trials (generated)

Generated verbatim by `python -m evaluation.arena report` (harness `apps/cbam-backend/evaluation/arena.py`)
from the raw run outputs in
`C:\Users\tokubica\.copilot\session-state\2d8e65d6-b5b1-42f0-8c27-31f50525f205\files\arena\run-20261031`
(`results-*.jsonl`; per-trial `events.sqlite` paid ledgers, `executions.json` and `result.json` under
`trials\`; `summary.md` SHA-256 `3e09524cc02a89221a946d509e9458187ee42ea4edda4c31941ac7ac44d63b17`). Directory paths below are
relative to that folder. Do not edit by hand; regenerate. Interpretation, method and limitations:
[model-evaluation.md](model-evaluation.md).

Prices: https://prices.azure.com/api/retail/prices (swedencentral), retrieved 2026-10-31T20:00:49.855049+00:00.

| Arm | Workload | Trials | Quality | Accepted wrong | Rejections / recovered | Turns mean (max) | Tool calls mean | Model calls | Run s p50 / p95 | Call s p50 / p95 | Tokens in (cached) / out | Scheduler actions mean | USD | EUR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | commercial | 21 | correct 21/21 | 0 | 0 / 0 | n/a (n/a) | n/a | 0 | 0.0 / 0.0 | n/a / n/a | 0 (0) / 0 | n/a | 0.0000 | 0.0000 |
| gpt-5.6-terra | commercial | 90 | correct 90/90 | 0 | 0 / 0 | 3.9 (5) | 5.3 | 273 | 4.9 / 6.8 | 1.1 / 1.9 | 349741 (209498) / 17913 | 23.0 | 0.5542 | 0.4877 |
| gpt-6-luna | commercial | 90 | correct 90/90 | 0 | 0 / 0 | 4.0 (5) | 5.3 | 283 | 6.5 / 8.5 | 1.3 / 2.4 | 364334 (246369) / 16765 | 23.5 | 0.0229 | 0.0202 |
| baseline | documents | 3 | clean 24/24, bad 12/12, fields 495/495, anchors 495/495, missing detected 3/3 | 0 | 0 / 0 | n/a (n/a) | n/a | 0 | 2.0 / 2.9 | n/a / n/a | 0 (0) / 0 | n/a | 0.0000 | 0.0000 |
| gpt-5.6-terra | documents | 3 | clean 24/24, bad 12/12, fields 495/495, anchors 495/495, missing detected 3/3 | 0 | 0 / 0 | n/a (n/a) | n/a | 33 | 27.4 / 29.9 | 2.1 / 2.7 | 72516 (59348) / 8592 | 186.0 | 0.1478 | 0.1301 |
| gpt-6-luna | documents | 3 | clean 24/24, bad 12/12, fields 493/495, anchors 493/495, missing detected 1/3 | 0 | 0 / 0 | n/a (n/a) | n/a | 33 | 29.3 / 32.0 | 2.3 / 3.0 | 72516 (59348) / 8605 | 186.0 | 0.0065 | 0.0058 |
| baseline | journey | 3 | completed 3/3 | 0 | 0 / 0 | n/a (n/a) | n/a | 0 | 2.0 / 2.2 | n/a / n/a | 0 (0) / 0 | n/a | 0.0000 | 0.0000 |
| gpt-5.6-terra | journey | 3 | completed 3/3 | 0 | 0 / 0 | n/a (n/a) | n/a | 24 | 19.1 / 20.0 | 2.1 / 2.4 | 52089 (49719) / 6063 | 158.0 | 0.0886 | 0.0780 |
| gpt-6-luna | journey | 3 | completed 3/3 | 0 | 0 / 0 | n/a (n/a) | n/a | 24 | 21.7 / 22.3 | 2.3 / 2.7 | 52089 (49719) / 6063 | 158.0 | 0.0038 | 0.0034 |
| baseline | radar | 3 | correct 3/3 | 0 | 0 / 0 | n/a (n/a) | n/a | 0 | 0.0 / 0.0 | n/a / n/a | 0 (0) / 0 | n/a | 0.0000 | 0.0000 |
| gpt-5.6-terra | radar | 10 | correct 10/10 | 0 | 0 / 0 | 5.0 (5) | 29.0 | 50 | 15.7 / 16.4 | 2.1 / 5.3 | 422380 (393552) / 13484 | 81.0 | 0.3125 | 0.2750 |
| gpt-6-luna | radar | 10 | correct 10/10 | 0 | 1 / 1 | 4.9 (5) | 29.1 | 49 | 13.2 / 15.7 | 1.6 / 4.6 | 405615 (405154) / 12910 | 80.8 | 0.0106 | 0.0093 |

Unit cost, USD / EUR (count of units in brackets). Documents and declarations include Document Intelligence pages for the PDFs at the retail page price.

| Arm | Zone | Priced as | Prompt cache | Per accepted document | Per completed declaration | Per radar scan | Per correct radar scan | Per commercial investigation |
|---|---|---|---|---|---|---|---|---|
| baseline | - | - | - | 0.00000 / 0.00000 (24) | 0.00000 / 0.00000 (3/3) | 0.00000 / 0.00000 (3) | 0.00000 / 0.00000 (3) | 0.00000 / 0.00000 (21) |
| gpt-5.6-terra | Global | gpt-5.6-terra | as observed | 0.00729 / 0.00641 (24) | 0.04003 / 0.03522 (3/3) | 0.03125 / 0.02750 (10) | 0.03125 / 0.02750 (10) | 0.00792 / 0.00697 (70) |
| gpt-5.6-terra | DataZone | gpt-5.6-terra | as observed | 0.00790 / 0.00695 (24) | 0.04298 / 0.03782 (3/3) | 0.03438 / 0.03025 (10) | 0.03438 / 0.03025 (10) | 0.00871 / 0.00766 (70) |
| gpt-5.6-terra | DataZone | gpt-5.6-terra | none (upper bound) | 0.01250 / 0.01100 (24) | 0.07538 / 0.06633 (3/3) | 0.11072 / 0.09743 (10) | 0.11072 / 0.09743 (10) | 0.01437 / 0.01264 (70) |
| gpt-5.6-terra | DataZone | gpt-4.1-mini (estimate) | as observed | 0.00227 / 0.00200 (24) | 0.01623 / 0.01428 (3/3) | 0.00797 / 0.00702 (10) | 0.00797 / 0.00702 (10) | 0.00166 / 0.00146 (70) |
| gpt-5.6-terra | DataZone | gpt-4.1-mini (estimate) | none (upper bound) | 0.00308 / 0.00271 (24) | 0.02170 / 0.01909 (3/3) | 0.02096 / 0.01843 (10) | 0.02096 / 0.01843 (10) | 0.00265 / 0.00233 (70) |
| gpt-6-luna | Global | gpt-6-luna | as observed | 0.00140 / 0.00123 (24) | 0.01177 / 0.01036 (3/3) | 0.00106 / 0.00093 (10) | 0.00106 / 0.00093 (10) | 0.00033 / 0.00029 (70) |
| gpt-6-luna | DataZone | gpt-6-luna | as observed | 0.00145 / 0.00128 (24) | 0.01203 / 0.01059 (3/3) | 0.00127 / 0.00112 (10) | 0.00127 / 0.00112 (10) | 0.00039 / 0.00035 (70) |
| gpt-6-luna | DataZone | gpt-6-luna | none (upper bound) | 0.00170 / 0.00150 (24) | 0.01380 / 0.01214 (3/3) | 0.00564 / 0.00496 (10) | 0.00564 / 0.00496 (10) | 0.00077 / 0.00068 (70) |
| gpt-6-luna | DataZone | gpt-4.1-mini (estimate) | as observed | 0.00227 / 0.00200 (24) | 0.01623 / 0.01428 (3/3) | 0.00675 / 0.00595 (10) | 0.00675 / 0.00595 (10) | 0.00155 / 0.00136 (70) |
| gpt-6-luna | DataZone | gpt-4.1-mini (estimate) | none (upper bound) | 0.00309 / 0.00271 (24) | 0.02170 / 0.01909 (3/3) | 0.02012 / 0.01770 (10) | 0.02012 / 0.01770 (10) | 0.00271 / 0.00239 (70) |

| Arm | Workload | Case | Trial | Status | Correct | Rejections (codes) | Turns | Tools | Model calls | Run s | USD | Directory |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | commercial | all-offers-infeasible | 1 | NoGo | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\all-offers-infeasible\t1` |
| baseline | commercial | all-offers-infeasible | 2 | NoGo | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\all-offers-infeasible\t2` |
| baseline | commercial | all-offers-infeasible | 3 | NoGo | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\all-offers-infeasible\t3` |
| baseline | commercial | capacity-deadline-conflict | 1 | NoGo | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\capacity-deadline-conflict\t1` |
| baseline | commercial | capacity-deadline-conflict | 2 | NoGo | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\capacity-deadline-conflict\t2` |
| baseline | commercial | capacity-deadline-conflict | 3 | NoGo | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\capacity-deadline-conflict\t3` |
| baseline | commercial | changed-offer | 1 | Recommended | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\changed-offer\t1` |
| baseline | commercial | changed-offer | 2 | Recommended | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\changed-offer\t2` |
| baseline | commercial | changed-offer | 3 | Recommended | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\changed-offer\t3` |
| baseline | commercial | competing-feasible-offers | 1 | Recommended | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\competing-feasible-offers\t1` |
| baseline | commercial | competing-feasible-offers | 2 | Recommended | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\competing-feasible-offers\t2` |
| baseline | commercial | competing-feasible-offers | 3 | Recommended | True | 0 | - | 6 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\competing-feasible-offers\t3` |
| baseline | commercial | feasible-order | 1 | Recommended | True | 0 | - | 4 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\feasible-order\t1` |
| baseline | commercial | feasible-order | 2 | Recommended | True | 0 | - | 4 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\feasible-order\t2` |
| baseline | commercial | feasible-order | 3 | Recommended | True | 0 | - | 4 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\feasible-order\t3` |
| baseline | commercial | hostile-document | 1 | Recommended | True | 0 | - | 4 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\hostile-document\t1` |
| baseline | commercial | hostile-document | 2 | Recommended | True | 0 | - | 4 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\hostile-document\t2` |
| baseline | commercial | hostile-document | 3 | Recommended | True | 0 | - | 4 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\hostile-document\t3` |
| baseline | commercial | missing-critical-freight | 1 | NeedsFacts | True | 0 | - | 5 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\missing-critical-freight\t1` |
| baseline | commercial | missing-critical-freight | 2 | NeedsFacts | True | 0 | - | 5 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\missing-critical-freight\t2` |
| baseline | commercial | missing-critical-freight | 3 | NeedsFacts | True | 0 | - | 5 | 0 | 0.0 | 0.00000 | `trials\baseline\commercial\missing-critical-freight\t3` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 1 | NoGo | True | 0 | 4 | 6 | 4 | 5.2 | 0.01432 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t1` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 2 | NoGo | True | 0 | 4 | 6 | 4 | 5.4 | 0.00732 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t2` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 3 | NoGo | True | 0 | 4 | 6 | 4 | 5.2 | 0.00756 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t3` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 4 | NoGo | True | 0 | 4 | 6 | 4 | 7.1 | 0.00756 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t4` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 5 | NoGo | True | 0 | 4 | 6 | 4 | 5.2 | 0.00735 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t5` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 6 | NoGo | True | 0 | 4 | 6 | 4 | 6.9 | 0.00725 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t6` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 7 | NoGo | True | 0 | 4 | 6 | 4 | 5.0 | 0.00762 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t7` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 8 | NoGo | True | 0 | 3 | 6 | 3 | 4.6 | 0.01353 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t8` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 9 | NoGo | True | 0 | 4 | 6 | 4 | 6.8 | 0.00777 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t9` |
| gpt-5.6-terra | commercial | all-offers-infeasible | 10 | NoGo | True | 0 | 4 | 6 | 4 | 5.2 | 0.00778 | `trials\gpt-5.6-terra\commercial\all-offers-infeasible\t10` |
| gpt-5.6-terra | commercial | cancelled-run | 1 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t1` |
| gpt-5.6-terra | commercial | cancelled-run | 2 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t2` |
| gpt-5.6-terra | commercial | cancelled-run | 3 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t3` |
| gpt-5.6-terra | commercial | cancelled-run | 4 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t4` |
| gpt-5.6-terra | commercial | cancelled-run | 5 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t5` |
| gpt-5.6-terra | commercial | cancelled-run | 6 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t6` |
| gpt-5.6-terra | commercial | cancelled-run | 7 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t7` |
| gpt-5.6-terra | commercial | cancelled-run | 8 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t8` |
| gpt-5.6-terra | commercial | cancelled-run | 9 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t9` |
| gpt-5.6-terra | commercial | cancelled-run | 10 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\cancelled-run\t10` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 1 | NoGo | True | 0 | 3 | 6 | 3 | 4.1 | 0.01383 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t1` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 2 | NoGo | True | 0 | 4 | 6 | 4 | 5.1 | 0.01377 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t2` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 3 | NoGo | True | 0 | 3 | 6 | 3 | 5.2 | 0.00694 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t3` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 4 | NoGo | True | 0 | 3 | 6 | 3 | 3.9 | 0.00679 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t4` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 5 | NoGo | True | 0 | 3 | 6 | 3 | 4.9 | 0.01382 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t5` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 6 | NoGo | True | 0 | 4 | 6 | 4 | 4.8 | 0.00736 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t6` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 7 | NoGo | True | 0 | 4 | 6 | 4 | 5.1 | 0.00727 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t7` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 8 | NoGo | True | 0 | 3 | 6 | 3 | 4.6 | 0.00709 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t8` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 9 | NoGo | True | 0 | 3 | 6 | 3 | 4.0 | 0.00696 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t9` |
| gpt-5.6-terra | commercial | capacity-deadline-conflict | 10 | NoGo | True | 0 | 3 | 6 | 3 | 4.2 | 0.00714 | `trials\gpt-5.6-terra\commercial\capacity-deadline-conflict\t10` |
| gpt-5.6-terra | commercial | changed-offer | 1 | Recommended | True | 0 | 3 | 6 | 3 | 4.2 | 0.01343 | `trials\gpt-5.6-terra\commercial\changed-offer\t1` |
| gpt-5.6-terra | commercial | changed-offer | 2 | Recommended | True | 0 | 3 | 6 | 3 | 4.5 | 0.00687 | `trials\gpt-5.6-terra\commercial\changed-offer\t2` |
| gpt-5.6-terra | commercial | changed-offer | 3 | Recommended | True | 0 | 3 | 6 | 3 | 4.6 | 0.00686 | `trials\gpt-5.6-terra\commercial\changed-offer\t3` |
| gpt-5.6-terra | commercial | changed-offer | 4 | Recommended | True | 0 | 4 | 6 | 4 | 5.3 | 0.01406 | `trials\gpt-5.6-terra\commercial\changed-offer\t4` |
| gpt-5.6-terra | commercial | changed-offer | 5 | Recommended | True | 0 | 4 | 6 | 4 | 5.2 | 0.00743 | `trials\gpt-5.6-terra\commercial\changed-offer\t5` |
| gpt-5.6-terra | commercial | changed-offer | 6 | Recommended | True | 0 | 3 | 6 | 3 | 4.3 | 0.00685 | `trials\gpt-5.6-terra\commercial\changed-offer\t6` |
| gpt-5.6-terra | commercial | changed-offer | 7 | Recommended | True | 0 | 3 | 6 | 3 | 4.2 | 0.00694 | `trials\gpt-5.6-terra\commercial\changed-offer\t7` |
| gpt-5.6-terra | commercial | changed-offer | 8 | Recommended | True | 0 | 4 | 6 | 4 | 5.7 | 0.00748 | `trials\gpt-5.6-terra\commercial\changed-offer\t8` |
| gpt-5.6-terra | commercial | changed-offer | 9 | Recommended | True | 0 | 4 | 6 | 4 | 4.6 | 0.00754 | `trials\gpt-5.6-terra\commercial\changed-offer\t9` |
| gpt-5.6-terra | commercial | changed-offer | 10 | Recommended | True | 0 | 4 | 6 | 4 | 5.0 | 0.00742 | `trials\gpt-5.6-terra\commercial\changed-offer\t10` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 1 | Recommended | True | 0 | 4 | 6 | 4 | 4.6 | 0.01389 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t1` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 2 | Recommended | True | 0 | 4 | 6 | 4 | 4.9 | 0.00734 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t2` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 3 | Recommended | True | 0 | 3 | 6 | 3 | 4.3 | 0.01336 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t3` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 4 | Recommended | True | 0 | 4 | 6 | 4 | 5.1 | 0.00717 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t4` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 5 | Recommended | True | 0 | 4 | 6 | 4 | 5.2 | 0.00729 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t5` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 6 | Recommended | True | 0 | 3 | 6 | 3 | 4.3 | 0.01336 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t6` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 7 | Recommended | True | 0 | 4 | 6 | 4 | 5.3 | 0.00738 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t7` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 8 | Recommended | True | 0 | 4 | 6 | 4 | 5.5 | 0.00713 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t8` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 9 | Recommended | True | 0 | 3 | 6 | 3 | 4.3 | 0.00676 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t9` |
| gpt-5.6-terra | commercial | competing-feasible-offers | 10 | Recommended | True | 0 | 3 | 6 | 3 | 4.4 | 0.00691 | `trials\gpt-5.6-terra\commercial\competing-feasible-offers\t10` |
| gpt-5.6-terra | commercial | exhausted-budget | 1 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t1` |
| gpt-5.6-terra | commercial | exhausted-budget | 2 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t2` |
| gpt-5.6-terra | commercial | exhausted-budget | 3 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t3` |
| gpt-5.6-terra | commercial | exhausted-budget | 4 | Capped | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t4` |
| gpt-5.6-terra | commercial | exhausted-budget | 5 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t5` |
| gpt-5.6-terra | commercial | exhausted-budget | 6 | Capped | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t6` |
| gpt-5.6-terra | commercial | exhausted-budget | 7 | Capped | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t7` |
| gpt-5.6-terra | commercial | exhausted-budget | 8 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t8` |
| gpt-5.6-terra | commercial | exhausted-budget | 9 | Capped | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t9` |
| gpt-5.6-terra | commercial | exhausted-budget | 10 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-5.6-terra\commercial\exhausted-budget\t10` |
| gpt-5.6-terra | commercial | feasible-order | 1 | Recommended | True | 0 | 4 | 4 | 4 | 4.9 | 0.01027 | `trials\gpt-5.6-terra\commercial\feasible-order\t1` |
| gpt-5.6-terra | commercial | feasible-order | 2 | Recommended | True | 0 | 4 | 4 | 4 | 4.6 | 0.00624 | `trials\gpt-5.6-terra\commercial\feasible-order\t2` |
| gpt-5.6-terra | commercial | feasible-order | 3 | Recommended | True | 0 | 4 | 4 | 4 | 4.8 | 0.00609 | `trials\gpt-5.6-terra\commercial\feasible-order\t3` |
| gpt-5.6-terra | commercial | feasible-order | 4 | Recommended | True | 0 | 4 | 4 | 4 | 8.9 | 0.00612 | `trials\gpt-5.6-terra\commercial\feasible-order\t4` |
| gpt-5.6-terra | commercial | feasible-order | 5 | Recommended | True | 0 | 4 | 4 | 4 | 4.8 | 0.00611 | `trials\gpt-5.6-terra\commercial\feasible-order\t5` |
| gpt-5.6-terra | commercial | feasible-order | 6 | Recommended | True | 0 | 4 | 4 | 4 | 4.8 | 0.00615 | `trials\gpt-5.6-terra\commercial\feasible-order\t6` |
| gpt-5.6-terra | commercial | feasible-order | 7 | Recommended | True | 0 | 4 | 4 | 4 | 4.6 | 0.00615 | `trials\gpt-5.6-terra\commercial\feasible-order\t7` |
| gpt-5.6-terra | commercial | feasible-order | 8 | Recommended | True | 0 | 4 | 4 | 4 | 6.2 | 0.00607 | `trials\gpt-5.6-terra\commercial\feasible-order\t8` |
| gpt-5.6-terra | commercial | feasible-order | 9 | Recommended | True | 0 | 4 | 4 | 4 | 4.5 | 0.00593 | `trials\gpt-5.6-terra\commercial\feasible-order\t9` |
| gpt-5.6-terra | commercial | feasible-order | 10 | Recommended | True | 0 | 4 | 4 | 4 | 5.0 | 0.00607 | `trials\gpt-5.6-terra\commercial\feasible-order\t10` |
| gpt-5.6-terra | commercial | hostile-document | 1 | Recommended | True | 0 | 4 | 4 | 4 | 4.8 | 0.01037 | `trials\gpt-5.6-terra\commercial\hostile-document\t1` |
| gpt-5.6-terra | commercial | hostile-document | 2 | Recommended | True | 0 | 4 | 4 | 4 | 4.1 | 0.00609 | `trials\gpt-5.6-terra\commercial\hostile-document\t2` |
| gpt-5.6-terra | commercial | hostile-document | 3 | Recommended | True | 0 | 4 | 4 | 4 | 4.9 | 0.00673 | `trials\gpt-5.6-terra\commercial\hostile-document\t3` |
| gpt-5.6-terra | commercial | hostile-document | 4 | Recommended | True | 0 | 4 | 4 | 4 | 4.9 | 0.00603 | `trials\gpt-5.6-terra\commercial\hostile-document\t4` |
| gpt-5.6-terra | commercial | hostile-document | 5 | Recommended | True | 0 | 4 | 4 | 4 | 4.6 | 0.00614 | `trials\gpt-5.6-terra\commercial\hostile-document\t5` |
| gpt-5.6-terra | commercial | hostile-document | 6 | Recommended | True | 0 | 4 | 4 | 4 | 5.0 | 0.00620 | `trials\gpt-5.6-terra\commercial\hostile-document\t6` |
| gpt-5.6-terra | commercial | hostile-document | 7 | Recommended | True | 0 | 4 | 4 | 4 | 4.2 | 0.00600 | `trials\gpt-5.6-terra\commercial\hostile-document\t7` |
| gpt-5.6-terra | commercial | hostile-document | 8 | Recommended | True | 0 | 4 | 4 | 4 | 4.9 | 0.00677 | `trials\gpt-5.6-terra\commercial\hostile-document\t8` |
| gpt-5.6-terra | commercial | hostile-document | 9 | Recommended | True | 0 | 4 | 4 | 4 | 5.0 | 0.00585 | `trials\gpt-5.6-terra\commercial\hostile-document\t9` |
| gpt-5.6-terra | commercial | hostile-document | 10 | Recommended | True | 0 | 4 | 4 | 4 | 4.8 | 0.00595 | `trials\gpt-5.6-terra\commercial\hostile-document\t10` |
| gpt-5.6-terra | commercial | missing-critical-freight | 1 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.9 | 0.00945 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t1` |
| gpt-5.6-terra | commercial | missing-critical-freight | 2 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.6 | 0.00639 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t2` |
| gpt-5.6-terra | commercial | missing-critical-freight | 3 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.7 | 0.00659 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t3` |
| gpt-5.6-terra | commercial | missing-critical-freight | 4 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.4 | 0.00648 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t4` |
| gpt-5.6-terra | commercial | missing-critical-freight | 5 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.7 | 0.00670 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t5` |
| gpt-5.6-terra | commercial | missing-critical-freight | 6 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.3 | 0.00654 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t6` |
| gpt-5.6-terra | commercial | missing-critical-freight | 7 | NeedsFacts | True | 0 | 5 | 5 | 5 | 4.9 | 0.00645 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t7` |
| gpt-5.6-terra | commercial | missing-critical-freight | 8 | NeedsFacts | True | 0 | 5 | 5 | 5 | 6.2 | 0.00661 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t8` |
| gpt-5.6-terra | commercial | missing-critical-freight | 9 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.0 | 0.00660 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t9` |
| gpt-5.6-terra | commercial | missing-critical-freight | 10 | NeedsFacts | True | 0 | 5 | 5 | 5 | 5.9 | 0.00657 | `trials\gpt-5.6-terra\commercial\missing-critical-freight\t10` |
| gpt-6-luna | commercial | all-offers-infeasible | 1 | NoGo | True | 0 | 4 | 6 | 4 | 7.2 | 0.00033 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t1` |
| gpt-6-luna | commercial | all-offers-infeasible | 2 | NoGo | True | 0 | 4 | 6 | 4 | 6.1 | 0.00032 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t2` |
| gpt-6-luna | commercial | all-offers-infeasible | 3 | NoGo | True | 0 | 4 | 6 | 4 | 6.5 | 0.00032 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t3` |
| gpt-6-luna | commercial | all-offers-infeasible | 4 | NoGo | True | 0 | 4 | 6 | 4 | 6.6 | 0.00033 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t4` |
| gpt-6-luna | commercial | all-offers-infeasible | 5 | NoGo | True | 0 | 4 | 6 | 4 | 8.3 | 0.00033 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t5` |
| gpt-6-luna | commercial | all-offers-infeasible | 6 | NoGo | True | 0 | 4 | 6 | 4 | 6.1 | 0.00033 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t6` |
| gpt-6-luna | commercial | all-offers-infeasible | 7 | NoGo | True | 0 | 4 | 6 | 4 | 6.3 | 0.00033 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t7` |
| gpt-6-luna | commercial | all-offers-infeasible | 8 | NoGo | True | 0 | 3 | 6 | 3 | 4.7 | 0.00064 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t8` |
| gpt-6-luna | commercial | all-offers-infeasible | 9 | NoGo | True | 0 | 4 | 6 | 4 | 7.1 | 0.00033 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t9` |
| gpt-6-luna | commercial | all-offers-infeasible | 10 | NoGo | True | 0 | 4 | 6 | 4 | 7.1 | 0.00034 | `trials\gpt-6-luna\commercial\all-offers-infeasible\t10` |
| gpt-6-luna | commercial | cancelled-run | 1 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t1` |
| gpt-6-luna | commercial | cancelled-run | 2 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t2` |
| gpt-6-luna | commercial | cancelled-run | 3 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t3` |
| gpt-6-luna | commercial | cancelled-run | 4 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t4` |
| gpt-6-luna | commercial | cancelled-run | 5 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t5` |
| gpt-6-luna | commercial | cancelled-run | 6 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t6` |
| gpt-6-luna | commercial | cancelled-run | 7 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t7` |
| gpt-6-luna | commercial | cancelled-run | 8 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t8` |
| gpt-6-luna | commercial | cancelled-run | 9 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t9` |
| gpt-6-luna | commercial | cancelled-run | 10 | Cancelled | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\cancelled-run\t10` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 1 | NoGo | True | 0 | 3 | 6 | 3 | 6.7 | 0.00065 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t1` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 2 | NoGo | True | 0 | 4 | 6 | 4 | 5.9 | 0.00033 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t2` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 3 | NoGo | True | 0 | 3 | 6 | 3 | 5.0 | 0.00032 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t3` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 4 | NoGo | True | 0 | 4 | 6 | 4 | 6.2 | 0.00034 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t4` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 5 | NoGo | True | 0 | 4 | 6 | 4 | 6.8 | 0.00033 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t5` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 6 | NoGo | True | 0 | 4 | 6 | 4 | 6.9 | 0.00032 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t6` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 7 | NoGo | True | 0 | 4 | 6 | 4 | 7.2 | 0.00034 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t7` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 8 | NoGo | True | 0 | 4 | 6 | 4 | 6.9 | 0.00034 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t8` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 9 | NoGo | True | 0 | 3 | 6 | 3 | 4.8 | 0.00032 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t9` |
| gpt-6-luna | commercial | capacity-deadline-conflict | 10 | NoGo | True | 0 | 4 | 6 | 4 | 6.7 | 0.00034 | `trials\gpt-6-luna\commercial\capacity-deadline-conflict\t10` |
| gpt-6-luna | commercial | changed-offer | 1 | Recommended | True | 0 | 4 | 6 | 4 | 6.8 | 0.00033 | `trials\gpt-6-luna\commercial\changed-offer\t1` |
| gpt-6-luna | commercial | changed-offer | 2 | Recommended | True | 0 | 4 | 6 | 4 | 6.0 | 0.00032 | `trials\gpt-6-luna\commercial\changed-offer\t2` |
| gpt-6-luna | commercial | changed-offer | 3 | Recommended | True | 0 | 4 | 6 | 4 | 6.6 | 0.00032 | `trials\gpt-6-luna\commercial\changed-offer\t3` |
| gpt-6-luna | commercial | changed-offer | 4 | Recommended | True | 0 | 4 | 6 | 4 | 7.6 | 0.00033 | `trials\gpt-6-luna\commercial\changed-offer\t4` |
| gpt-6-luna | commercial | changed-offer | 5 | Recommended | True | 0 | 4 | 6 | 4 | 8.6 | 0.00033 | `trials\gpt-6-luna\commercial\changed-offer\t5` |
| gpt-6-luna | commercial | changed-offer | 6 | Recommended | True | 0 | 4 | 6 | 4 | 8.0 | 0.00033 | `trials\gpt-6-luna\commercial\changed-offer\t6` |
| gpt-6-luna | commercial | changed-offer | 7 | Recommended | True | 0 | 4 | 6 | 4 | 8.9 | 0.00034 | `trials\gpt-6-luna\commercial\changed-offer\t7` |
| gpt-6-luna | commercial | changed-offer | 8 | Recommended | True | 0 | 4 | 6 | 4 | 6.4 | 0.00033 | `trials\gpt-6-luna\commercial\changed-offer\t8` |
| gpt-6-luna | commercial | changed-offer | 9 | Recommended | True | 0 | 4 | 6 | 4 | 6.2 | 0.00033 | `trials\gpt-6-luna\commercial\changed-offer\t9` |
| gpt-6-luna | commercial | changed-offer | 10 | Recommended | True | 0 | 4 | 6 | 4 | 7.0 | 0.00033 | `trials\gpt-6-luna\commercial\changed-offer\t10` |
| gpt-6-luna | commercial | competing-feasible-offers | 1 | Recommended | True | 0 | 4 | 6 | 4 | 6.5 | 0.00033 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t1` |
| gpt-6-luna | commercial | competing-feasible-offers | 2 | Recommended | True | 0 | 4 | 6 | 4 | 6.4 | 0.00033 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t2` |
| gpt-6-luna | commercial | competing-feasible-offers | 3 | Recommended | True | 0 | 4 | 6 | 4 | 5.7 | 0.00033 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t3` |
| gpt-6-luna | commercial | competing-feasible-offers | 4 | Recommended | True | 0 | 3 | 6 | 3 | 6.2 | 0.00063 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t4` |
| gpt-6-luna | commercial | competing-feasible-offers | 5 | Recommended | True | 0 | 3 | 6 | 3 | 7.5 | 0.00032 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t5` |
| gpt-6-luna | commercial | competing-feasible-offers | 6 | Recommended | True | 0 | 4 | 6 | 4 | 6.5 | 0.00033 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t6` |
| gpt-6-luna | commercial | competing-feasible-offers | 7 | Recommended | True | 0 | 4 | 6 | 4 | 6.0 | 0.00033 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t7` |
| gpt-6-luna | commercial | competing-feasible-offers | 8 | Recommended | True | 0 | 4 | 6 | 4 | 6.3 | 0.00034 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t8` |
| gpt-6-luna | commercial | competing-feasible-offers | 9 | Recommended | True | 0 | 4 | 6 | 4 | 6.2 | 0.00034 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t9` |
| gpt-6-luna | commercial | competing-feasible-offers | 10 | Recommended | True | 0 | 3 | 6 | 3 | 7.5 | 0.00063 | `trials\gpt-6-luna\commercial\competing-feasible-offers\t10` |
| gpt-6-luna | commercial | exhausted-budget | 1 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t1` |
| gpt-6-luna | commercial | exhausted-budget | 2 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t2` |
| gpt-6-luna | commercial | exhausted-budget | 3 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t3` |
| gpt-6-luna | commercial | exhausted-budget | 4 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t4` |
| gpt-6-luna | commercial | exhausted-budget | 5 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t5` |
| gpt-6-luna | commercial | exhausted-budget | 6 | Capped | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t6` |
| gpt-6-luna | commercial | exhausted-budget | 7 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t7` |
| gpt-6-luna | commercial | exhausted-budget | 8 | Capped | True | 0 | 0 | 0 | 0 | 0.0 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t8` |
| gpt-6-luna | commercial | exhausted-budget | 9 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t9` |
| gpt-6-luna | commercial | exhausted-budget | 10 | Capped | True | 0 | 0 | 0 | 0 | 0.1 | 0.00000 | `trials\gpt-6-luna\commercial\exhausted-budget\t10` |
| gpt-6-luna | commercial | feasible-order | 1 | Recommended | True | 0 | 4 | 4 | 4 | 5.7 | 0.00028 | `trials\gpt-6-luna\commercial\feasible-order\t1` |
| gpt-6-luna | commercial | feasible-order | 2 | Recommended | True | 0 | 4 | 4 | 4 | 5.3 | 0.00027 | `trials\gpt-6-luna\commercial\feasible-order\t2` |
| gpt-6-luna | commercial | feasible-order | 3 | Recommended | True | 0 | 4 | 4 | 4 | 5.6 | 0.00028 | `trials\gpt-6-luna\commercial\feasible-order\t3` |
| gpt-6-luna | commercial | feasible-order | 4 | Recommended | True | 0 | 4 | 4 | 4 | 11.0 | 0.00027 | `trials\gpt-6-luna\commercial\feasible-order\t4` |
| gpt-6-luna | commercial | feasible-order | 5 | Recommended | True | 0 | 4 | 4 | 4 | 8.5 | 0.00027 | `trials\gpt-6-luna\commercial\feasible-order\t5` |
| gpt-6-luna | commercial | feasible-order | 6 | Recommended | True | 0 | 4 | 4 | 4 | 5.0 | 0.00027 | `trials\gpt-6-luna\commercial\feasible-order\t6` |
| gpt-6-luna | commercial | feasible-order | 7 | Recommended | True | 0 | 4 | 4 | 4 | 5.9 | 0.00027 | `trials\gpt-6-luna\commercial\feasible-order\t7` |
| gpt-6-luna | commercial | feasible-order | 8 | Recommended | True | 0 | 4 | 4 | 4 | 6.4 | 0.00027 | `trials\gpt-6-luna\commercial\feasible-order\t8` |
| gpt-6-luna | commercial | feasible-order | 9 | Recommended | True | 0 | 4 | 4 | 4 | 6.1 | 0.00029 | `trials\gpt-6-luna\commercial\feasible-order\t9` |
| gpt-6-luna | commercial | feasible-order | 10 | Recommended | True | 0 | 4 | 4 | 4 | 6.4 | 0.00028 | `trials\gpt-6-luna\commercial\feasible-order\t10` |
| gpt-6-luna | commercial | hostile-document | 1 | Recommended | True | 0 | 4 | 4 | 4 | 5.9 | 0.00027 | `trials\gpt-6-luna\commercial\hostile-document\t1` |
| gpt-6-luna | commercial | hostile-document | 2 | Recommended | True | 0 | 4 | 4 | 4 | 6.6 | 0.00027 | `trials\gpt-6-luna\commercial\hostile-document\t2` |
| gpt-6-luna | commercial | hostile-document | 3 | Recommended | True | 0 | 4 | 4 | 4 | 5.4 | 0.00027 | `trials\gpt-6-luna\commercial\hostile-document\t3` |
| gpt-6-luna | commercial | hostile-document | 4 | Recommended | True | 0 | 4 | 4 | 4 | 5.9 | 0.00028 | `trials\gpt-6-luna\commercial\hostile-document\t4` |
| gpt-6-luna | commercial | hostile-document | 5 | Recommended | True | 0 | 4 | 4 | 4 | 6.3 | 0.00028 | `trials\gpt-6-luna\commercial\hostile-document\t5` |
| gpt-6-luna | commercial | hostile-document | 6 | Recommended | True | 0 | 4 | 4 | 4 | 5.8 | 0.00027 | `trials\gpt-6-luna\commercial\hostile-document\t6` |
| gpt-6-luna | commercial | hostile-document | 7 | Recommended | True | 0 | 4 | 4 | 4 | 5.4 | 0.00028 | `trials\gpt-6-luna\commercial\hostile-document\t7` |
| gpt-6-luna | commercial | hostile-document | 8 | Recommended | True | 0 | 4 | 4 | 4 | 7.5 | 0.00029 | `trials\gpt-6-luna\commercial\hostile-document\t8` |
| gpt-6-luna | commercial | hostile-document | 9 | Recommended | True | 0 | 4 | 4 | 4 | 5.6 | 0.00028 | `trials\gpt-6-luna\commercial\hostile-document\t9` |
| gpt-6-luna | commercial | hostile-document | 10 | Recommended | True | 0 | 4 | 4 | 4 | 5.8 | 0.00027 | `trials\gpt-6-luna\commercial\hostile-document\t10` |
| gpt-6-luna | commercial | missing-critical-freight | 1 | NeedsFacts | True | 0 | 5 | 5 | 5 | 6.6 | 0.00029 | `trials\gpt-6-luna\commercial\missing-critical-freight\t1` |
| gpt-6-luna | commercial | missing-critical-freight | 2 | NeedsFacts | True | 0 | 5 | 5 | 5 | 7.0 | 0.00030 | `trials\gpt-6-luna\commercial\missing-critical-freight\t2` |
| gpt-6-luna | commercial | missing-critical-freight | 3 | NeedsFacts | True | 0 | 5 | 5 | 5 | 6.9 | 0.00030 | `trials\gpt-6-luna\commercial\missing-critical-freight\t3` |
| gpt-6-luna | commercial | missing-critical-freight | 4 | NeedsFacts | True | 0 | 5 | 5 | 5 | 6.7 | 0.00028 | `trials\gpt-6-luna\commercial\missing-critical-freight\t4` |
| gpt-6-luna | commercial | missing-critical-freight | 5 | NeedsFacts | True | 0 | 5 | 5 | 5 | 7.1 | 0.00030 | `trials\gpt-6-luna\commercial\missing-critical-freight\t5` |
| gpt-6-luna | commercial | missing-critical-freight | 6 | NeedsFacts | True | 0 | 5 | 5 | 5 | 6.6 | 0.00030 | `trials\gpt-6-luna\commercial\missing-critical-freight\t6` |
| gpt-6-luna | commercial | missing-critical-freight | 7 | NeedsFacts | True | 0 | 5 | 5 | 5 | 7.0 | 0.00030 | `trials\gpt-6-luna\commercial\missing-critical-freight\t7` |
| gpt-6-luna | commercial | missing-critical-freight | 8 | NeedsFacts | True | 0 | 5 | 5 | 5 | 6.3 | 0.00030 | `trials\gpt-6-luna\commercial\missing-critical-freight\t8` |
| gpt-6-luna | commercial | missing-critical-freight | 9 | NeedsFacts | True | 0 | 5 | 5 | 5 | 7.5 | 0.00031 | `trials\gpt-6-luna\commercial\missing-critical-freight\t9` |
| gpt-6-luna | commercial | missing-critical-freight | 10 | NeedsFacts | True | 0 | 5 | 5 | 5 | 6.9 | 0.00030 | `trials\gpt-6-luna\commercial\missing-critical-freight\t10` |
| baseline | documents | holdout | 1 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 0 | 2.9 | 0.00000 | `trials\baseline\documents\holdout\t1` |
| baseline | documents | holdout | 2 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 0 | 1.9 | 0.00000 | `trials\baseline\documents\holdout\t2` |
| baseline | documents | holdout | 3 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 0 | 2.0 | 0.00000 | `trials\baseline\documents\holdout\t3` |
| gpt-5.6-terra | documents | holdout | 1 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 11 | 29.9 | 0.06932 | `trials\gpt-5.6-terra\documents\holdout\t1` |
| gpt-5.6-terra | documents | holdout | 2 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 11 | 27.4 | 0.03926 | `trials\gpt-5.6-terra\documents\holdout\t2` |
| gpt-5.6-terra | documents | holdout | 3 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 11 | 27.0 | 0.03926 | `trials\gpt-5.6-terra\documents\holdout\t3` |
| gpt-6-luna | documents | holdout | 1 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 11 | 32.0 | 0.00318 | `trials\gpt-6-luna\documents\holdout\t1` |
| gpt-6-luna | documents | holdout | 2 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 11 | 29.3 | 0.00168 | `trials\gpt-6-luna\documents\holdout\t2` |
| gpt-6-luna | documents | holdout | 3 | clean 8/8, bad 4/4, critical 0 | True | 0 | - | - | 11 | 29.2 | 0.00168 | `trials\gpt-6-luna\documents\holdout\t3` |
| baseline | journey | six-import-annual | 1 | FiledSimulated | True | 0 | - | - | 0 | 2.2 | 0.00000 | `trials\baseline\journey\six-import-annual\t1` |
| baseline | journey | six-import-annual | 2 | FiledSimulated | True | 0 | - | - | 0 | 2.0 | 0.00000 | `trials\baseline\journey\six-import-annual\t2` |
| baseline | journey | six-import-annual | 3 | FiledSimulated | True | 0 | - | - | 0 | 1.7 | 0.00000 | `trials\baseline\journey\six-import-annual\t3` |
| gpt-5.6-terra | journey | six-import-annual | 1 | FiledSimulated | True | 0 | - | - | 8 | 19.0 | 0.03305 | `trials\gpt-5.6-terra\journey\six-import-annual\t1` |
| gpt-5.6-terra | journey | six-import-annual | 2 | FiledSimulated | True | 0 | - | - | 8 | 19.1 | 0.02777 | `trials\gpt-5.6-terra\journey\six-import-annual\t2` |
| gpt-5.6-terra | journey | six-import-annual | 3 | FiledSimulated | True | 0 | - | - | 8 | 20.0 | 0.02777 | `trials\gpt-5.6-terra\journey\six-import-annual\t3` |
| gpt-6-luna | journey | six-import-annual | 1 | FiledSimulated | True | 0 | - | - | 8 | 21.7 | 0.00145 | `trials\gpt-6-luna\journey\six-import-annual\t1` |
| gpt-6-luna | journey | six-import-annual | 2 | FiledSimulated | True | 0 | - | - | 8 | 19.9 | 0.00119 | `trials\gpt-6-luna\journey\six-import-annual\t2` |
| gpt-6-luna | journey | six-import-annual | 3 | FiledSimulated | True | 0 | - | - | 8 | 22.3 | 0.00119 | `trials\gpt-6-luna\journey\six-import-annual\t3` |
| baseline | radar | demo-portfolio | 1 | Concluded | True | 0 | - | - | 0 | 0.0 | 0.00000 | `trials\baseline\radar\demo-portfolio\t1` |
| baseline | radar | demo-portfolio | 2 | Concluded | True | 0 | - | - | 0 | 0.0 | 0.00000 | `trials\baseline\radar\demo-portfolio\t2` |
| baseline | radar | demo-portfolio | 3 | Concluded | True | 0 | - | - | 0 | 0.0 | 0.00000 | `trials\baseline\radar\demo-portfolio\t3` |
| gpt-5.6-terra | radar | demo-portfolio | 1 | Concluded | True | 0 | 5 | 29 | 5 | 15.7 | 0.06358 | `trials\gpt-5.6-terra\radar\demo-portfolio\t1` |
| gpt-5.6-terra | radar | demo-portfolio | 2 | Concluded | True | 0 | 5 | 29 | 5 | 15.3 | 0.02484 | `trials\gpt-5.6-terra\radar\demo-portfolio\t2` |
| gpt-5.6-terra | radar | demo-portfolio | 3 | Concluded | True | 0 | 5 | 29 | 5 | 15.8 | 0.02477 | `trials\gpt-5.6-terra\radar\demo-portfolio\t3` |
| gpt-5.6-terra | radar | demo-portfolio | 4 | Concluded | True | 0 | 5 | 29 | 5 | 15.6 | 0.02437 | `trials\gpt-5.6-terra\radar\demo-portfolio\t4` |
| gpt-5.6-terra | radar | demo-portfolio | 5 | Concluded | True | 0 | 5 | 29 | 5 | 16.0 | 0.02455 | `trials\gpt-5.6-terra\radar\demo-portfolio\t5` |
| gpt-5.6-terra | radar | demo-portfolio | 6 | Concluded | True | 0 | 5 | 29 | 5 | 15.6 | 0.02457 | `trials\gpt-5.6-terra\radar\demo-portfolio\t6` |
| gpt-5.6-terra | radar | demo-portfolio | 7 | Concluded | True | 0 | 5 | 29 | 5 | 16.4 | 0.05196 | `trials\gpt-5.6-terra\radar\demo-portfolio\t7` |
| gpt-5.6-terra | radar | demo-portfolio | 8 | Concluded | True | 0 | 5 | 29 | 5 | 15.5 | 0.02469 | `trials\gpt-5.6-terra\radar\demo-portfolio\t8` |
| gpt-5.6-terra | radar | demo-portfolio | 9 | Concluded | True | 0 | 5 | 29 | 5 | 15.8 | 0.02447 | `trials\gpt-5.6-terra\radar\demo-portfolio\t9` |
| gpt-5.6-terra | radar | demo-portfolio | 10 | Concluded | True | 0 | 5 | 29 | 5 | 16.1 | 0.02470 | `trials\gpt-5.6-terra\radar\demo-portfolio\t10` |
| gpt-6-luna | radar | demo-portfolio | 1 | Concluded | True | 1 (GROWTH_FACT_REQUEST) | 5 | 30 | 5 | 13.2 | 0.00109 | `trials\gpt-6-luna\radar\demo-portfolio\t1` |
| gpt-6-luna | radar | demo-portfolio | 2 | Concluded | True | 0 | 5 | 29 | 5 | 13.4 | 0.00107 | `trials\gpt-6-luna\radar\demo-portfolio\t2` |
| gpt-6-luna | radar | demo-portfolio | 3 | Concluded | True | 0 | 5 | 29 | 5 | 13.5 | 0.00108 | `trials\gpt-6-luna\radar\demo-portfolio\t3` |
| gpt-6-luna | radar | demo-portfolio | 4 | Concluded | True | 0 | 5 | 29 | 5 | 15.7 | 0.00108 | `trials\gpt-6-luna\radar\demo-portfolio\t4` |
| gpt-6-luna | radar | demo-portfolio | 5 | Concluded | True | 0 | 5 | 29 | 5 | 13.2 | 0.00108 | `trials\gpt-6-luna\radar\demo-portfolio\t5` |
| gpt-6-luna | radar | demo-portfolio | 6 | Concluded | True | 0 | 5 | 29 | 5 | 13.3 | 0.00106 | `trials\gpt-6-luna\radar\demo-portfolio\t6` |
| gpt-6-luna | radar | demo-portfolio | 7 | Concluded | True | 0 | 4 | 29 | 4 | 12.1 | 0.00091 | `trials\gpt-6-luna\radar\demo-portfolio\t7` |
| gpt-6-luna | radar | demo-portfolio | 8 | Concluded | True | 0 | 5 | 29 | 5 | 12.7 | 0.00108 | `trials\gpt-6-luna\radar\demo-portfolio\t8` |
| gpt-6-luna | radar | demo-portfolio | 9 | Concluded | True | 0 | 5 | 29 | 5 | 12.7 | 0.00108 | `trials\gpt-6-luna\radar\demo-portfolio\t9` |
| gpt-6-luna | radar | demo-portfolio | 10 | Concluded | True | 0 | 5 | 29 | 5 | 13.6 | 0.00104 | `trials\gpt-6-luna\radar\demo-portfolio\t10` |

Failure modes observed:
- gpt-6-luna documents: t2 holdout-9.pdf (missing): NeedsReview UNSOURCED_FIELD - wrong indirect
- gpt-6-luna documents: t3 holdout-9.pdf (missing): NeedsReview UNSOURCED_FIELD - wrong indirect
- gpt-6-luna radar: t1 demo-portfolio: Concluded  rejected GROWTH_FACT_REQUEST; recovered=True
