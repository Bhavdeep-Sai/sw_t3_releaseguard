# ReleaseGuard — Container Security Scanning & Vulnerability Policy

> **Scanner:** Aqua Security Trivy (`aquasec/trivy:0.58.1`, pinned official container image)  
> **Workflow Integration:** `.github/workflows/ci.yml` (job `Verify Application`)  
> **Report Directory (gitignored, uploaded as CI artifact for 14 days):** `artifacts/security/`  
> **Last Scanned:** 2026-12-31 (local Docker Desktop execution)

---

## 1. Images Scanned

Trivy scans the exact three project-owned runtime images built by `docker compose build`:

- `releaseguard-api:phase1` (`artifacts/security/api.json`, `api.sarif`)
- `releaseguard-frontend:phase1` (`artifacts/security/frontend.json`, `frontend.sarif`)
- `releaseguard-demo:good-v1` (`artifacts/security/demo-service.json`, `demo-service.sarif`)

Unrelated base images (`postgres:16.8-alpine`, `nginx:1.27-alpine`) are not rebuilt by CI and are tracked separately via version pinning.

---

## 2. Vulnerability Policy

- **CRITICAL:** Fails the CI security gate (`--exit-code 1`) unless a documented, justified exception exists.
- **HIGH:** Must be reviewed and either remediated or explicitly recorded below with mitigation and review date.
- **MEDIUM / LOW:** Reported in JSON and SARIF artifacts and reviewed periodically.
- **No global suppressions:** Vulnerabilities are never silently ignored or masked with blanket ignores.

---

## 3. Real Scan Results — Before & After Remediation (2026-12-31)

### Baseline Scan (Before Dockerfile Hardening)

| Image | Image ID (digest) | Total | CRIT | HIGH | MED | LOW | Fixable | Unfixed |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `releaseguard-api:phase1` | `sha256:71e4f01c45e28e3b32be56f9fa389040f1a5c8643112af81ecc0757f72d6d838` | 87 | **1** | 41 | 34 | 11 | 86 | 1 |
| `releaseguard-frontend:phase1` | `sha256:5f53b5d5f24205bce5254293bd3162ca73f3a1041194f05d05800df1f6b6d64e` | 238 | **3** | 77 | 109 | 49 | 238 | 0 |
| `releaseguard-demo:good-v1` | `sha256:364f1c5476546aba8f219c953a9e00485a53efefb105ba18f97b5755e229f277` | 79 | **1** | 39 | 30 | 9 | 78 | 1 |

### Remediation Applied
1. Added `apk upgrade --no-cache` to runtime stages of `app/Dockerfile`, `app/demo-service/Dockerfile`, and `app/frontend/Dockerfile` to patch OS packages (including `brotli-libs`, `libcrypto3`, `busybox`, and `curl`).
2. Removed unused bundled `npm`/`npx` from Node.js runtime stages in `app/Dockerfile` and `app/demo-service/Dockerfile` (runtime invokes `node dist/index.js`), eliminating `CRITICAL CVE-2026-137199` (`cross-spawn`) and ~70 bundled-CLI findings.

### Re-Scan After Hardening

| Image | Image ID (digest) | Total | CRIT | HIGH | MED | LOW | Fixable | Unfixed |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `releaseguard-api:phase1` | `sha256:15aefb50e05bae19f84540f87d3a79f1a609feb9e3ae7b844c7377276144ab28` | **8** | **0** | **2** | **4** | **2** | 8 | 0 |
| `releaseguard-frontend:phase1` | `sha256:001b015fdb947fcfe08e07dc10ba618c3f9e47915dc56abc36b1fae15aedb4e7` | **0** | **0** | **0** | **0** | **0** | 0 | 0 |
| `releaseguard-demo:good-v1` | `sha256:101fdec747aca9d2503808a8d5f752454def07caa0434ff662ff4bd8654cac22` | **0** | **0** | **0** | **0** | **0** | 0 | 0 |

Result: **404 → 8 total vulnerabilities (98% reduction); CRITICAL vulnerabilities 5 → 0.**

---

## 4. Documented Temporary Exceptions (Remaining HIGH Findings)

| Vulnerability ID | Package & Image | Severity | Fix Exists? | Reason Temporarily Accepted | Mitigation | Review / Expiry Date |
|---|---|---|---|---|---|---|
| `CVE-2026-111181` | `body-parser` `1.20.3` in `releaseguard-api:phase1` (transitive dep of `express@4.21.2`) | HIGH | Yes (`1.20.9` / `2.4.0`) | Upgrading `express` lockfile deferred during final submission freeze to avoid unreviewed runtime regressions. | API enforces `express.json({ limit: "100kb" })`, loopback-only Nginx entry point, and strict route validation. | 2027-01-15 |
| `CVE-2026-4867` | `path-to-regexp` `0.1.12` in `releaseguard-api:phase1` (transitive dep of `express@4.21.2`) | HIGH | Yes (`0.1.13`) | Same — transitive Express 4 dependency; fixed via minor patch update post-submission. | Fixed static route patterns only (no user-supplied route regexes), loopback-only Nginx. | 2027-01-15 |

*(No CRITICAL exceptions are active — all three images report **0 CRITICAL** vulnerabilities.)*

---

## 5. Running Trivy Locally

```powershell
$outDir = Join-Path (Get-Location).Path "artifacts\security"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
docker run --rm `
  -v /var/run/docker.sock:/var/run/docker.sock `
  -v "${outDir}:/reports" `
  aquasec/trivy:0.58.1 image `
  --severity CRITICAL,HIGH,MEDIUM,LOW `
  --format json `
  --output /reports/api.json `
  releaseguard-api:phase1
```
