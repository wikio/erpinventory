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

## Database secret

`SARI_DB_PASSWORD` is intentionally absent from `.runtime/external-db.json`. The JSON file contains non-secret connector metadata only. For a local MySQL server on the same machine, `SARI_DB_HOST=127.0.0.1` is appropriate. In Docker or Coolify, use the MySQL service's internal hostname instead.

## SMTP secret

`SARI_SMTP_PASSWORD` is intentionally absent from `.runtime/smtp.json`. SMTP host, port, username, sender and TLS mode are configured in **Settings → SMTP Configuration**. Leave SMTP disabled until that metadata and the password are complete.
