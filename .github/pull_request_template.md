# Pull Request Template

## Related Issue
Closes #<!-- issue number -->

## What Changed
- Describe the specific changes made in this pull request.

## Why the Change Is Required
- Explain the problem this PR solves or which PRD requirement/feature (F1–F5) it supports.

## How to Test
1. Steps to reproduce / run locally or via Docker Compose.
2. Commands executed (lint, unit, integration, smoke, or E2E tests).
3. Actual output summary (do not claim tests passed unless actually run).

## Acceptance Criteria
- [ ] Meets the relevant PRD v1.3 acceptance criteria.
- [ ] Follows the required repository structure (`app/`, `docs/`, `nginx/`, `scripts/`, `tests/`).
- [ ] No hardcoded secrets, credentials, or `.env` files committed.
- [ ] No unnecessary features outside MVP scope (F1–F5).
- [ ] Documentation updated if behavior, config, or architecture changed.

## Reviewer Checklist
- [ ] Code is readable and maintainable for student developers.
- [ ] Changes are scoped cleanly to the stated issue.
- [ ] Tests and error handling are appropriate for the change.
- [ ] Existing PostgreSQL volumes and working features are preserved.
- [ ] CI checks pass (once implemented) or unverified items are explicitly noted.
