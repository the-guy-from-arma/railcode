# ThunderLink AI administration

Visit `/admin` after signing in. Administrator controls require a normal account session and a server-side ID allowlist. No Railway service key is shipped to the browser.

## Railway variables (main web service only)

- `ADMIN_USER_IDS`: comma-separated account UUIDs authorized as administrators. Email changes cannot grant this role. Removing an ID takes effect after redeployment.
- `ADMIN_LOGIN_EMAIL`: reserved bootstrap login (`thunderlink@local`). It is blocked from public registration. This local login cannot receive email.
- `ADMIN_PASSWORD`: optional private password for that administrator. On startup the server hashes it into PostgreSQL only if it differs, revoking old sessions and reset links when it changes. The account must already exist and its UUID must be in `ADMIN_USER_IDS`. Change this variable and redeploy to change the password. Browser reset links are disabled for this account while the variable is set. Never commit its value to Git.
- `ADMIN_RESET_TTL_MINUTES`: reset-link lifetime, default 30, bounded to 5–60 minutes.
- `LOCKED_MODELS`: optional comma-separated internal model IDs permanently locked by configuration. The admin page cannot override these locks.

Model locks set in the admin page are persisted in PostgreSQL. They hide models from the public selector and reject direct chat requests. In-progress requests on the web service are cancelled when a model is locked or an account is suspended, deleted, renamed, or issued a password reset.

The main web service currently runs as one replica. Session revocation and model locks persist across restarts. In-flight cancellation is process-local; add a shared cancellation channel before horizontally scaling the web service.

## Account controls

Suspension preserves saved conversations and blocks sign-in. Restoring an account allows it to sign in again. Email changes, suspensions, and password resets revoke existing sessions and older reset links. Deletion permanently removes the account, conversations, sessions, and reset tokens. Deletion requires typing the exact account email. Administrative audit entries retain account IDs after deletion.

Password resets generate private, single-use links; no email is sent automatically. The token is hashed in PostgreSQL and carried in the URL fragment, which the reset page removes immediately. Owners choose their own password. Resetting your own administrator password signs you out too: retain the generated link until you have set the new password.

Administrator accounts cannot be suspended, deleted, or renamed from the admin page. Remove their ID from `ADMIN_USER_IDS` and redeploy before managing them as ordinary accounts. An administrator can reset only their own administrator password; Railway service administration can recover any account.

## Initial provisioning / recovery

Use the private service bearer key from a trusted operator environment to call `POST /api/admin/accounts` with the reserved login, then place its returned UUID in `ADMIN_USER_IDS` and redeploy. Generate a setup link using `POST /api/admin/accounts/<UUID>/reset` with an empty JSON object. Share that link privately with its owner. Provisioned accounts start with a random unknown password; never create a shared default password.

The browser exposes account management and model availability only. Model installation and Railway credentials remain under infrastructure administration.
