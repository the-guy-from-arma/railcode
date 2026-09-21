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

## Operations dashboard

The dashboard refreshes every 15 seconds while visible, with Pause and Refresh controls. Overview shows real account counts, requests in the last 24 hours, recorded tokens, model usage, and a 24-hour request chart. Tracking starts at deployment; historical token counts are not reconstructed. Interrupted generation may not supply token counts and is explicitly shown without counts.

Live activity lists model requests and their prompts, including partial responses saved at most every two seconds. Detailed request records expire after 30 days; lifetime measured usage totals remain. Conversations can be searched by account, title, or message. Administrator content reviews are audited. Account deletion cascades through requests and usage totals; conversation deletion removes linked request detail. The public interface and signup text disclose administrative review for support and safety.

Member, Builder, and Researcher roles start at 200 requests per 24-hour window. The dashboard can add roles, change limits, assign accounts, and restrict each model to selected roles. Empty role selections mean administrators only. All-roles policies include future roles. Roles never grant administration. API endpoints enforce policies even if a user submits a model ID directly. Model locks override all public roles, including administrators. Fair-use windows begin with the first accepted request; requests rejected for quota or gateway capacity do not consume additional allowance.

## Railway feeds

Railway token setup is deferred. Until configured, the Infrastructure navigation and log feeds are hidden; the overview shows application concurrency, capacity, uptime, and database connectivity instead. No Railway token is required for account, request, conversation, role, or usage statistics.

Configure `OPS_RAILWAY_TOKEN`, `OPS_PROJECT_ID`, and `OPS_ENVIRONMENT_ID` on the main service. Use a project/environment-scoped token. It stays server-side; there is no general GraphQL proxy. The app issues fixed read queries and validates selected services against the project. Project tokens have Railway permissions broader than reading metrics, so keep the token private. Never put it in browser assets.

Feeds include all project services, deployment state, CPU/memory/volume measurements, aggregate environment logs, and selected-service runtime/build/HTTP logs. Recent results are cached for 15 seconds. Unavailable or stale data is labeled; missing measurements display a dash. Resource telemetry can lag. Known environment secrets and common credential patterns are redacted from displayed log messages; avoid logging secrets in application code in the first place.

## Coffee comparison

The bottom-left chat usage card shows measured input/output tokens, fair-use requests remaining, and a hypothetical coffee equivalent. It never charges users or purchases credits. Example rates are deliberately not presented as provider pricing or real hosting costs. Optional Railway variables: `COFFEE_INPUT_USD_PER_MILLION` (default 1), `COFFEE_OUTPUT_USD_PER_MILLION` (default 3), and `COFFEE_CUP_USD` (default 5). Values should be positive numbers. The modal and dashboard show the exact assumptions used.


### Public build label
The footer starts at 0.0.0003. The main server records each newly deployed Railway Git commit in PostgreSQL app_builds and increments the final number. An advisory transaction lock prevents duplicate numbers across simultaneous startups; restarts and redeploys of the same commit reuse its number. Rollbacks display the original revision's number. Pushes that never deploy do not consume a build number. Model workers and local previews without a database or Git revision use the baseline label.
