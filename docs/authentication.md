# Authentication, activation and SMTP

Runtime identities are stored in `.runtime/auth-vault.json` with scrypt salts/hashes and file mode `0600`. On first run the server generates a local, git-ignored `secure/auth-bootstrap.json` (mode `0600`) containing a single Administrator identity whose random password is written once to `.runtime/initial-admin-password.txt`. No default or published password exists, and demo accounts are no longer seeded automatically. Both `.runtime/` and `secure/` are explicitly denied by the Node and Vite HTTP servers; neither is available through content APIs, exports or the UI.

The Administrator account is not considered a demo account. It cannot be deleted, and globally disabling demos only affects role-specific sample identities.

## Administrator password recovery

Passwords cannot be recovered from their scrypt hashes. They are not stored in IndexedDB, MySQL, PostgreSQL or MongoDB; local authentication is authoritative in `.runtime/auth-vault.json`.

From the project directory, stop the Node server and run:

```bash
npm run auth:reset-admin
```

The command reactivates the Administrator, generates a strong temporary password, verifies it locally, prints it once, and persists only its salt/hash. It preserves every other user, reset request and authentication setting. The running API reloads the changed vault on the next login attempt, although stopping/restarting the server remains recommended. To choose a password explicitly, set `SARI_ADMIN_RESET_PASSWORD` only for the recovery process (minimum 10 characters), run the command, then remove the environment variable.

The Administrator is not a demo identity and therefore no longer appears among the demo-account shortcuts. After a recovery, type `admin` and the newly generated password manually; selecting a cached legacy “Admin” demo shortcut would refill the old `Sari@2026` value.

Deleting `.runtime/auth-vault.json` is an emergency factory reset only: the next server start recreates the vault from the local bootstrap file when present (a fresh generated password if it is missing — see `.runtime/initial-admin-password.txt`), but also discards user-account changes, activation/reset tokens and the reset-request queue. Regular account deletions are permanent and are never resurrected from the bootstrap file; only `scripts/repair-auth-vault.js`, run manually by a local administrator, restores missing bootstrap accounts.

Password-reset requests remain pending until an Administrator approves them. Activation/reset tokens are random 256-bit values; only SHA-256 token hashes are stored. Raw links are displayed once for copy/QR/email delivery and expire after 24 hours.

SMTP metadata is stored in `.runtime/smtp.json`; its password is never persisted there. Supply it in the UI for the current server process or use `SARI_SMTP_PASSWORD` for durable deployments. After every Node restart, an SMTP account with a username needs its password entered again unless the environment variable is defined. The SMTP **Test** action now saves the current form to server memory before sending; `SMTP_CREDENTIALS_MISSING` replaces the opaque Nodemailer “Missing credentials for PLAIN” error.

## Account email templates and delivery history

SMTP configuration is a standalone Administrator page reached from **Settings → SMTP Configuration** (`#smtp`). It is intentionally not rendered by the User Accounts module. Its password follows the existing server-memory-only rule (`SARI_SMTP_PASSWORD` or the current Node process memory).

Administrator APIs for localized HTML templates:

- `GET|POST /api/admin/email-templates`
- `GET|PUT|DELETE /api/admin/email-templates/:id`
- `POST /api/admin/users/:id/send-email`
- `GET /api/admin/users/:id/email-history`

Templates contain `fr`, `ar`, and `en` values for their name, subject, and sanitized HTML body. Supported placeholders are `{qr_password_link}`, `{qr_activation_link}`, `{name}`, `{email}`, and `{message}`. Reset and activation links are issued by `AuthVault`; only token hashes are persisted. QR images and raw links are generated at send time and are not written to delivery history. The history stores delivery metadata and sent/failed status, not message bodies or raw action tokens.

### Embedded QR images and email typography

QR placeholders are generated as real PNG base64 data URIs. The SMTP transport defaults to `inline_attachment`: Nodemailer converts those data URIs into MIME `Content-ID` inline attachments, keeping the image inside the message while avoiding the poor data-URI support of clients such as Gmail and Outlook. Administrators can explicitly retain raw `data_uri` mode from **Settings → SMTP Configuration**. Neither mode requires a public QR endpoint or remote image URL.

Arabic messages use the configurable Arabic font and French/Latin messages use the configurable French font. The bundled IBM Plex Sans Arabic and Plus Jakarta Sans WOFF2 files are loaded from `public/assets/fonts`, embedded as base64 `@font-face` data, and accompanied by email-safe system-font fallbacks.

## Current-user profile and password update

Every authenticated user can open the top-bar profile menu and choose **View My Profile** or **Update Password**. The same actions are available under **Personal Space**. Password changes use `POST /api/auth/change-password`, require the current password, enforce a different value of at least 10 characters, invalidate unused activation/reset tokens, and revoke the user's other active sessions while preserving the session that performed the change. Plaintext passwords are never persisted or returned.

## Two-factor authentication (2FA / TOTP)

Any signed-in user can enable an optional second factor from **My Profile →
Two-factor authentication (2FA)**:

- **Setup** (`POST /api/auth/2fa/setup`, current password required) stores a
  pending TOTP secret and returns an `otpauth://` URL plus a QR image. Scan it
  with an authenticator app (Google Authenticator, Authy, Microsoft
  Authenticator, …) or type the base32 secret manually.
- **Confirmation** (`POST /api/auth/2fa/confirm`) checks a live 6-digit code,
  promotes the pending secret to the active secret and issues **10 backup
  codes shown exactly once** (only their SHA-256 hashes are stored). Keep them
  somewhere safe: each works once, e.g. if the phone is lost.
- **Sign-in**: after a correct password + CAPTCHA, accounts with 2FA enabled
  receive a 5-minute single-use challenge token instead of a session cookie.
  `POST /api/auth/login/verify-2fa` accepts a TOTP code (±1 step window) or a
  backup code, 5 attempts maximum, then issues the normal session. Every step
  is written to `.runtime/security-audit.log` (`login.two_factor_*`).
- **Disable / regenerate** (`POST /api/auth/2fa/disable`,
  `POST /api/auth/2fa/backup-codes/regenerate`) require the current password
  plus (for disable) a valid code; regeneration invalidates the old codes.
- **Administrator reset for other accounts**
  (`POST /api/admin/users/:id/reset-2fa`, admin session + administrator
  current password required): removes every 2FA field from the target
  account and revokes its sessions, so a user who lost their authenticator
  can sign in with password alone and re-enable 2FA from their profile.
  Refused for the connected administrator's own account
  (`TWO_FACTOR_RESET_SELF` — use the profile self-disable instead) and for
  accounts without 2FA (`TWO_FACTOR_NOT_ENABLED`, 409). The **Retirer la
  2FA** button in **User Accounts** is shown only on other accounts that
  have 2FA enabled. Every reset is audited as `two_factor.admin_reset`
  with actor and target.

Storage: vault-file fields (`totpSecret`, `totpPendingSecret`, `totpEnabled`,
`totpConfirmedAt`, `backupCodeHashes`) mirrored to the MySQL `users` columns
`totp_secret`, `totp_pending_secret`, `totp_enabled`, `totp_confirmed_at`,
`backup_code_hashes` (auto-migrated by `ensureUsersTable()`; see also
`sql/migrations/033_users_totp_2fa.sql`). Secrets are never returned by the
public user views and are stripped from the persisted session store. The TOTP
implementation lives in `totp.js` (no dependency) and is covered by
`tests/totp-2fa.test.ts`. Activation is per account and voluntary: no existing
account is forced into 2FA.
