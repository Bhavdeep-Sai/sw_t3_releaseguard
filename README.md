# ReleaseGuard

**Deploy. Monitor. Recover.**

A lightweight, self-hosted application reliability and incident management platform for student development teams.

> **Project Status:** Repository structure and foundational documentation complete. **Application implementation, Docker startup instructions, and verification results are pending.**

---

## Problem Statement

Small software development teams and university project teams often lack a centralised way to verify deployments, monitor application availability, and recover from unexpected failures. Developers repeatedly check URLs manually, inspect terminal logs, or depend on the original developer when an application stops working. When the previous working release is not clearly recorded, recovery becomes slower and less reliable.

See [docs/PROBLEM_STATEMENT.md](docs/PROBLEM_STATEMENT.md) for the full problem statement extracted from PRD v1.3.

---

## Proposed Solution

ReleaseGuard monitors approved HTTP application endpoints, stores health check history in PostgreSQL, displays current health status and active incidents on a read-only dashboard, and guides operators through documented manual recovery procedures to restore compatible known-good releases safely.

ReleaseGuard itself is designed to be deployed, tested, secured, backed up, and recovered using repeatable DevOps practices.

---

## Team DevGuards

| Member | Role | Primary Responsibilities |
|---|---|---|
| **Emparala Bhavdeep Sai** | Team Lead & DevOps Engineer | Architecture, Docker, Compose, Nginx, CI workflows, image security, release versioning, rollback runbook, final integration (**F1, F3, F5 lead**) |
| **Eswar** | Backend & Reliability Engineer | Express API, endpoint allowlist, scheduled monitoring, incident logic, PostgreSQL persistence, backup & restoration, backend tests (**F2 backend, F4 lead**) |
| **Yashmieen** | Frontend & Product Engineer | Dashboard design, React implementation, API integration, status/error handling, browser testing, user exposure & feedback (**F2 frontend lead**) |
| **Anubhav** | Faculty Mentor | PRD review, milestone guidance, and final acceptance evaluation |

---

## Planned Technology Stack

| Layer | Planned Technology |
|---|---|
| **Frontend** | React, TypeScript, Vite, Tailwind CSS |
| **Backend** | Node.js, Express, TypeScript |
| **Database** | PostgreSQL, Prisma ORM |
| **Infrastructure** | Docker, Docker Compose v2, Nginx |
| **CI/CD & Security** | GitHub Actions, Hadolint, Trivy |
| **Testing** | Vitest, Supertest, Playwright, HTTP smoke tests (`curl`) |

---

## Repository Structure

```text
.
├── .github/
│   ├── workflows/
│   │   └── ci.yml                  # Scaffold — CI pipeline (pending Phase 3)
│   └── pull_request_template.md    # PR review template
├── app/
│   ├── Dockerfile                  # Scaffold — backend API Dockerfile (context: app/)
│   ├── .dockerignore
│   ├── frontend/
│   │   └── Dockerfile              # Scaffold — React/Vite build Dockerfile
│   ├── api/
│   │   ├── src/                    # Planned Express API & monitoring worker
│   │   └── prisma/
│   │       └── migrations/         # Planned Prisma SQL migrations
│   └── demo-service/
│       └── Dockerfile              # Scaffold — controlled demo-service Dockerfile
├── docs/
│   ├── feedback/                   # Reserved for genuine user feedback & testimonials
│   ├── images/
│   │   └── architecture.png        # Planned architecture diagram (PRD v1.3)
│   ├── decisions.md                # Planned architecture & technical decision log
│   ├── PRD.md                      # ReleaseGuard PRD v1.3 (authoritative copy)
│   ├── PROBLEM_STATEMENT.md        # Problem statement from PRD v1.3
│   ├── IMPLEMENTATION_PLAN.md      # Technical implementation plan
│   ├── runbook.md                  # Operations & recovery runbook template
│   └── user-testing.md             # Pilot testing & feedback template
├── nginx/
│   └── nginx.conf                  # Scaffold — reverse proxy config (pending Phase 1)
├── scripts/
│   ├── healthcheck.sh              # Scaffold — HTTP smoke/readiness check
│   ├── rollback.sh                 # Scaffold — manual rollback helper
│   ├── backup.sh                   # Scaffold — PostgreSQL logical backup
│   └── restore.sh                  # Scaffold — isolated DB restore & verification
├── tests/
│   ├── unit/                       # Planned Vitest unit tests
│   ├── integration/                # Planned Supertest API integration tests
│   └── e2e/                        # Planned Playwright browser tests
├── .env.example                    # Environment variable template (no real secrets)
├── .gitignore
├── .hadolint.yaml                  # Dockerfile lint rules
├── docker-compose.yml              # Scaffold — single root Compose file (pending Phase 1)
└── README.md
```

---

## Planned Architecture

![ReleaseGuard System Architecture (PRD v1.3)](docs/images/architecture.png)

Five Docker Compose services on a dedicated internal network (`releaseguard-net`):

1. **`nginx`** — container `:80`, host `127.0.0.1:8080:80` (**only published host port**). Routes `/` → `frontend:80` and `/api/` → `api:3000` (prefix preserved).
2. **`frontend`** — internal `:80`, serves React + Vite static build.
3. **`api`** — internal `:3000`, Express API + scheduled monitoring loop (10s interval, 2s timeout, max 3 allowlisted endpoints).
4. **`postgres`** — internal `:5432`, persistent storage via named volume `pgdata`.
5. **`demo-service`** — internal `:8080`, controlled demo app with healthy and faulty releases (`/health`, `/version`).

---

## Development Roadmap (21 Dec 2026 – 3 Jan 2027)

| Phase | Target Date | Feature / Milestone | Status |
|---|---|---|---|
| Setup | 21 Dec 2026 | Repository structure, PRD, problem statement, plan, decisions | Structure complete |
| Phase 1 | 22–24 Dec 2026 | **F1:** Docker Compose, Nginx routing, readiness, logs | Pending |
| Phase 2 | 22–25 Dec 2026 | **F2:** Monitoring engine, incidents, read-only dashboard | Pending |
| Phase 3 | 26–27 Dec 2026 | **F3:** GitHub Actions CI, automated tests, smoke checks | Pending |
| Phase 4 | 28 Dec 2026 | **F4:** PostgreSQL persistence, backup & isolated restore | Pending |
| Phase 5 | 29–30 Dec 2026 | Pilot 1 + **F5:** Versioned releases & manual rollback rehearsal | Pending |
| Phase 6 | 31 Dec – 3 Jan 2027 | Security scan (Trivy), NFR checks, Pilot 2, final evidence | Pending |

---

## Setup, Startup & Verification

*Pending implementation.* Startup commands, configuration instructions, and verified test results will be added once Phase 1–6 are implemented and actually verified. See [docs/runbook.md](docs/runbook.md) for the planned operations template.
