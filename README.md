# ReleaseGuard

**Deploy. Monitor. Recover.**

A lightweight, self-hosted application reliability and incident management platform for student development teams.

---

## Problem Statement

Small software development teams and university project teams often lack a centralised way to verify deployments, monitor application availability, and recover from unexpected failures. Developers repeatedly check deployed URLs manually, inspect terminal logs, or depend on the original developer when an application stops working. When the previous working release is not clearly recorded, recovery becomes slower and less reliable.

## Proposed Solution

ReleaseGuard monitors approved HTTP application endpoints, stores health check results in PostgreSQL, displays health status and active incidents on a read-only dashboard, and guides operators through documented manual recovery procedures to restore compatible known-good releases safely. ReleaseGuard itself is deployed, verified, backed up, and recovered using repeatable DevOps practices.

See [docs/PROBLEM_STATEMENT.md](docs/PROBLEM_STATEMENT.md) for the full problem statement aligned with PRD v1.3.

---

## Main Product Features (PRD v1.3)

| ID | Feature | Priority | Status |
|---|---|---|---|
| **F1** | One-command Docker Compose deployment, Nginx routing, service readiness and diagnostic logs | Must | **Merged & locally verified (PR #2, PR #26)** — second-person ≤ 5 min fresh-clone rehearsal pending |
| **F2** | Application health monitoring, status dashboard and incident recording | Must | **Merged & live API verified (PR #27, #29, #34, #35)** — controlled faulty-release incident timing (≤ 35s) still pending |
| **F3** | GitHub Actions CI, automated tests, image builds and full-stack smoke checks | Must | **Full-stack CI merged (PR #39)** — Hadolint, builds, 5-service startup, smoke tests, log retention & cleanup passing; deliberately faulty PR test pending |
| **F4** | PostgreSQL persistence, logical backup and isolated restoration | Must | **Implemented & locally verified (PR #40)** — `scripts/backup.sh`, `scripts/restore.sh`, SHA-256 checksum & isolated restore comparison |
| **F5** | Versioned releases, documented manual rollback and verified recovery | Must | **Implemented (`feat/releaseguard-final-completion`)** — `docs/releases.json`, `scripts/rollback.sh`, and 12 mocked tests; independent teammate rehearsal pending |

*Note: Authentication was added as a mentor-directed integration (issues #4, #5, #6; PRs #23–#25) without altering previously submitted PRD v1.3 (`docs/PRD.md`). Formal PRD scope approval update remains pending documentation. It uses PostgreSQL-backed sessions (`HttpOnly`, `SameSite=Lax` cookie scoped to `/api`), automatic `prisma migrate deploy` on API startup, and Nginx `Cache-Control: no-store` headers for `/api/auth/`.*

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React, TypeScript, Vite, Tailwind CSS |
| **Backend** | Node.js, Express, TypeScript |
| **Database** | PostgreSQL, Prisma ORM |
| **Infrastructure** | Docker, Docker Compose v2, Nginx |
| **CI/CD & Security** | GitHub Actions (basic CI implemented; full-stack pending), Hadolint, Trivy |
| **Testing** | Vitest, Supertest, Playwright, HTTP smoke tests (`curl`) |

---

## Architecture

![ReleaseGuard System Architecture (PRD v1.3)](docs/images/architecture.png)

Five Docker Compose services on a dedicated internal network (`releaseguard-net`):

| Service | Internal Port | Host Port | Image | Purpose |
|---|---|---|---|---|
| `nginx` | `80` | `127.0.0.1:8080:80` | `nginx:1.27-alpine` | Single entry point & reverse proxy (`/` → `frontend:80`, `/api/` → `api:3000`, prefix preserved) |
| `frontend` | `80` | None | `releaseguard-frontend:phase1` | React + TypeScript + Vite + Tailwind auth pages & live monitoring dashboard |
| `api` | `3000` | None | `releaseguard-api:phase1` | Express + TypeScript + Prisma API (`/api/health`, `/api/ready`, `/api/auth/*`, `/api/status`, `/api/services`, `/api/incidents`) + 10s monitor loop |
| `postgres` | `5432` | None | `postgres:16.8-alpine` | PostgreSQL with named volume `pgdata` & secret file auth |
| `demo-service` | `8080` | None | `releaseguard-demo:good-v1` | Controlled demo app (`/live`, `/health`, `/version`, initial `1.0.0`) |

Only `nginx` publishes a loopback host port. Nginx uses Docker's embedded DNS (`127.0.0.11 valid=10s`) with variable-based `proxy_pass` so replaced containers are re-resolved automatically.

---

## Repository Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   └── task.md                 # Project task issue template
│   ├── workflows/
│   │   └── ci.yml                  # Basic ReleaseGuard CI workflow (F3 foundation)
│   └── pull_request_template.md    # Mandatory 4-section PR template
├── app/
│   ├── .dockerignore
│   ├── Dockerfile                  # Backend API multi-stage Dockerfile (context: app/)
│   ├── api/                        # Express + TypeScript + Prisma API
│   ├── demo-service/               # Controlled demo app (/live, /health, /version)
│   └── frontend/                   # React + TypeScript + Vite + Tailwind frontend
├── docs/
│   ├── images/architecture.png     # System architecture diagram
│   ├── feedback/                   # Consented user feedback & exposure artifacts
│   ├── API_CONTRACT.md             # Implemented vs planned API endpoints
│   ├── DEPLOYMENT.md               # Local deployment guide
│   ├── EVIDENCE_CHECKLIST.md       # Actual verification evidence tracker
│   ├── IMPLEMENTATION_PLAN.md      # Technical implementation plan & team roles
│   ├── PRD.md                      # Authoritative PRD v1.3
│   ├── PROBLEM_STATEMENT.md        # Problem statement aligned with PRD v1.3
│   ├── TROUBLESHOOTING.md          # Diagnostics & controlled DB outage guide
│   ├── decisions.md                # Architecture, workflow & technical decisions
│   ├── runbook.md                  # Operations & recovery runbook
│   └── user-testing.md             # Pilot testing & feedback template
├── nginx/
│   └── nginx.conf                  # Reverse proxy configuration
├── scripts/
│   ├── healthcheck.sh              # Implemented F1 HTTP health & readiness check
│   ├── backup.sh                   # Scaffold — pending Phase 4
│   ├── restore.sh                  # Scaffold — pending Phase 4
│   └── rollback.sh                 # Scaffold — pending Phase 5
├── secrets/
│   └── README.md                   # Local secret setup guide (secrets gitignored)
├── tests/                          # Reserved for unit, integration & E2E tests
├── .env.example                    # Safe environment variable template
├── .gitattributes                  # LF line endings for shell scripts
├── .gitignore
├── .hadolint.yaml                  # Dockerfile lint rules
├── CONTRIBUTING.md                 # Mandatory 14-step Git & PR workflow
├── docker-compose.yml              # Single root Compose file (5 services)
└── README.md
```

---

## Prerequisites & Local Setup

- **Docker Desktop** (with Docker Compose v2) running
- **Git**

Node.js, Prisma, and PostgreSQL do **not** need to be installed on the host to run the containerised stack.

### Environment & Secret Configuration

**Windows PowerShell:**
```powershell
Copy-Item .env.example .env
Set-Content -Path secrets\postgres_password.txt -Value "local_dev_change_me" -NoNewline
```

**Git Bash / WSL / Linux / macOS:**
```bash
cp .env.example .env
printf '%s' 'local_dev_change_me' > secrets/postgres_password.txt
```

Never commit `.env`, `secrets/postgres_password.txt`, passwords, tokens, or real credentials. See [secrets/README.md](secrets/README.md).

---

## Starting the Stack

```powershell
docker compose up -d --build --wait
```

Verify services and port bindings:

```powershell
docker compose config --services
docker compose ps
```

- **Dashboard:** http://localhost:8080/ *(protected — redirects unauthenticated users to `/login`)*
- **Sign in:** http://localhost:8080/login
- **Register:** http://localhost:8080/register
- **API Liveness:** http://localhost:8080/api/health
- **API Readiness:** http://localhost:8080/api/ready

Safe shutdown (preserves `pgdata` volume):

```powershell
docker compose down
```

> Never run `docker compose down -v`, `prisma migrate reset`, or `prisma db push --force-reset` during troubleshooting.

### Database migrations

After starting the stack and confirming that the API and PostgreSQL are healthy, apply committed migrations with:

```powershell
docker compose exec api npm run db:migrate:deploy
```

The command reads PostgreSQL settings and the mounted password secret inside the API container. It uses `prisma migrate deploy` and does not reset or delete the `pgdata` volume.

---

## Health Verification

**Git Bash / WSL:**
```bash
bash scripts/healthcheck.sh
bash scripts/auth-smoke-test.sh
```

**Windows PowerShell:**
```powershell
Invoke-WebRequest -Uri http://127.0.0.1:8080/ -UseBasicParsing -TimeoutSec 5 | Select-Object StatusCode
Invoke-RestMethod -Uri http://127.0.0.1:8080/api/health -TimeoutSec 5
Invoke-RestMethod -Uri http://127.0.0.1:8080/api/ready -TimeoutSec 5
```

See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) for log inspection and controlled outage checks.

---

## Continuous Integration (GitHub Actions)

The **ReleaseGuard CI** workflow (`.github/workflows/ci.yml`) runs automatically on:
- Pull requests targeting `main`
- Pushes to `main`
- Manual trigger (`workflow_dispatch`)

### Required Job: `Verify Application`
1. Runs Hadolint Dockerfile linting (`.hadolint.yaml`).
2. Backend (`app/api/`): applies migrations to a disposable PostgreSQL service, runs ESLint, Prisma generate + TypeScript build, Vitest + Supertest tests.
3. Frontend (`app/frontend/`): ESLint, Vitest component tests, TypeScript check + Vite production build.
4. Demo service (`app/demo-service/`): TypeScript build.
5. Docker Compose (`docker-compose.yml`): validates syntax, builds all 3 project images, scans them with **Trivy** (`aquasec/trivy:0.58.1`, JSON + SARIF artifacts, CRITICAL gate), starts the full 5-service stack with bounded readiness checks, verifies only `nginx` publishes `127.0.0.1:8080`, runs `scripts/healthcheck.sh` & `scripts/auth-smoke-test.sh` (incl. `/api/status`), uploads diagnostic logs on failure, and cleans up disposable resources on `if: always()`.

See [docs/SECURITY_SCANNING.md](docs/SECURITY_SCANNING.md) for the vulnerability policy and scan results, and [docs/GITHUB_BRANCH_PROTECTION.md](docs/GITHUB_BRANCH_PROTECTION.md) for branch-protection status.

git pull origin main### Viewing Results & Troubleshooting Failed Checks
1. Open the **Actions** tab on GitHub (or click **Details** on the `Verify Application` check in a pull request).
2. Expand the failing step to inspect its exact error output.
3. Reproduce locally inside the matching directory (`app/api`, `app/frontend`, or `app/demo-service`) using `npm run lint`, `npm run build`, or `npm test`, or run `docker compose config --quiet` from the repo root.
4. Push the fix to the same PR branch so CI re-runs automatically.

---

## Team DevGuards

| Member | GitHub | Role | Responsibilities |
|---|---|---|---|
| **Bhavdeep Sai** | `@Bhavdeep-Sai` | Team Lead — System Architecture & DevOps Engineer | System architecture, Docker, Docker Compose and Nginx, GitHub Actions CI, security scanning, release versioning and rollback, full-stack integration, repository management, final deployment and technical verification |
| **Eswar** | `@eswars86` | Backend & Reliability Engineer | Express and TypeScript backend, PostgreSQL and Prisma, database migrations, authentication endpoints (if mentor-approved), application monitoring engine, incident detection and recovery, backend API integration and testing, database backup and restoration |
| **Yashmieen** | `@Yashmieen` | Frontend & Product Engineer | React, TypeScript and Tailwind frontend, authentication pages (if mentor-approved), monitoring dashboard, incident and recovery interface, frontend and backend integration, responsive design, browser and usability testing, real-world user testing and feedback |
| **Anubhav** | — | Faculty Mentor | PRD review, scope guidance, milestone evaluation |

---

## Contribution Workflow

All contributors must follow [CONTRIBUTING.md](CONTRIBUTING.md):

1. Work from a dedicated GitHub issue assigned to the responsible member.
2. Branch from up-to-date `main` using one of the five allowed prefixes: `feat`, `chore`, `test`, `fix`, `docs`.
3. Never push directly to `main`, never force-push `main`, and never self-merge pull requests.
4. Open a pull request using the exact four-section template and link the issue with `Closes #<number>`.

---

## Documentation Links

- [PRD v1.3](docs/PRD.md)
- [Problem Statement](docs/PROBLEM_STATEMENT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [API Contract](docs/API_CONTRACT.md)
- [Architecture Diagram](docs/images/architecture.png)
- [Operations & Recovery Runbook](docs/runbook.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Troubleshooting Guide](docs/TROUBLESHOOTING.md)
- [Technical Decisions](docs/decisions.md)
- [Evidence Checklist](docs/EVIDENCE_CHECKLIST.md)
- [Frontend Testing](docs/FRONTEND_TESTING.md)
- [User Testing Template](docs/user-testing.md)
- [Contributing Guide](CONTRIBUTING.md)
