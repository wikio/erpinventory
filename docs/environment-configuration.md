# Private server configuration with `.env`

SARI can load private server configuration from a `.env` file at the repository root. This is intended for local Windows/Linux operation. Coolify deployments should continue to use the application's **Environment Variables** screen.

## Local setup

1. Copy `.env.example` to `.env`.
2. Replace all `REPLACE_WITH_...` values.
3. Verify the MySQL username, database and host.
4. Restart the Node process with `npm run dev` or `npm start`.

PowerShell:

```powershell
Copy-Item .env.example .env
notepad .env
npm run dev
```

The `.env` file is ignored by Git and must never be committed or shared. Do not prefix server secrets with `VITE_`: Vite exposes variables with that prefix to browser code.

## Precedence

Variables supplied by Windows, Docker, Coolify or the process manager take precedence over values in `.env`. Consequently the same code can use `.env` locally while preserving deployment-managed secrets in production.

## Runtime files outside the container

Authentication uses the MySQL `users` table when the external database is
configured and active, and otherwise falls back to the file vault. Demo
accounts are never listed on the login page; the normal username/password
form is always shown, and `demoAccountsEnabled` only controls whether
accounts flagged `is_demo` may sign in when typed manually.

The runtime JSON files can be relocated individually — for example onto a
Docker volume that survives container replacement. Precedence per file:
individual variable, then `SARI_RUNTIME_DIR`, then
`SARI_DATA_ROOT/runtime`, then the repository-local `.runtime/`. Each
variable accepts a full file path or a directory (the default file name is
then appended). Restart the server after changing them; the CLI scripts
(`manage-users.js`, `repair-auth-vault.js`) load `.env` on every run and
resolve the same paths.

| Variable | Default file |
| --- | --- |
| `SARI_AUTH_VAULT_FILE` | `auth-vault.json` |
| `SARI_SESSIONS_FILE` | `sessions.json` |
| `SARI_EXTERNAL_DB_CONFIG_FILE` | `external-db.json` |
| `SARI_SMTP_CONFIG_FILE` | `smtp.json` |
| `SARI_EMAIL_TEMPLATES_FILE` | `email-templates.json` |
| `SARI_API_TOKENS_FILE` | `api-tokens.json` |
| `SARI_STORAGE_PATHS_FILE` | `storage-paths.json` |

## Database secret

`SARI_DB_PASSWORD` is intentionally absent from `.runtime/external-db.json`. The JSON file contains non-secret connector metadata only. For a local MySQL server on the same machine, `SARI_DB_HOST=127.0.0.1` is appropriate. In Docker or Coolify, use the MySQL service's internal hostname instead.

## SMTP secret

`SARI_SMTP_PASSWORD` is intentionally absent from `.runtime/smtp.json`. SMTP host, port, username, sender and TLS mode are configured in **Settings → SMTP Configuration**. Leave SMTP disabled until that metadata and the password are complete.
