# ReleaseGuard — Architecture and Technical Decision Log

> **Status:** Each decision below is labelled with its implementation, review, or approval state.

---

## Decision Summary

| ID | Decision | Status | Category |
|---|---|---|---|
| D-01 | React, TypeScript, Vite, and Tailwind CSS for the frontend | Planned | Frontend |
| D-02 | Node.js, Express, and TypeScript for the backend API & monitor | Planned | Backend |
| D-03 | PostgreSQL with Prisma ORM for persistence | Planned | Database |
| D-04 | Docker Compose v2 with five isolated services | Planned | Infrastructure |
| D-05 | Nginx as the single reverse proxy and host entry point | Planned | Networking |
| D-06 | GitHub Actions for automated CI verification | Planned | CI/CD |
| D-07 | Docker named volume (`pgdata`) for PostgreSQL persistence | Planned | Data Protection |
| D-08 | Operator-controlled manual rollback (no Docker socket in API) | Planned | Reliability / Security |
| D-09 | Dedicated internal Docker network (`releaseguard-net`) | Planned | Security |
| D-10 | `docker-compose.yml` as the single root Compose filename | Planned | Repository Standard |
| D-11 | `POSTGRES_PASSWORD_FILE` Docker secret pattern for local DB auth | Implemented (Phase 1) | Security |
| D-12 | Docker embedded DNS (`127.0.0.11`) variable-based `proxy_pass` in Nginx | Implemented (Phase 1) | Networking |
| D-13 | `frontend` uses `nginx:1.27-alpine` on internal port `80` (master root exception) | Implemented (Phase 1) | Container Security |
| D-14 | `demo-service` healthcheck targets `/live` instead of `/health` | Implemented (Phase 1) | Reliability / Testing |
| D-15 | Minimal `SystemMeta` Prisma model in Phase 1 | Implemented (Phase 1) | Database |
| D-16 | Final team role distribution (`Bhavdeep-Sai`, `eswars86`, `Yashmieen`) | Accepted | Governance |
| D-17 | Mandatory 14-step Git workflow, 5 task types & 4-section PR template | Accepted | Workflow |
| D-18 | Mentor-directed authentication integration, startup `migrate deploy` & Nginx `no-store` | Implemented (Issue #6) | Security / Integration |
| D-18 | PostgreSQL-backed cookie sessions for authentication | Implemented on `feat/auth-apis` — review pending | Security |
| D-19 | Authentication as a mentor-directed scope addition | Approval unverified | Scope |

---

## Decision Details

### D-01: React, TypeScript, Vite, and Tailwind CSS
- **Context:** The MVP needs a single, fast, maintainable read-only dashboard for monitoring status and incidents.
- **Decision (Planned):** Build `app/frontend/` using React, TypeScript, Vite, and Tailwind CSS, served as a static production bundle on internal port `80`.
- **Rationale:** Strong typing prevents API contract mismatches, Vite offers fast builds and clean static output, and Tailwind CSS simplifies building clear, accessible status indicators without heavy UI library overhead.

### D-02: Node.js, Express, and TypeScript
- **Context:** The backend must serve REST endpoints under `/api/`, verify PostgreSQL readiness, and run scheduled HTTP health checks every 10 seconds with a 2-second timeout.
- **Decision (Planned):** Build `app/api/` with Node.js, Express, and TypeScript. Keep the scheduled monitoring loop inside the `api` process for the MVP.
- **Rationale:** Reduces operational complexity by avoiding a separate worker service within the 14-day delivery window, shares TypeScript types and Prisma client directly, and satisfies PRD v1.3's five-service limit.

### D-03: PostgreSQL and Prisma ORM
- **Context:** Monitoring checks, incidents, and release records must survive container replacement and support logical backup and isolated restoration.
- **Decision (Planned):** Use PostgreSQL (`postgres:5432`) with Prisma ORM and committed SQL migrations in `app/api/prisma/migrations/`.
- **Rationale:** PostgreSQL provides transactional guarantees (including preventing duplicate active incidents), reliable `pg_dump`/`pg_restore` backups, and strong industry alignment. Prisma provides type-safe queries and reproducible migrations.

### D-04: Docker Compose v2
- **Context:** A second team member must start the complete stack from a fresh clone within 5 minutes without installing Node.js or PostgreSQL on the host.
- **Decision (Planned):** Orchestrate exactly five services (`nginx`, `frontend`, `api`, `postgres`, `demo-service`) using Docker Compose v2 with bounded healthchecks and readiness ordering.
- **Rationale:** Repeatable local deployment, consistent parity between developer laptops and GitHub Actions CI, and simple operator commands.

### D-05: Nginx Reverse Proxy
- **Context:** Browser traffic must reach both the static frontend and the Express API through a single loopback entry point without exposing internal services or dealing with CORS complexity.
- **Decision (Planned):** Run `nginx` publishing `127.0.0.1:8080:80`, routing `/` to `frontend:80` and `/api/` to `api:3000` (preserving the `/api/` prefix).
- **Rationale:** Enforces a minimal attack surface (single loopback port), hides internal service topology, and matches PRD v1.3 routing requirements.

### D-06: GitHub Actions
- **Context:** Pull requests must be verified beyond whether they merely compile (F3).
- **Decision (Planned):** Use `.github/workflows/ci.yml` to run linting, automated tests, Docker image builds, full-stack Compose startup, smoke tests through Nginx, failure log preservation, and guaranteed cleanup.
- **Rationale:** Native integration with GitHub PRs, transparent pass/fail checks for reviewers, and artifact retention for diagnostic logs.

### D-07: PostgreSQL Named Volume (`pgdata`)
- **Context:** Application container replacement or upgrades must not erase monitoring history (F4).
- **Decision (Planned):** Mount a Docker named volume called `pgdata` for PostgreSQL data storage. Never delete this volume during normal troubleshooting or container replacement.
- **Rationale:** Decouples database lifecycle from container lifecycle and supports safe persistence verification and logical backups.

### D-08: Manual Rollback (No Automated Docker Control in API)
- **Context:** Rolling back a failed release should be safe, verifiable, and compatible with database state (F5).
- **Decision (Planned):** Recovery remains an operator-controlled procedure documented in `docs/runbook.md` and assisted by `scripts/rollback.sh`. The `api` container does **not** mount `/var/run/docker.sock`.
- **Rationale:** Avoids giving a web API root-equivalent host privileges, prevents unsafe automatic rollbacks when DB compatibility is uncertain, and aligns with PRD v1.3 scope (automated rollback is explicitly Future/F9).

### D-09: Internal Docker Service Networking (`releaseguard-net`)
- **Context:** Internal components (API, database, frontend server, demo app) should not be reachable directly from the host network.
- **Decision (Planned):** Place all five services on a dedicated bridge network named `releaseguard-net`. Only `nginx` publishes a loopback host port (`127.0.0.1:8080:80`).
- **Rationale:** Enforces least-privilege network exposure and guarantees all service-to-service communication uses Compose DNS names (`postgres`, `api`, `frontend`, `demo-service`).

### D-10: `docker-compose.yml` as the Root Compose Filename
- **Context:** PRD v1.3 Section 10 references `compose.yaml` as the proposed implementation contract filename, while the university's required repository structure mandates `docker-compose.yml` at the repository root.
- **Decision (Planned):** Use **`docker-compose.yml`** as the single root Docker Compose configuration file and do not create a duplicate `compose.yaml`.
- **Rationale:** Satisfies the university repository structure requirement without maintaining two drifting Compose files. Functional requirements, service names, ports, routing, and acceptance criteria from PRD v1.3 remain completely unchanged.
- **Note:** This deviation in filename is recorded here explicitly rather than silently modifying `docs/PRD.md`.

### D-11: `POSTGRES_PASSWORD_FILE` Docker Secret Pattern (Implemented in Phase 1)
- **Decision:** Mount local gitignored `secrets/postgres_password.txt` as a Docker Compose secret (`/run/secrets/postgres_password`) to both `postgres` and `api`.
- **Rationale:** Keeps passwords out of `.env` and container environment inspection output, while remaining simple for student teams on Windows PowerShell and Git Bash.

### D-12: Embedded DNS Variable-Based `proxy_pass` in Nginx (Implemented in Phase 1)
- **Decision:** Configure `resolver 127.0.0.11 valid=10s ipv6=off;` and use variables (`$api_upstream`, `$frontend_upstream`) in `nginx/nginx.conf`.
- **Rationale:** Nginx normally resolves upstream hostnames only at startup. Variable-based `proxy_pass` ensures Nginx automatically re-resolves the new container IP if `api` or `frontend` is replaced, without restarting Nginx.

### D-13: `frontend` Nginx Port 80 Exception (Implemented in Phase 1)
- **Decision:** Use `nginx:1.27-alpine` listening on internal port `80` for `app/frontend/Dockerfile` (`api` and `demo-service` run as non-root `node`).
- **Rationale:** Official Nginx's master process requires root solely to bind privileged port `<1024` (internal port `80`, required by PRD v1.3), while worker processes drop privileges to `nginx`.

### D-14: `demo-service` Healthcheck Targets `/live` (Implemented in Phase 1)
- **Decision:** Docker Compose healthcheck for `demo-service` probes `/live`, not `/health`.
- **Rationale:** Allows future controlled faulty release images to return HTTP `503` on `/health` while remaining running and healthy at the container-liveness level for monitoring (F2) and rollback (F5) exercises.

### D-15: Minimal `SystemMeta` Prisma Model (Implemented in Phase 1)
- **Decision:** Define a minimal `SystemMeta` key/value model in `app/api/prisma/schema.prisma`.
- **Rationale:** Prisma 6 requires at least one model to generate `@prisma/client`. Monitoring, health check, incident, and release models remain deferred to Phase 2 (F2).

### D-16: Final Team Role Distribution (Accepted)
- **Decision:** Standardise ownership across DevGuards:
  - **Bhavdeep Sai (`@Bhavdeep-Sai`)** — Team Lead, System Architecture & DevOps Engineer (architecture, Docker/Compose/Nginx, CI, security scanning, releases/rollback, integration, repo management, final verification).
  - **Eswar (`@eswars86`)** — Backend & Reliability Engineer (Express/TypeScript backend, PostgreSQL/Prisma, migrations, auth endpoints if mentor-approved, monitoring engine, incident logic, backend testing, backup/restore).
  - **Yashmieen (`@Yashmieen`)** — Frontend & Product Engineer (React/TypeScript/Tailwind frontend, auth pages if mentor-approved, monitoring dashboard, incident/recovery UI, FE-BE integration, responsive design, browser/usability & pilot testing).
- **Note:** Authentication remains future scope in PRD v1.3 (F8) until any mentor-approved scope change is formally documented.

### D-17: Mandatory Contribution Workflow & Templates (Accepted)
- **Decision:** Adopt the mentor's 14-step Git workflow in `CONTRIBUTING.md`, restricting task types to `feat`, `chore`, `test`, `fix`, and `docs`, enforcing a concise 4-section PR template (`What changed`, `Why`, `How to test`, `Linked issue`), and adding `.github/ISSUE_TEMPLATE/task.md` and `.gitattributes` (`*.sh text eol=lf`).
- **Rationale:** Keeps PRs focused, traceable to issues, and free of conflicting line endings or inconsistent formatting.

### D-18: Authentication Integration & Migration Startup (Implemented — Issue #6)
- **Decision:** Integrate merged backend auth (PR #23 / #4) and frontend auth pages (PR #24 / #5) as a mentor-directed addition without altering previously submitted PRD v1.3 (`docs/PRD.md`).
  - `app/Dockerfile` executes `node scripts/migrate-deploy.mjs && exec node dist/index.js` so committed Prisma migrations are applied non-destructively before accepting requests.
  - `nginx/nginx.conf` defines an explicit `/api/auth/` proxy location with `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` headers.
  - `app/frontend/src/RootApplication.tsx` manages application-wide session state via `GET /api/auth/me`, handles loading and outage retry states, redirects unauthenticated users to `/login`, redirects authenticated users from `/login` & `/register` to `/`, and wires `Sign out` to `POST /api/auth/logout`.
- **Rationale:** Keeps all 5 Compose services intact (no extra migration container), prevents credential/session caching, and enforces both frontend route guards and backend middleware authentication.

### D-18: PostgreSQL-Backed Cookie Sessions (Implemented; Review Pending)
- **Decision:** Use random 256-bit opaque session tokens in an `HttpOnly`, `SameSite=Lax` cookie. Store only SHA-256 token hashes in PostgreSQL, expire sessions after seven days, and enable `Secure` for HTTPS requests. Hash passwords with Node.js `scrypt`; reject cross-origin authentication mutations and rate-limit login attempts.
- **Rationale:** Server-side invalidation and expiration avoid exposing bearer tokens or password hashes to browser JavaScript.

### D-19: Authentication Scope Approval (Unverified)
- **Context:** PRD v1.3 lists authentication as future scope (F8), says F8 is outside the current implementation scope, and retains the status *Returned — Revised for resubmission; approval pending*. Issue #4 describes authentication as directed by the faculty mentor.
- **Decision:** Implement the backend APIs requested by issue #4 as a scope addition, but do not claim formal mentor approval or update the PRD's approval status. No separate mentor approval record was found in the repository or issue comments at implementation time.
- **Follow-up:** Record mentor approval and coordinate frontend integration before treating authentication as an approved MVP requirement.
