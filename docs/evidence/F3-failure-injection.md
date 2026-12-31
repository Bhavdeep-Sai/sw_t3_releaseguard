# F3 Evidence — Controlled CI Failure Injection & Diagnostic Log Retention

> **Date:** 2026-12-31  
> **Scope:** Local validation of the controlled failure-injection guard + prior real GitHub Actions failure-artifact runs from PR #39.  
> **Remote Deliberately Faulty PR Demonstration:** **Pending** (per phase rule: nothing is pushed to GitHub until the final integration phase).

---

## 1. Controlled Failure Mechanism in `.github/workflows/ci.yml`

In the `Run Nginx auth and monitoring status smoke tests` step, a test-only guard checks `CI_SIMULATE_FAILURE`:

```bash
if [[ "${CI_SIMULATE_FAILURE:-false}" == "true" ]]; then
  echo "ERROR: Simulated controlled CI failure injected (CI_SIMULATE_FAILURE=true)." >&2
  exit 1
fi
```

- **Inactive by default** during all normal pushes, PRs, and manual dispatches.
- Does **not** alter production code, application health endpoints, or monitoring logic.

---

## 2. Local Validation Output (2026-12-31)

| Path | Command | Result |
|---|---|---|
| Normal path (`CI_SIMULATE_FAILURE` unset) | Guard script via Git Bash | `PASS: normal path active` (`exit 0`) |
| Failure-injection path (`CI_SIMULATE_FAILURE=true`) | Guard script via Git Bash | `ERROR: Simulated controlled CI failure injected (CI_SIMULATE_FAILURE=true).` (`exit 1`) |

---

## 3. Prior Real GitHub Actions Failure & Artifact Retention Evidence (PR #39)

Two genuine earlier CI failures on PR #39 already verified that `if: failure()` log collection, artifact upload, and `if: always()` cleanup execute properly on GitHub runners:

1. **Run `52923050410`** — Failed at `Lint Dockerfiles with Hadolint` (multi-line `dockerfile:` syntax).
   - `Collect diagnostic logs on failure`: **Succeeded**
   - `Upload diagnostic logs artifact on failure` (`ci-failure-logs-52923050410`, 7-day retention): **Succeeded**
   - `Clean up disposable CI containers and configuration` (`if: always()`): **Succeeded**
2. **Run `52923353085`** — Failed at `Start full five-service Compose stack` after all 5 services reached `healthy` in 23s (`grep '->'` option parsing error).
   - `Collect diagnostic logs on failure`: **Succeeded**
   - `Upload diagnostic logs artifact on failure` (`ci-failure-logs-52923353085`, 7-day retention): **Succeeded**
   - `Clean up disposable CI containers and configuration` (`if: always()`): **Succeeded**
3. **Run `52923830891`** — Subsequent passing run after fix: **Success in 2m26s**.

---

## 4. Procedure for Final Remote Deliberately Faulty PR Demonstration (Pending)

1. Push the final completion branch and open a temporary throwaway PR branching from `main`.
2. Trigger a controlled failure (e.g., set `CI_SIMULATE_FAILURE: "true"` in the test PR or introduce a temporary smoke-test assertion failure).
3. Confirm **`Verify Application`** fails on GitHub Actions.
4. Confirm **`ci-failure-logs-<run_id>`** and **`trivy-security-reports-<run_id>`** artifacts are uploaded and downloadable.
5. Confirm `Clean up disposable CI containers and configuration` ran and passed.
6. Record the real failing PR URL and run URL here, then close the throwaway PR without merging.
