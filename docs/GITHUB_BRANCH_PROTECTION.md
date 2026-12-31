# GitHub Branch Protection Status (`protect-main`)

> **Inspected via GitHub API on:** 2026-12-31  
> **Repository:** `Bhavdeep-Sai/sw_t3_releaseguard`  
> **Note:** No repository settings were modified during this audit.

---

## Current Ruleset Configuration

- **Ruleset Name:** `protect-main` (ID: `30303903`)
- **Enforcement:** `active`
- **Target Branch:** `~DEFAULT_BRANCH` (`main`)
- **Bypass Actors:** None (`current_user_can_bypass: "never"`)

| Rule | Status | Details |
|---|---|---|
| Prevent branch deletion | **Active** | `deletion` rule enabled |
| Prevent force pushes | **Active** | `non_fast_forward` rule enabled |
| Require pull request before merging | **Active** | 1 approving review required |
| Dismiss stale reviews on push | **Active** | `dismiss_stale_reviews_on_push: true` |
| Require approval of most recent push | **Active** | `require_last_push_approval: true` |
| Require conversation resolution | **Active** | `required_review_thread_resolution: true` |
| Allowed merge methods | **Active** | `merge` only |
| **Require status checks before merging** | **Missing (Pending Admin Action)** | **`Verify Application` is NOT yet configured under `required_status_checks`** |

---

## Required Status Check to Add

- **Workflow name:** `ReleaseGuard CI` (`.github/workflows/ci.yml`)
- **Exact required check name:** **`Verify Application`**

---

## Exact Manual Steps for Repository Administrator

1. Open **https://github.com/Bhavdeep-Sai/sw_t3_releaseguard/settings/rules**.
2. Click the active ruleset **`protect-main`**.
3. Under **Rules**, enable **Require status checks to pass**.
4. Click **Add checks** and search for **`Verify Application`**.
5. Select **`Verify Application`** (source: GitHub Actions).
6. Optionally enable **Require branches to be up to date before merging**.
7. Click **Save changes**.
8. Confirm via CLI:
   ```bash
   gh api repos/Bhavdeep-Sai/sw_t3_releaseguard/rulesets/30303903 --jq ".rules"
   ```
   Verify a `required_status_checks` entry lists `"context": "Verify Application"`.
