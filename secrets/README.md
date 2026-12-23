# Local Secrets Directory

Store local-only secret files here. Everything in this directory except this `README.md` is ignored by Git.

Required for local Docker Compose startup:

- `postgres_password.txt` — single-line local dummy password for PostgreSQL (no trailing quotes).

Create it on Windows PowerShell:

```powershell
Set-Content -Path secrets\postgres_password.txt -Value "local_dev_change_me" -NoNewline
```

Create it on Git Bash / WSL / Linux / macOS:

```bash
printf '%s' 'local_dev_change_me' > secrets/postgres_password.txt
```

Never commit real credentials, tokens, or `.txt` files from this directory.
