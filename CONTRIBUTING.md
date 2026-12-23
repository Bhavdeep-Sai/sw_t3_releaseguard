# Contributing to ReleaseGuard

Thank you for contributing to **ReleaseGuard** (Team **DevGuards**). Every contributor must follow this workflow to keep `main` stable, traceable, and reviewable.

---

## Mandatory Development Workflow

1. Create or identify a GitHub issue.
2. Assign the issue to the responsible team member.
3. Synchronise local `main` with `origin/main`.
4. Create a separate branch for the issue.
5. Implement the assigned task.
6. Run relevant tests and verification.
7. Commit the changes.
8. Push the feature branch.
9. Raise a pull request linked to the issue.
10. Request review from another team member.
11. Address review feedback and required checks.
12. Merge after approval.
13. Verify issue closure.
14. Synchronise local `main`.

---

## Allowed Task Types

Only these five task types are allowed:

| Type | Purpose |
|---|---|
| `feat` | New features |
| `chore` | Repository maintenance and configuration |
| `test` | Testing and verification |
| `fix` | Bug fixes |
| `docs` | Documentation |

---

## Naming Conventions

Follow these exact conventions across issues, branches, commits, and pull requests:

| Item | Example |
|---|---|
| **Issue title** | `feat: implement auth endpoints` |
| **Branch** | `feat/auth-apis` |
| **Commit** | `feat: implemented auth endpoints` |
| **Pull request title** | `feat: implemented auth endpoints` |
| **Linked issue** | `Closes #4` |

Every pull request must use the exact four headings from `.github/pull_request_template.md`:

- `## What changed`
- `## Why`
- `## How to test`
- `## Linked issue`

Replace `Closes #` with the actual issue number before submitting the pull request.

---

## Repository Rules

- **Never push directly to `main`.**
- **Never force-push `main`.**
- **Keep pull requests small and focused.**
- **Use one dedicated issue per implementation task.**
- **Do not merge your own pull request.**
- **Use each contributor's own Git identity.**
- **Never commit passwords, tokens or real credentials.**
- **Record only genuine tests and implementation results.**
- **Preserve existing database volumes** (never run `docker compose down -v`, `prisma migrate reset`, or `prisma db push --force-reset` during normal development or troubleshooting).
- **Do not commit generated dependencies or build artefacts** (`node_modules/`, `dist/`, `build/`, coverage output, logs, database dumps).
