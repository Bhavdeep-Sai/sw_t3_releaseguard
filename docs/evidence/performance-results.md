# ReleaseGuard — Dashboard Performance Results (Phase 4)

> **Status:** **Passed** (`p95 = 107.63 ms` ≤ `2,000 ms` target; confirmed again at `65.8 ms` inside Playwright suite)  
> **Date:** 2026-12-31 (`2026-12-31T11:36:58.068Z`)  
> **Target:** 20 warm browser dashboard reloads with nearest-rank `p95 ≤ 2,000 ms`

---

## Test Environment

| Property | Value |
|---|---|
| Application URL | `http://127.0.0.1:8080` (through Nginx reverse proxy) |
| Stack | 5-service Docker Compose (`nginx`, `frontend`, `api`, `postgres`, `demo-service`) |
| Browser | Playwright Chromium `161.0.8219.4` (headless) |
| Viewport | `1280 × 800` |
| Auth state | Authenticated dedicated disposable test account |
| Measurement | Browser `page.reload()` → `Service health` heading visible → service table (or empty state) visible |

---

## Summary Statistics (20 Warm Runs — Detailed Capture)

| Metric | Value | Target | Result |
|---|---:|---:|---|
| Runs | 20 | 20 | Pass |
| Minimum | `80.70 ms` | — | — |
| Median (p50) | `85.33 ms` | — | — |
| Mean | `89.90 ms` | — | — |
| **p95 (nearest-rank)** | **`107.63 ms`** | **≤ 2,000 ms** | **PASS** |
| Maximum | `126.31 ms` | — | — |

In the subsequent full 9-scenario Playwright E2E run (`app/frontend/e2e/monitoring.spec.ts`), the same 20-run warm render check measured:

- **p95:** **`65.8 ms`** (≤ `2,000 ms` — **PASS**, 1.3s total test duration)

---

## Individual Run Measurements (Detailed Capture)

| Run # | Duration (ms) | Run # | Duration (ms) |
|---:|---:|---:|---:|
| 1 | `107.63` | 11 | `81.55` |
| 2 | `103.57` | 12 | `90.65` |
| 3 | `93.94` | 13 | `84.29` |
| 4 | `90.53` | 14 | `80.70` |
| 5 | `90.61` | 15 | `83.61` |
| 6 | `83.57` | 16 | `86.86` |
| 7 | `82.84` | 17 | `85.50` |
| 8 | `82.19` | 18 | `84.60` |
| 9 | `84.86` | 19 | `126.31` |
| 10 | `85.15` | 20 | `89.03` |

Sorted ascending (nearest-rank index `ceil(20 × 0.95) - 1 = 18`):
`80.70, 81.55, 82.19, 82.84, 83.57, 83.61, 84.29, 84.60, 84.86, 85.15, 85.50, 86.86, 89.03, 90.53, 90.61, 90.65, 93.94, 103.57, **107.63**, 126.31`

---

## Notes

- All measurements were collected against the real Docker Compose stack behind Nginx using authenticated live `GET /api/status` responses backed by PostgreSQL.
- No mock responses or synthetic delays were used.
- Methodology matches test #9 in `app/frontend/e2e/monitoring.spec.ts`.
