# Desi Dawat email reminders and password recovery

## Files you can inspect

- `expiryReminders.js`: stock/batch expiry selection and signed private inventory endpoint.
- `passwordRecovery.js`: reset requests, 30-minute single-use links, bcrypt password updates.
- `sessionSecurity.js`: durable invalidation of customer login sessions after a reset.
- `emailService.js`: signed backend-to-Google email connection (15-second timeout).
- `../../../scripts/google-apps-script/Reminders.gs`: deploy a copy in Google Apps Script.
- `../../reminders-cli.js`: local expiry preview; never sends email.
- `../../../frontend/src/pages/PasswordRecoveryPage.jsx`: customer forgot/reset screens.
- `../../../database/migrations/032_email_reminders_password_recovery.sql`: new metadata tables.

## Setup (email is OFF until these steps are completed)

1. Apply migration 032 using the existing database migration workflow. Back up first. Check pending migrations before applying: `node ../database/migrate.js status` from backend, then `node ../database/migrate.js apply`. Do not apply unreviewed older migrations or import a replacement database.
2. Sign in to https://script.google.com as **desidawat.food@gmail.com**. Create a standalone project called **Desi Dawat Reminders**; paste `scripts/google-apps-script/Reminders.gs` into the project. No Google Sheet, Gmail API key, SMTP subscription or third-party mail service is required.
3. Generate a secret locally: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it private; do not paste it in chat or commit it.
4. Project Settings > Script properties: set `REMINDERS_SHARED_SECRET` to that secret, `PASSWORD_RESET_ORIGIN` to your exact frontend origin (e.g. `https://your-domain.fi`, without trailing slash), and `API_BASE_URL` to your public backend base (e.g. `https://your-domain.fi/api`). Use the correct API hostname if backend is separate.
5. Deploy > New deployment > Web app: **Execute as Me**, access **Anyone**. Authorize the requested Google permissions. Copy the `/exec` deployment URL. The public Google URL is NOT an open mail relay: requests need the backend's HMAC signature, timestamp and nonce. Never place the secret or deployment configuration in frontend environment variables.
6. In backend environment only set `GOOGLE_REMINDERS_WEB_APP_URL`, `REMINDERS_SHARED_SECRET`, `PASSWORD_RESET_ORIGIN`, optionally `EXPIRY_REMINDER_DAYS` (default 14). Restart backend. Use matching reset origin in both Google and backend. Keep actual `.env` out of Git.
7. Run `checkExpiryReminders` manually in Google. It sends an inventory digest to desidawat.food@gmail.com if there are matching items. After that succeeds, run `installDailyExpiryTrigger` once. It checks daily around 08:00 Helsinki time (Google controls the precise execution time). Same-day duplicate digests are skipped. Existing unrelated triggers are untouched.
8. Test Forgot password with your own registered test customer email. Confirm delivery/spam, 30-minute expiry, single use, old password rejection, successful new login and rejection of an earlier login session. Customer messages go only to the registered address; account existence is not disclosed in the website response.
9. Editing the `.gs` file locally does not update Google. After edits, update the Google deployment to a new version. Website deployments still follow your normal release workflow. No automatic Git commit or deployment is included.

## Local versus hosted

Password recovery can use a localhost frontend link while testing on that same computer (set `PASSWORD_RESET_ORIGIN=http://localhost:5173` in both places). Google Apps Script cannot poll a laptop's localhost database/API. The local expiry preview works with `node reminders-cli.js preview`, but scheduled Google reminders require your public HTTPS backend to be running with the same migration. No tunnel is installed automatically.

## Data and limits

- Positive-stock batches expiring within 14 days and already-expired stock are included; zero-stock and out-of-stock items are omitted. Each batch keeps its own quantity/date. No automatic inventory modifications occur. Check source labels before use.
- Apps Script's normal Gmail quota is currently 100 email recipients/day for consumer accounts, shared across the account's scripts; Google can change limits. Exceeding quota blocks mail rather than charging automatically. No delivery guarantee: monitor Google Executions and backend logs. A daily digest uses one recipient. Reset requests are limited to 3 per email and 10 per source IP per hour; actual reset attempts to 10/IP/15 min for this backend instance. Multi-instance gateways may need an upstream shared reset-attempt limit.
- Only SHA-256 reset-token hashes are stored in the database; emails contain the original token in a URL fragment. Passwords are bcrypt hashes, not plaintext. Tokens expire after 30 minutes; resetting consumes all outstanding links for that account and records a durable session revocation tag. Do not delete `customer_session_security` records as routine cleanup, or old signed sessions could become valid again until normal expiry.
- SMTP/Google authorization and project deployment must be completed by the account owner. Configuration does not expose customer emails in Sheets or logs. Email recipient and the reset link necessarily pass through Google to deliver the message. Order-specific receipt/confirmation links are independent capabilities and are not revoked by a password reset; signed customer login sessions are revoked.
- New reset requests do not cancel older pending links (prevents an attacker invalidating a customer's email link); the first successful reset cancels all remaining links. Cleanup runs during daily expiry polling; if no polling is installed, expired tokens remain unusable but metadata will accumulate.
- Backend accepts only the configured Google `/exec` endpoint and exact reset origin. No arbitrary email body/subject is accepted by the gateway. Only the account owner can set the destination/source configuration. If delivery fails, the website keeps a generic response and backend logs a non-sensitive operational error; the customer can retry within the limits.

Official references: https://developers.google.com/apps-script/guides/web and https://developers.google.com/apps-script/reference/mail/mail-app and https://developers.google.com/apps-script/guides/services/quotas
