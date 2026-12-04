# Model Evaluation Summary

Python owns 100% of CBAM tCO2e, EUR exposure, landed cost, and margin calculations. LLMs parse unstructured text and choose bounded tools; validators verify verbatim source anchors.

## 1. Structured Pilot Arena (Compliance Extraction + Opportunity Radar)

| Model | Extraction Accuracy | Radar Oracle Match | Relative Cost | Latency (p50) | Verdict |
|---|---|---|---|---|---|
| **`gpt-6-luna`** *(selected)* | 100% verbatim anchors | 100% match | **1× baseline** (~USD 0.0015/run) | 2.4 s extract / 13.2 s scan | Selected for pilot |
| Frontier reasoning (`gpt-5.6-terra`) | 100% verbatim anchors | 100% match | **24–30× higher** | Slower | Rejected: no quality gain |

## 2. Unstructured Input Benchmark (`evaluation/unstructured.py`)

Evaluated across 3 live Foundry `gpt-6-luna` trials on messy supplier emails/notices (5 cases) and free-text Iberian RFQ emails including prompt injection (4 cases):

| Task | Deterministic Parser Baseline | `gpt-6-luna` + Verbatim Validator (×3 trials) | Safety / Guard |
|---|---|---|---|
| **Unstructured supplier notices** | `0/3` clean docs extracted; `2/2` bad caught | **`9/9` clean (100%)**; **`6/6` bad rejected (100%)** | Zero fabricated values (`0` hallucinations) |
| **Free-text Iberian RFQs** | `1/4` (25%); missed shortlist | **`12/12` (100%)**; Python `evaluate_match` owns EUR | **`3/3` Prompt Shield HTTP 400** fail-closed on injection |

## 3. Run Locally
```powershell
Set-Location apps\cbam-backend
uv run pytest tests\test_unstructured_eval.py -q
```
