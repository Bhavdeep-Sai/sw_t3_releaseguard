# ReleaseGuard — Product Requirements Document

Self-hosted deployment reliability and incident management platform

## 1. Document info

| Field | Details |
|---|---|
| Team name | DevGuards |
| Project | ReleaseGuard — Deploy. Monitor. Recover. |
| Sprint | Sprint 1, DevOps |
| Overall academic sprint duration | Five weeks (includes planning, PRD review, preparation, implementation and final review) |
| Actual build and delivery period | 21 December 2026 – 3 January 2027, inclusive (14 calendar days within the overall five-week sprint) |
| Team lead | Emparala Bhavdeep Sai |
| Team members | Eswar and Yashmieen |
| Faculty reviewer / mentor | Anubhav |
| Version | v1.3 |
| Status | Returned — Revised for resubmission; approval pending |
| Date | 21 December 2026 |

**Duration clarification:** The five-week academic sprint covers the broader project lifecycle. Only the final 14 calendar days, from 21 December 2026 through 3 January 2027, are allocated to implementation, integration, testing, user exposure and delivery. The planning and review period is not an additional build commitment. All required deliverables finish by 3 January 2027.

## 2. Overview and background

Small software development teams and university project teams often lack a centralised way to verify deployments, monitor application availability and recover from unexpected failures.

Developers may repeatedly check application URLs, inspect terminal logs or depend on the original developer when an application stops working. When the previous working release is not clearly recorded, recovery becomes slower and less reliable.

ReleaseGuard aims to solve this problem by providing a lightweight, self-hosted platform that monitors approved application endpoints, displays their health status, records repeated failures and guides operators through documented recovery procedures.

The project will also ensure that ReleaseGuard itself can be deployed, tested, secured, maintained and recovered using repeatable DevOps practices.

**Current state:** ReleaseGuard is a proposed product. The existing problems and workflows will be validated through discussions with other student development teams. The MVP prioritises reliable deployment, monitoring, automated verification, data protection and recovery.

## 3. Target users

| User | Current workflow and difficulties |
|---|---|
| Student developers | Manually check deployed application URLs or use terminal commands. They may miss failures while working on other tasks. |
| Student operators and maintainers | Start containers, inspect logs and update application versions manually. They may depend on the original developer to recover a failed release. |
| PR reviewers | Review code and check whether an application builds. A successful build alone does not confirm that the complete application stack works correctly. |
| Team leads | Request manual status updates from teammates and check application links. They lack a centralised view of service availability and active failures. |

The primary target users are CSE – Software Product Engineering student project teams at The Apollo University that develop and deploy web applications.

Small development teams and early-stage startups are potential future users, not separate MVP markets.

**Primary handoff:** A developer identifies an unhealthy service through the dashboard and informs the operator. The operator inspects logs, follows the documented recovery procedure and verifies that the service has recovered.

## 4. Goals and success measures

| Goal | Proposed success measure |
|---|---|
| G1: Repeatable deployment | A second team member starts the complete stack from a prepared fresh clone within 5 minutes. |
| G2: Application monitoring | Monitor up to 3 approved HTTP endpoints and create one incident after 3 consecutive failures within 35 seconds in a controlled test. |
| G3: Automated verification | A valid PR passes CI checks, while a deliberately faulty PR fails its smoke test and retains diagnostic logs. |
| G4: Data protection | Existing monitoring records survive application container replacement without re-seeding. A logical backup restores the same records into an isolated database. |
| G5: Reliable recovery | A second operator restores a compatible known-good demo release within 2 minutes and verifies its version, health response and preserved data. |
| G6: Real-world validation | Two to three student developers complete the first pilot by 29 December 2026 and follow-up feedback by 2 January 2027. |

**Measurement setup:** Use a prepared lab or personal laptop with Docker Compose v2, documented dummy configuration, pre-pulled images and controlled healthy and faulty application releases.

Health checks will run every 10 seconds with a 2-second request timeout and a maximum of 3 concurrent checks.

All measurements, test conditions and actual outcomes will be documented by 3 January 2027. These are proposed targets rather than achieved results.

## 5. Features and requirements

| ID | Feature | Priority |
|---|---|---|
| F1 | One-command Docker Compose deployment, Nginx routing, service readiness and diagnostic logs | Must |
| F2 | Basic application health monitoring, status dashboard and incident recording | Must |
| F3 | Automated PR linting, testing, image building and full-stack smoke checks | Must |
| F4 | PostgreSQL data persistence, logical backup and isolated restoration | Must |
| F5 | Versioned releases, documented rollback and verified recovery | Must |
| F6 | Release history page and incident history filtering | Should |
| F7 | In-app notifications and basic uptime trends | Should |
| F8 | User accounts, team management and external notification integrations | Future |
| F9 | Advanced analytics, Prometheus/Grafana, cloud hosting and automated rollback | Future |

F1–F5 are the only mandatory release features.

F6 and F7 will be considered only after all mandatory features and their acceptance criteria are completed.

F8 and F9 are outside the current implementation scope.

The MVP will use a single read-only dashboard, a maximum of three approved monitoring endpoints and a documented manual recovery procedure. This limited scope makes the project achievable for three students within the 14-day implementation window.

## 6. User stories and acceptance criteria

### F1 — Start and inspect the complete stack

As a student operator, I want to start the complete application stack from a fresh repository clone without depending on the original developer.

**Acceptance criteria:**

- One documented Docker Compose command starts all five planned services: nginx, frontend, api, postgres and demo-service (controlled demonstration application).
- The dashboard is accessible through Nginx at the root path; requests under /api/ are routed to the Express API.
- The API readiness endpoint (/api/ready) returns HTTP 200 only when PostgreSQL is ready.
- Only Nginx publishes a loopback host port.
- Backend and PostgreSQL communicate through the private Compose network.
- A second team member successfully starts the stack within 5 minutes under documented test conditions.
- A prepared service fault can be diagnosed and corrected using application, database and proxy logs.

### F2 — Monitor an approved application

As a developer, I want to see whether my application is healthy without repeatedly checking its URL manually.

**Acceptance criteria:**

- The operator can configure up to 3 authorised HTTP endpoints using an explicit allowlist.
- Unapproved destinations and redirects are rejected.
- Each endpoint is checked every 10 seconds with a 2-second timeout.
- PostgreSQL stores the check time, response status, response time or error.
- The dashboard displays the application name, health status, latest check time and latency or error.
- Health statuses include Healthy, Unhealthy and Unknown.
- Three consecutive failed checks create one active incident within 35 seconds in the controlled test.
- Repeated failures do not create duplicate active incidents.
- A successful recovery check closes the active incident and records recovery.

### F3 — Verify changes before merging

As a PR reviewer, I want automated verification so that broken application changes can be identified before merging.

**Acceptance criteria:**

- GitHub Actions runs linting, automated tests and Docker image builds.
- CI starts the complete Compose stack and checks service readiness.
- A smoke test through Nginx verifies the dashboard response and HTTP 200 with the expected readiness and status API responses.
- A valid PR completes all required checks successfully.
- A deliberately faulty PR fails the smoke test.
- Service logs are preserved when CI fails.
- Disposable CI containers are cleaned up after execution, including failed executions.

### F4 — Protect and restore application data

As a maintainer, I want monitoring records to remain available when application containers are replaced.

**Acceptance criteria:**

- PostgreSQL stores data in a Docker named volume.
- Existing monitoring record IDs and values are captured before application container replacement.
- The same records remain available after replacing the API container without re-seeding.
- A logical PostgreSQL backup is created.
- The backup is restored into a separate test database.
- Restored record counts, IDs and values match the backup baseline.
- The original database volume is preserved throughout testing.

### F5 — Recover a known-good release

As a maintainer, I want a documented recovery procedure so that I can restore a working application after a compatible faulty release.

**Acceptance criteria:**

- Maintain a release record containing the known-good image tag or digest, commit ID, expected version response and compatibility information.
- Deploy a controlled faulty demo release and observe the failure through ReleaseGuard.
- An independent team member follows the documented rollback runbook.
- The known-good release is restored within 2 minutes under documented test conditions.
- The restored version endpoint returns the expected version.
- The restored health endpoint returns HTTP 200.
- ReleaseGuard detects recovery and closes the active incident.
- Existing monitoring records remain intact.
- If database compatibility is uncertain, the operator stops and investigates rather than deleting or resetting PostgreSQL.

### Review evidence

| Feature | Evidence required |
|---|---|
| F1 | Fresh-clone startup transcript, Compose service list, readiness response, dashboard and API routing checks, and troubleshooting evidence |
| F2 | Actual monitoring records, dashboard status, timed failure and incident recovery evidence |
| F3 | Passing and failing CI run links, smoke test output and retained logs |
| F4 | Before-and-after record comparison, backup and isolated restoration evidence |
| F5 | Known-good release record, independent rollback rehearsal, version and health responses, preserved data |

All mandatory features must have reproducible working evidence collected by 3 January 2027. Screenshots alone are not sufficient.

## 7. Non-functional requirements

| Area | Measurable requirement |
|---|---|
| Reliability | Complete stack startup within 5 minutes on a prepared machine. HTTP requests time out after 2 seconds. CI readiness and smoke checks time out within 120 seconds after image building. |
| Performance | Dashboard data renders within 2 seconds at the 95th percentile over 20 warm local browser runs, with up to 3 monitored services and 1,000 stored checks. |
| Monitoring | Check each configured endpoint every 10 seconds and create an incident within 35 seconds after a controlled persistent failure. |
| Security | Zero real credentials in tracked files or shared logs. Reject unapproved monitoring destinations and redirects. Publish only the Nginx loopback port. |
| Image security | Perform a Trivy image scan and document the remediation or review of actionable high-risk findings. |
| Data protection | Preserve baseline monitoring records during container replacement and rollback. Verify logical backup restoration in an isolated database. |
| Usability | At least two pilot users independently identify a healthy and unhealthy application through the dashboard within 60 seconds each. |
| Maintainability | All mandatory linting, automated tests and smoke checks pass. README documents setup, configuration, troubleshooting and recovery. |

Performance and reliability targets apply to the controlled local MVP environment. They are not production-level service guarantees.

All mandatory non-functional requirements will be tested and documented within the implementation window ending 3 January 2027.

## 8. Scope

### In scope — Must

- Repeatable Docker Compose deployment.
- Nginx reverse proxy, private service networking and readiness checks.
- Basic monitoring of up to three approved HTTP endpoints.
- A read-only health status dashboard.
- Incident creation and recovery recording.
- Automated CI verification.
- PostgreSQL persistence and tested backup restoration.
- Versioned demo releases and documented manual rollback.
- Real-user pilot testing and final evidence collection.

### In scope if time permits — Should

- Release history page.
- Incident history filtering.
- Basic uptime trends.
- In-app failure and recovery notifications.

These features will not delay or replace mandatory deliverables.

### Out of scope — Future

- User registration and authentication systems.
- Multi-team access management.
- Public self-service application registration.
- Email, SMS, Slack and other external notification integrations.
- Kubernetes and production cloud hosting.
- Prometheus and Grafana dashboards.
- Advanced analytics and AI-based diagnosis.
- Autonomous rollback and automatic database schema rollback.

The MVP will operate locally using dummy data and approved demonstration services. Public hosting is not required.

## 9. User flow and design

### Normal application monitoring

1. The operator starts ReleaseGuard using the documented Compose command.
2. The operator configures an approved application endpoint.
3. The scheduled monitoring process checks the endpoint.
4. Check results are stored in PostgreSQL.
5. The developer opens the dashboard and views the application's latest health status.

### Application failure and recovery

1. An application becomes unavailable.
2. Three consecutive health checks fail.
3. ReleaseGuard creates one active incident.
4. The operator reviews the incident and application logs.
5. The operator checks the recorded known-good release.
6. The operator follows the rollback runbook if the release is compatible.
7. The restored version and health endpoints are verified.
8. ReleaseGuard detects recovery and closes the incident.

The MVP interface consists of a single dashboard displaying application name, health status, latest check time, response time or error and active incident details.

Recovery remains an operator-controlled process rather than an automated remote action.

## 10. Tech stack and architecture

| Component | Technology |
|---|---|
| Frontend | React, TypeScript and Tailwind CSS |
| Backend | Node.js, Express and TypeScript |
| Monitoring | Scheduled HTTP polling within the backend process |
| Database | PostgreSQL |
| Database access | Prisma ORM |
| Containerisation | Docker and Docker Compose v2 |
| Reverse proxy | Nginx |
| Version control | Git and GitHub |
| Continuous integration | GitHub Actions |
| Image security scanning | Trivy |
| Testing | Vitest, Supertest, curl and Playwright |

### System architecture

The MVP is designed as five Docker Compose services on a dedicated network named releaseguard-net. The following service names, internal ports and routes are the proposed implementation contract for F1; they must be reflected in compose.yaml, the Nginx configuration and the README.

```text
Browser (localhost:8080)
        |
        v
  nginx:80 (loopback port published)
        |
        +-- /       --> frontend:80 (React)
        |
        +-- /api/   --> api:3000 (Express + monitor)
                           |
                           +-- SQL --> postgres:5432
                           |              |
                           |              v
                           |            pgdata
                           |
                           +-- HTTP --> demo-service:8080
                           |             /health
                           |
                           +-- HTTP --> approved external
                                        endpoints (optional)
```

### Compose service definitions

| Service name | Responsibility | Port and connection |
|---|---|---|
| nginx | Single reverse proxy and local entry point | Host 127.0.0.1:8080 mapped to container port 80; routes / and /api/ to the correct upstream |
| frontend | Serves the built React dashboard | Internal port 80; accessed through nginx only |
| api | Express API, readiness endpoint, scheduled health checks and incident logic | Internal port 3000; connects to postgres, demo-service and approved endpoints |
| postgres | Stores monitoring results, incidents and recovery records | Internal port 5432; data stored on named volume pgdata |
| demo-service | Controlled application with known-good and compatible faulty release images | Internal port 8080; exposes /health and /version inside the Compose network |

### Request routing and monitoring

- The browser accesses the dashboard at http://localhost:8080. Nginx forwards the root path and frontend assets to frontend:80.
- Dashboard calls to /api/ are forwarded to api:3000 with the /api/ prefix preserved. The API provides /api/ready and /api/status. Readiness depends on a healthy PostgreSQL connection.
- The API accesses PostgreSQL by the Compose service name postgres, rather than localhost or a host-published database port.
- The scheduled monitoring process runs inside the api service and sends HTTP requests directly to the allowlisted endpoint http://demo-service:8080/health every 10 seconds. The demo application's /version endpoint is used during internal release verification.
- Up to two further approved endpoints may be monitored within the three-endpoint MVP limit if they are reachable from the API service. Outbound monitoring is restricted by the application allowlist, request timeout and redirect rejection.
- The API writes monitoring results, incidents and recovery records to postgres; the dashboard retrieves those results through Nginx. There is no separate monitoring worker or public demo-service port.
- Only nginx publishes a host port, bound to loopback. The other four services communicate over the Compose network using service names and internal ports. Rollback is performed by the operator through the documented Compose procedure; the API does not control Docker.

### Application startup and architecture verification

With documented prerequisites and dummy configuration prepared, run:

`docker compose up -d --build --wait`

Before accepting F1, check `docker compose config --services` against the five names in the table. Verify that only nginx publishes a loopback host port, that the root dashboard and /api/ready respond through Nginx, and that the API can poll demo-service:8080/health and persist the result. Record the resolved service list, port bindings and route checks as F1 evidence. Use the documented health conditions and bounded readiness checks to avoid starting the API before PostgreSQL is ready.

The architecture is the target design for implementation, not a claim that the stack has already been built. If any service name, port or route changes during implementation, update the Compose file, proxy configuration, diagram and README consistently before final review.

### CI workflow

Checkout repository → Lint → Run tests → Build Docker images → Start Compose stack → Verify readiness → Run smoke tests → Preserve failure logs → Clean up.

The CI stack uses the same five service definitions with disposable dummy configuration and verifies the dashboard and API through Nginx. The controlled demo-service provides the healthy and faulty releases for the F2 monitoring and F5 rollback exercises.

## 11. Real-world exposure plan

### Target participants and outreach routes

The team will approach student developers who have experience building or deploying web applications.

| Outreach route | Responsible member | Planned date |
|---|---|---|
| The Apollo University CSE – Software Product Engineering cohort, specifically other DevOps project teams, through the faculty mentor and class cohort group | Bhavdeep Sai | 21–22 December 2026 |
| Student developer contacts through Bhavdeep's Google Student Ambassador campus network, if additional participants are needed | Bhavdeep Sai and Yashmieen | 22–23 December 2026 |
| Coordinate participation from 2–3 student developers | Yashmieen | By 23 December 2026 |

### User testing and feedback schedule

| Date | Activity | Expected outcome |
|---|---|---|
| 21–23 December 2026 | Approach potential users, discuss their existing deployment and monitoring difficulties and recruit pilot participants. | Validate the problem and identify 2–3 suitable users. |
| 29 December 2026 | Conduct the first supervised MVP trial using a controlled healthy and faulty application. | Record task completion times, usability problems and initial feedback. |
| 30 December 2026 – 1 January 2027 | Review feedback and make essential dashboard, monitoring and documentation improvements. | Resolve important issues affecting mandatory features. |
| 2 January 2027 | Conduct follow-up testing with the same participants and collect final feedback. | Verify improvements and document participant feedback. |
| 3 January 2027 | Consolidate pilot evidence, observations and resulting decisions. | Complete the real-world exposure report. |

### User testing tasks

- Identify the current health status of an application.
- Locate the latest health check time and response details.
- Recognise a controlled application failure.
- Identify whether the application has recovered.
- Explain whether the dashboard is easier to use than their existing manual approach.

### Evidence to collect

- Participant role and name, where consent is provided.
- Date and duration of testing.
- Task completion time.
- User feedback and observed difficulties.
- Anonymised screenshots or usage evidence.
- Changes implemented based on feedback.
- Follow-up observations and final conclusions.

Yashmieen will coordinate user testing and feedback collection. Eswar will support monitoring and backend verification. Bhavdeep Sai will assist with deployment, recovery and documentation.

The first pilot is scheduled to finish by 29 December 2026, follow-up feedback by 2 January 2027 and all exposure evidence by 3 January 2027.

These are planned activities. Participant recruitment and completed exposure will be recorded only after they actually occur.

## 12. Milestones and implementation plan

### Team responsibilities

| Member | Role | Primary responsibilities |
|---|---|---|
| Emparala Bhavdeep Sai | Team Lead and DevOps Engineer | Architecture, Docker, Compose, Nginx, CI workflows, image security, release versioning, rollback runbook and final integration. F1, F3 and F5 lead. |
| Eswar | Backend and Reliability Engineer | Express API, endpoint configuration, scheduled monitoring, incident logic, PostgreSQL, persistence, backup and restoration, backend testing. F2 backend and F4 lead. |
| Yashmieen | Frontend and Product Engineer | Dashboard design, frontend implementation, API integration, status and error handling, browser testing, user exposure and feedback improvements. F2 frontend lead. |

### Dated 14-day implementation schedule

The entire implementation period runs from 21 December 2026 to 3 January 2027, inclusive.

| Date | Bhavdeep Sai | Eswar | Yashmieen | Milestone |
|---|---|---|---|---|
| 21 Dec | Set up repository, project architecture, issues and Git workflow. Begin outreach. | Define database schema and API contracts. | Prepare dashboard wireframe and begin user recruitment. | Project setup and task ownership |
| 22 Dec | Create Dockerfiles and initial five-service Compose configuration, including demo-service. | Implement PostgreSQL connection and backend API structure. | Create React application and dashboard layout. | Initial components ready |
| 23 Dec | Configure Nginx, service networking and readiness checks. | Implement approved endpoint configuration and scheduled health checks. | Build health status cards and connect initial API responses. | F1 and F2 integration begins; pilot participants identified |
| 24 Dec | Verify five-service startup, Nginx routing and a controlled service fault. | Implement failure counting, incident creation and recovery logic. | Display health status, check time, latency and errors. | F1 completed |
| 25 Dec | Support full-stack integration and document startup commands. | Verify monitoring results, incident behaviour and named-volume configuration. | Complete dashboard integration and status handling. | F2 completed |
| 26 Dec | Create GitHub Actions workflow for linting, tests, image builds and Compose smoke checks. | Implement automated API and monitoring tests. | Add frontend checks and browser smoke tests. | F3 CI pipeline implemented |
| 27 Dec | Run passing and deliberately faulty PR checks; preserve failure logs. | Create persistence test fixtures and PostgreSQL logical backup. | Verify frontend integration and resolve CI-related issues. | F3 completed |
| 28 Dec | Review complete stack integration and prepare pilot environment. | Replace API container, verify retained records and restore backup into an isolated database. | Verify dashboard usability and prepare pilot testing tasks. | F4 completed |
| 29 Dec | Prepare known-good and faulty demo release versions. Support first pilot. | Support pilot monitoring tests and capture failure evidence. | Conduct first pilot and collect user feedback. | First real-user trial completed |
| 30 Dec | Write rollback runbook and coordinate an independent timed recovery rehearsal. | Independently execute the rollback runbook and verify restored version, health and data. | Verify dashboard recovery and incident closure. | F5 completed |
| 31 Dec | Perform Trivy scan, address relevant image risks and resolve release integration issues. | Fix backend defects and repeat critical data and monitoring tests. | Implement essential improvements based on initial user feedback. | Stability and security improvements |
| 1 Jan | Repeat full-stack CI and deployment verification. | Verify monitoring reliability, timeouts and data protection. | Measure dashboard performance over 20 warm browser runs and test usability fixes. | NFR verification |
| 2 Jan | Finalise README, runbook and release documentation. | Verify remaining API defects and organise backend test evidence. | Conduct follow-up pilot and collect final user feedback. | Follow-up testing and feedback completed |
| 3 Jan | Coordinate final acceptance review, release demonstration and project evidence collection. | Complete final regression tests and data/recovery verification evidence. | Final dashboard verification and real-world exposure report. | Final delivery of F1–F5 and all required evidence |

### Mandatory feature delivery milestones

| Feature | Completion target | Responsible member |
|---|---|---|
| F1 — Repeatable container deployment | 24 December 2026 | Bhavdeep Sai |
| F2 — Monitoring and dashboard | 25 December 2026 | Eswar and Yashmieen |
| F3 — CI verification and failure testing | 27 December 2026 | Bhavdeep Sai, supported by Eswar and Yashmieen |
| F4 — Data persistence and isolated backup restoration | 28 December 2026 | Eswar |
| F5 — Versioned release and independent rollback rehearsal | 30 December 2026 | Bhavdeep Sai and Eswar, supported by Yashmieen |
| First real-user pilot | 29 December 2026 | Yashmieen |
| Non-functional requirement verification | 1 January 2027 | All team members |
| Follow-up user testing and feedback | 2 January 2027 | Yashmieen |
| Final integration, evidence and demonstration | 3 January 2027 | All team members |

### Development and collaboration process

- Maintain a shared GitHub repository.
- Create issues for individual implementation tasks.
- Use separate branches for feature development and bug fixes.
- Review pull requests before merging.
- Avoid direct pushes to the main branch and self-merging.
- Ensure every member contributes meaningful code, tests and documentation.
- Integrate components early instead of waiting until the final day.
- Attempt optional features only if all mandatory deliverables are verified and sufficient time remains.

### Final delivery criteria

By 3 January 2027, the team must deliver:

- A working ReleaseGuard MVP.
- Verified acceptance criteria for F1–F5.
- Full-stack integration evidence.
- Passing and failing CI verification evidence.
- PostgreSQL persistence and isolated backup restoration evidence.
- Independent rollback rehearsal evidence.
- Measured non-functional requirement results.
- Completed first pilot and follow-up feedback.
- README and recovery runbook.
- Final project demonstration and supporting evidence.

No mandatory implementation or user testing activity is planned after 3 January 2027.

## 13. Risks, assumptions and open questions

| Risk | Mitigation |
|---|---|
| Limited 14-day implementation window | Restrict development to F1–F5 and immediately defer optional features if mandatory work falls behind. |
| Frontend and backend integration delays | Finalise API contracts on 21 December and start integration by 23 December. |
| Docker build or environment issues | Document prerequisites, use pre-pulled images for timed tests and verify the stack on a second machine. |
| CI failures | Configure bounded readiness checks, preserve failure logs and test a deliberately broken PR. |
| Data loss | Preserve PostgreSQL named volumes and test logical backup restoration in an isolated database. |
| Incompatible application rollback | Use a controlled compatible demo release and stop recovery if compatibility is uncertain. |
| Unsafe monitoring destinations | Allow only explicitly approved endpoints and reject unapproved addresses and redirects. |
| Difficulty recruiting users | Begin outreach by 21 December and use campus developer contacts as a backup. |
| Holiday-period availability | Confirm participant and team availability early, reserve 31 December and 1 January for essential fixes and verification, and complete follow-up by 2 January. |

### Assumptions

- All members have access to Git, GitHub and Docker Compose v2.
- A local lab or personal laptop is available for development and testing.
- The monitored endpoints are approved by their owners.
- Dummy data is sufficient for testing persistence and recovery.
- Pilot participants are available on the proposed dates.

### Open questions

- Which approved application endpoints will pilot participants provide?
- Which dashboard details are most useful to student developers?
- Which local machine will be used for timed performance and recovery tests?

**Decision owner:** Bhavdeep Sai will coordinate decisions with Eswar and Yashmieen. Any modification to the mandatory scope or acceptance criteria requires team review and a new PRD version.

## 14. Change log

| Version | Date | What changed | Why |
|---|---|---|---|
| v1.0 | 18 December 2026 | Initial problem statement, requirements, architecture and project plan | Initial review |
| v1.1 | 19 December 2026 | Reduced mandatory features from 11 to 5, improved measurable requirements, defined campus outreach and corrected sprint duration | Address initial reviewer feedback and improve feasibility |
| v1.2 | 21 December 2026 | Added faculty reviewer name and accurate review status, specified dated real-user testing, replaced the previous three-week development plan with a 14-day implementation schedule and assigned dated F1–F5 delivery milestones | Address second reviewer feedback and ensure all required work finishes by 3 January 2027 |
| v1.3 | 21 December 2026 | Confirmed Anubhav as mentor; distinguished overall sprint duration from actual build period; completed the five-service architecture, Nginx paths and monitoring connections; verified that all 14 sections occur once | Address document completeness, technical architecture and duplicated content feedback |

The revised PRD retains the original ReleaseGuard problem and solution while limiting mandatory implementation to five achievable features.

All mandatory development, integration, verification, user exposure and final evidence collection must be completed within the implementation window of 21 December 2026 to 3 January 2027.
