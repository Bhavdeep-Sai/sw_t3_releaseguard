# ReleaseGuard — Problem Statement

> **Source:** Extracted directly from ReleaseGuard PRD v1.3 (`docs/PRD.md`, Sections 2 and 3).  
> **Status:** Aligned with PRD v1.3 (Pending final approval).  
> **Team:** DevGuards

---

## Target Users

The primary target users are **CSE – Software Product Engineering student project teams at The Apollo University** that develop and deploy web applications. Small development teams and early-stage startups are potential future users, not separate MVP markets.

| User Role | Current Workflow and Difficulties |
|---|---|
| **Student developers** | Manually check deployed application URLs or use terminal commands. They may miss failures while working on other tasks. |
| **Student operators and maintainers** | Start containers, inspect logs, and update application versions manually. They may depend on the original developer to recover a failed release. |
| **PR reviewers** | Review code and check whether an application builds. A successful build alone does not confirm that the complete application stack works correctly. |
| **Team leads** | Request manual status updates from teammates and check application links. They lack a centralised view of service availability and active failures. |

**Primary handoff:** A developer identifies an unhealthy service through the dashboard and informs the operator. The operator inspects logs, follows the documented recovery procedure, and verifies that the service has recovered.

---

## Current Problem

Small software development teams and university project teams often lack a centralised way to verify deployments, monitor application availability, and recover from unexpected failures.

Developers repeatedly check application URLs, inspect terminal logs, or depend on the original developer when an application stops working. When the previous working release is not clearly recorded, recovery becomes slower and less reliable.

---

## Impact

- Failures go unnoticed while developers work on other tasks.
- Recovery depends on tribal knowledge and the availability of the original developer.
- A passing build in review does not confirm that the full application stack runs cleanly together.
- Team leads lack a single, reliable view of service availability and active failures.
- Without clear release records and tested recovery steps, rolling back a broken release is slow and error-prone.

---

## Proposed Solution

**ReleaseGuard** (*Deploy. Monitor. Recover.*) is a lightweight, self-hosted platform that:

1. Monitors approved application HTTP endpoints and records health check results in PostgreSQL.
2. Displays application health status, latest check time, response time or error, and active incidents on a read-only dashboard.
3. Records repeated consecutive failures as incidents and closes them when the service recovers.
4. Guides operators through documented, manual recovery procedures to restore a known-good release safely.
5. Ensures ReleaseGuard itself is deployed, tested, secured, backed up, and recovered using repeatable DevOps practices (Docker Compose, Nginx, GitHub Actions CI, PostgreSQL named volumes, and logical backups).

*Note: ReleaseGuard is a proposed product. Existing problems and workflows will be validated through discussions and pilot testing with student development teams.*
