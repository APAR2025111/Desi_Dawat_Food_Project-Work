# Desi Dawat deployment preparation

This guide prepares the existing React/Vite + Express + MySQL project for Hostinger. It does not authorize purchasing a plan, changing a production database, connecting a public domain, or publishing the site.

## Public repository cleanup before connecting Hostinger

The two PDF files under `backend/private-documents/` were removed from the current public GitHub branch in commit `99c7440`; the local originals remain. Previous commits still expose them, so assess whether their contents require further action. The 61 tracked files under `backend/uploads/` also remain in Git until explicitly removed; arrange durable private storage and transfer any media referenced by the database before removing those from Git. Do not copy private documents or customer/order backups into a public preview.

The repository root is not the Hostinger app root. The migration and backup scripts in `database/` run from a full local checkout with appropriate database access; they will not be available inside an isolated `backend` app deployment. Use a reviewed database import or migration procedure, and never run an unreviewed migration on the live database.

## Hostinger fit and plan notes

Hostinger supports Vite/React and Express Node.js apps, monorepo app roots, and MySQL on its managed web hosting plans. Deploy the frontend and API as separate apps from the existing `frontend` and `backend` folders. Use the frontend's `VITE_API_BASE_URL` to point to the API subdomain; this avoids restructuring the repository.

The current Hostinger Finland Node.js page lists the Unlimited offer at €3.49/month when prepaid for 48 months (€167.52 upfront), renewing at €16.99/month. Cloud Startup is listed at €7.99/month prepaid for 48 months (€383.52 upfront), renewing at €23.99/month, and includes 4 CPU cores and 4 GB RAM. Prices and eligibility can change; verify the checkout total and renewal before purchase. Unlimited allows up to five Node.js apps per plan; this setup uses two. Hostinger's managed Node apps have a 120-second request timeout and do not support inbound WebSockets or always-running workers; the current site does not depend on those features.

References: [Hostinger Finland Node.js plans and prices](https://www.hostinger.com/fi/nodejs-hosting), [Hostinger Node.js plan limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/), [Hostinger monorepo deployment](https://www.hostinger.com/support/how-to-deploy-monorepos-with-npm-yarn-or-pnpm-on-hostinger/), [Hostinger MySQL connection for Node.js](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/), [Hostinger CDN visitor IP guidance](https://www.hostinger.com/support/hostinger-cdn-visitor-ip-addresses-in-logs-and-analytics/).

## Hostinger app settings

Create two Hostinger Node.js websites from the same repository. Use Hostinger's preview domains first. Do not connect the business domain until staging checks pass and the owner approves.

### Frontend

- Repository root directory: `frontend`
- Node.js version: 22.x (or another currently supported LTS version)
- Build command: `npm run build`
- Output directory: `dist`
- The frontend includes its own copy of `shared/letterhead.js` so the app builds with `frontend` as its isolated root. After editing the canonical shared file, run `node scripts/sync-letterhead.mjs` and commit both copies.
- Build-time environment variable: `VITE_API_BASE_URL=https://<api-preview-or-subdomain>/api`
- Build-time environment variable: `VITE_TURNSTILE_SITE_KEY=<Cloudflare Turnstile site key>`
- Verify direct navigation and refresh on `/admin/login` and `/order-confirmation` after deployment.

### Backend/API

- Repository root directory: `backend`
- Start command: `npm start` (the package script starts `src/server.js`)
- Entry file, if requested: `src/server.js`
- The backend includes its own copy of `shared/letterhead.js`; run the same sync command whenever the canonical file changes.
- Use the port Hostinger assigns. Hostinger's current troubleshooting guide says Node apps should listen on port 3000; this app respects the `PORT` environment variable. If the panel does not inject it, set `PORT=3000` in the app settings.
- After setting the backend environment, open `https://<api-preview-or-subdomain>/api/health`; expect `{"status":"ok","database":"connected"}` before checking the frontend.
- Configure the environment variables below in Hostinger's dashboard, never in Git.

```env
NODE_ENV=production
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=<restricted-database-user>
DB_PASSWORD=<secret>
DB_NAME=desi_dawat_menu
DB_SSL=false
JWT_SECRET=<long-random-secret>
ADMIN_USERNAME=<unique-admin-name>
ADMIN_PASSWORD=<bcrypt-hash>
FRONTEND_ORIGIN=https://<frontend-preview-or-domain>
TURNSTILE_SECRET_KEY=<Cloudflare Turnstile secret key>
TRUST_PROXY_HOPS=1
UPLOAD_DIR=<absolute-writable-persistent-path>
DOCUMENT_STORAGE_DIR=<absolute-writable-private-persistent-path>
GOOGLE_MAPS_API_KEY=<server-side-google-routes-key>
OPENROUTESERVICE_API_KEY=<server-side-backup-routing-key>
```

Hostinger's Node.js/MySQL guide uses `127.0.0.1` for a MySQL database created in the same hosting account. If using a remote database instead, use its host and verified TLS settings. Generate a unique `JWT_SECRET` of at least 32 characters and a bcrypt hash for `ADMIN_PASSWORD`; never reuse the development credentials. `FRONTEND_ORIGIN` must be the exact HTTPS origin with no path or trailing slash. Hostinger's CDN guidance recommends one trusted proxy hop for Node.js apps; keep requests routed through Hostinger CDN and do not add another proxy layer without recalibrating this setting. This lets the sign-in throttle use visitor IPs instead of treating all visitors as one address.

Production startup now stops with a clear configuration error if required secrets, exact HTTPS CORS origins, bcrypt admin password, persistent storage paths, or either delivery-routing key is missing or invalid. Google Routes API is the primary distance source; the existing HeiGIT/openrouteservice route lookup is the fallback. Restrict the Google key to Routes API and to the backend server's stable outbound IP, keep both provider keys only in backend settings, and configure provider quotas/alerts. If Stripe checkout is enabled, set both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the backend settings; otherwise leave both unset. Set `UPLOAD_DIR` and `DOCUMENT_STORAGE_DIR` to absolute, writable paths outside Hostinger's versioned app release directory, and verify both survive redeploys and are included in backups. Do not assume the default `backend/uploads` or `backend/private-documents` in a release directory is durable. The current dish photos bundled under `frontend/public/images` are part of the frontend build; admin-uploaded photos and private business documents are separate files and need persistent storage.

The document-drafting feature currently requires a local Ollama service, which a hosted API cannot reach on the owner's computer. Unless a private hosted model endpoint is separately provisioned and reviewed, treat AI document drafting as unavailable after deployment; the uploaded document storage and other admin tools are separate.

## Database preparation and safe migration

The repository does not contain a complete production schema baseline for orders, menu, and inventory, and no staging database is connected. Therefore the live schema has not been verified and migration `001_add_runtime_columns.sql` must not be run against production yet.

Do not treat `database/test-schema.sql` as the missing baseline. A fresh Hostinger database needs a reviewed schema and seed data from a known-good source before the migration ledger can be initialized. A verified local backup exists, but it contains customer and order records and must not be uploaded to a public preview without a separate data-handling decision.

1. Export a verified backup of the existing database and uploaded images. For the local database, `cd backend` and run `npm run db:backup-local`; it creates a compressed SQL dump under the Git-ignored `database/backups/` folder and verifies a restore against a temporary local database. Copy a verified backup to an independently managed, encrypted backup location before any remote migration; the local helper does not upload data.
2. Create a staging database from that backup (or an isolated copy) in Hostinger. Use a least-privilege application user.
3. Select the staging database and run the read-only `database/hostinger_preflight.sql` (or `npm run db:preflight` from a local checkout configured for that database). It checks the current feature columns and key indexes for orders, accounts, rewards, allergens, documents, menu, inventory, and opening hours. Resolve each `MISSING` result against the actual schema; some fields are expected to be missing before their numbered migration.
4. Confirm the legacy prerequisites before applying migration 001: `opening_hours` must have `day_key`, `open_time`, `close_time`, and `is_closed`; `customer_orders` and `customer_order_items` must already exist with the columns and types the migration chain expects. This repository still has no production-grade base schema for a clean database. `database/test-schema.sql` is only a disposable test fixture and must never be loaded into production.
5. Back up staging, then use the migration manager from the `backend` folder: `npm run db:migrate -- status` to inspect, and `npm run db:migrate -- apply` to apply pending files. It records each applied filename and SHA-256 checksum in `schema_migrations`, detects edited or missing migration files, and serializes concurrent migration runs. For an existing database with no ledger, reconcile the schema and data first, then initialize the ledger with `npm run db:migrate -- baseline --through NNN --confirm-baseline=NNN`, using the last verified migration number. Baseline records are explicitly marked as such and do not execute migration SQL. Never use `apply` on an existing untracked database. Migrations `006`, `007`, and `010` now guard their column/index additions and only fill missing menu codes; migration history should still be used to avoid unnecessary reruns. If an already-applied file has a recorded checksum from an earlier release, do not edit the ledger to bypass a mismatch; review the migration and ledger together first.
6. Review the data-changing migrations before execution: `002` sets the restaurant schedule; `005` groups historical orders into customer profiles by normalized phone; `008` remaps the legacy sesame code; `010`/`011` assign display numbers; `012`/`013`/`017` change bilingual menu text; `018` initializes reward settings; `023` upserts allergen names and symbol paths; `026` changes the inventory category for Xtra Oil. Migration `025` adds Stripe retry/refund tracking and expands the payment status values. Compare the resulting menu, allergen assignments, opening schedule, inventory category, and customer counts with owner-approved values on staging.
7. After every migration, rerun `database/hostinger_preflight.sql` and inspect changed rows. Then exercise menu reads/edits, About Us text and media management, test checkout and order items, preferred date/time, customer account and offer flows, receipts, order status/delivery/discount updates, rewards, inventory CRUD, opening-hours edits, private document upload, and admin image upload.
8. Verify a full database and media backup restore on staging, then confirm uploaded images, About page videos, and private business documents survive a redeploy. Only after those checks should a production backup and a separately approved maintenance window be planned.

No production or Hostinger staging migration was performed. The additive preferred-time migration was applied only to the confirmed local development database on 2026-10-25; no order data was changed. Customer migration 005 and the preferred-date migration have not been applied to a production or Hostinger database.

## Pre-publish checklist

- [ ] Confirm the purchased Hostinger plan, total prepaid cost, renewal price, and available app resources.
- [ ] Deploy to preview domains and verify frontend-to-API CORS and database connectivity.
- [ ] Put the restricted MySQL credentials and all secrets in Hostinger's environment settings.
- [ ] Set the frontend's build-time `VITE_TURNSTILE_SITE_KEY` and the backend's private `TURNSTILE_SECRET_KEY`; allowlist the frontend hostname in the Cloudflare Turnstile widget.
- [ ] Confirm the schema preflight and test the migration on staging; back up production before any later production change.
- [ ] Confirm persistent upload storage and restoreable database/image backups.
- [ ] Verify customer checkout, invalid input, delivery quoting, admin login/session, order management, menu editing, inventory, opening hours, and image upload.
- [ ] Verify phone and desktop layouts, API errors, direct route refresh, HTTPS, and no browser console errors.
- [ ] Set production `FRONTEND_ORIGIN` and rebuild the Vite app with the production API URL.
- [ ] Connect the custom domain and HTTPS only after owner approval; then repeat the key customer and admin checks.

## Local verification completed

On 2026-10-25, the frontend tests passed (9), the Vite production build passed, and the backend API/schedule tests passed (15). The build prints two non-blocking React Router `use client` bundler notices. Database-backed order journeys, schema compatibility on staging, Hostinger deployment, DNS, and production publication remain unverified. Earlier mocked Playwright customer/mobile journeys passed (4) on 2026-10-23.

On 2026-11-21, the frontend tests passed (7), backend tests passed (28), and the production build succeeded with non-blocking bundling and chunk-size warnings. The read-only preflight against the local development database found 112 required columns present and five missing (`menu_allergens` columns from migration 023); all four checked indexes were present. An isolated local staging schema named `desi_dawat_staging` was then created by copying the 13 table definitions and only 51 public menu rows plus four opening-hours rows; no customer, order, or private-document data was copied. Migration 023 was applied to this copy, adding ten allergen catalog entries. Its preflight now reports 117 required columns present, zero missing, and all four checked indexes present. This local schema-only stage validates the current development schema and migration 023, not the unknown Hostinger database or the full migration chain.

On 2026-12-02, the expanded read-only preflight against the configured local development database (`desi_dawat_menu`) found 127 required columns, six indexes, and two Stripe lifecycle tables; all checks passed. The preflight includes Stripe refund/idempotency fields introduced by migration 025 and the unique menu-code index introduced by migration 010. At the start of this check, no database dump was present in the repository's `database` or `tmp` folders. Hostinger's database is not connected, so the local schema result does not establish production readiness.

On 2026-12-02, a compressed local SQL backup was created at `database/backups/desi_dawat_menu_20261202T155806Z.sql.gz`. A scratch local restore reproduced all 17 tables and 332 rows with matching content hashes, then the temporary restore database was removed. Its SHA-256 and per-table counts are recorded in the matching `.manifest.json`. The backup is Git-ignored; it has not been copied to independent/off-site storage, and the media directories are not included in this database dump.


### Reward completion migration (028)

Apply `028_defer_surprise_rewards_until_completion.sql` before deploying the reward-completion code. It adds the order processing marker and marks historical completed orders and orders with an existing reward as processed, preventing duplicate historical grants. It does not delete rewards or reset the shared cycle. New rewards are issued once when a registered customer's qualifying order is marked completed; Stripe orders must also be paid. Existing unredeemed rewards from incomplete or unpaid qualifying orders are unavailable until those conditions are met. Already redeemed reward history is retained.


### Stripe offer restoration migration (029)

Apply `029_track_stripe_offer_reservations.sql` before deploying this change. New Stripe checkouts record the exact signup, birthday, or surprise offer they reserve. A signed failure/expiry webhook releases that offer atomically with order cancellation. Expired-session verification and admin payment refresh use the same release path if an expiry webhook was missed. Paid orders never release offers, and duplicate events cannot release an offer twice. Surprise coupon validity is extended by the time spent reserved. Closing or leaving Stripe does not immediately release an offer while its session can still be paid; release follows confirmed failure or expiry. Offline payments retain their existing behaviour. Historical signup/birthday use is not guessed or reset because older orders do not reliably identify the offer that was used. This change does not implement a refund-based offer restoration policy.


### Persistent uploads and private documents (issue 16)

Local development now uses the Git-ignored `runtime-data/uploads` and `runtime-data/documents` directories, outside the backend app folder. All 64 uploaded media files and two private documents were copied through a SHA-256 verified snapshot and restored with matching hashes. Originals remain in `backend/uploads` and `backend/private-documents`. The verified private snapshot is `storage-backups/media-2026-12-09T20-03-37-422Z/`; local `.env` now points at the restored absolute laptop paths. `runtime-data/` and `storage-backups/` are excluded from Git. These laptop paths must never be copied into Hostinger settings, and same-drive copies do not replace independent/off-site backups.

For Hostinger, obtain the account-specific durable paths from the hosting configuration/support. Set backend `UPLOAD_DIR` and `DOCUMENT_STORAGE_DIR` to separate absolute directories outside the deployment release. Private documents and ALL backup snapshots must also be outside every public web/document root. If the release root contains more than the backend folder, set `APP_RELEASE_DIR` to that entire release root. Startup rejects release-local production storage and overlapping public/private directories; it checks directory access, but cannot prove a hosting provider retains data across redeployments.

From the backend folder, file-storage commands are:

- `npm run storage:check` validates configured storage paths and access.
- `npm run storage:backup -- <empty-private-snapshot-directory>` copies both directories and verifies file sizes/SHA-256 hashes. Pause uploads and document edits while taking a snapshot.
- `npm run storage:verify -- <snapshot-directory>` checks the manifest, missing/extra files and corruption.
- `npm run storage:restore -- <snapshot-directory> <empty-private-restore-directory>` restores and verifies files into `uploads/` and `documents/` subfolders. Existing nonempty destinations are refused. Point storage variables to these restored subfolders only after review; no database paths need changing when filenames are preserved.

A file snapshot does not contain MySQL data. Back up the database separately with `npm run db:backup-local` locally, or a reviewed host database backup procedure on the server. Keep database and file snapshots together by date and retain an encrypted independent copy; these tools do not upload, encrypt or schedule backups.

Before commercial launch on Hostinger: transfer the files, set the server-specific paths, run `storage:check`, verify existing menu images and admin-only document downloads, then confirm a test upload and private document survive an actual redeployment. Restore a backup into a separate private location and compare hashes. This server persistence/redeployment test has not been performed by the local change, and no Hostinger configuration has been changed.


### Backend receipt assets (issue 6)

Receipt HTML and PDFs use the versioned images in `backend/assets/receipts/` (`LOGO.jpeg` and `Mobile_Pay_QR.jpeg`). Include this folder in the backend deployment. These paths resolve from the server module, independent of the working directory or a frontend deployment. When changing the receipt logo or payment QR, update the corresponding backend asset as well as any frontend copy. User-uploaded media and private documents continue to use their separate runtime storage directories.

### Hostinger storage inspection — 2026-12-09

Read-only hPanel inspection confirmed the backend app `outgoing-darkseagreen-badger-23.hostingersite.com` already has:

- `UPLOAD_DIR=/home/u900368136/domains/outgoing-darkseagreen-badger-23.hostingersite.com/persistent/uploads`
- `DOCUMENT_STORAGE_DIR=/home/u900368136/domains/outgoing-darkseagreen-badger-23.hostingersite.com/persistent/documents`

File Manager shows `persistent`, `hbuilds`, and `public_html` as sibling directories. Both configured storage directories exist; uploads contain PNG media, while documents is empty. This confirms the configured separation from the visible deployment/public directories, but does not establish write access, current runtime path resolution, backups, complete media transfer, or survival across redeployments. No environment values, server files, or deployments were changed during this inspection. The deployed backend dashboard reports commit `3b33145a` and a last deployment of 2026-12-03; local storage validation changes have not been deployed by this work.

A controlled persistence test with harmless test files and a redeployment of the existing deployed revision remains pending owner authorization. Do not upload the two local private business documents as test data. After deployment authorization, verify file hashes before/after, verify unauthorized document access is denied, and perform a restore test into a separate private location before marking issue 16 complete.

### Backend-loaded confirmations (issue 10)

New orders include an order-scoped signed confirmation capability, valid for 30 days. The browser keeps it in the confirmation URL fragment and sends it to the API in the Authorization header. Stripe success URLs include the same fragment. The confirmation endpoint returns database-backed order details only after checking a valid capability or a registered customer's ownership. Responses are private/no-store and exclude admin remarks, login details, and Stripe session secrets. Guests must retain their private link; possession grants access to that one order. Registered customers can reopen confirmation from My Orders after signing in.

Browser session data is no longer the source of order details. Previously issued guest links without a confirmation capability cannot be upgraded by order number alone; those customers must contact the kitchen. Existing registered customers can use My Orders. No migration or database changes are needed for this feature. Deploy backend and frontend together when publication is authorized; the new frontend requires the new confirmation endpoint. This work has not deployed either app.

### Responsive menu image previews (issue 23)

The menu now requests 480/960/1440-pixel WebP screen previews from `/api/screen-images/:filename?width=...`. Only local public upload image filenames and these three widths are accepted. Sharp limits source pixels, avoids upscaling, processes at most two conversions concurrently and caches derivatives in `UPLOAD_DIR/.screen-cache`. Originals, database image URLs, QR codes, logos, and print/download functions are unchanged. Menu images fall back to their original URL if preview generation fails; bundled food WebP files and external image URLs keep their existing handling. Existing menu-card lazy loading is retained.

Deploy backend and frontend together when authorized, and install the backend lockfile dependencies (including Sharp). The cache needs writable persistent upload storage but can be regenerated. Local measurement of all 23 currently visible menu images: original aggregate 52.55 MB; 480-pixel preview aggregate 0.70 MB. These figures compare all images, not the initial page payload. New uploaded menu images use the same preview generation automatically. No Hostinger changes were made.


### Order history performance (migration 031)
Deploy the updated frontend and backend together. Apply `031_order_reporting_indexes.sql` through the migration runner after a verified database backup. Admin history requests now use 25-order pages and server-side date filters; sales totals and charts cover the entire selected period. Live orders are fetched separately from history pages. Receipt numbering retains its existing behaviour (the separate permanent-numbering audit issue remains open). Full report printing fetches the complete selected history on demand. No Hostinger changes were made as part of this local update.


### Duplicate protection for every checkout payment method
Deploy the updated frontend API client, `frontend/src/utils/orderAttempts.js`, and backend together. All current website checkout submissions now send an Idempotency-Key. The existing `stripe_checkout_idempotency` table from migration 025 is reused for every payment method; no new migration is required. Identical retries return the stored response, while reuse for a different payload is rejected. Successful responses clear the browser attempt so an intentional new order is possible. Pending retries survive reload when session storage is available; in-memory retry keys are retained when storage is blocked. Legacy non-Stripe API callers without the header remain compatible and do not receive retry deduplication. No commit, push or live deployment was performed.


## Optional Google reminder emails and customer password recovery

The implementation is separate in `backend/src/reminders/`; setup instructions are in `backend/src/reminders/README.md`. Customer recovery screens are in `frontend/src/pages/PasswordRecoveryPage.jsx`; Google code is in `scripts/google-apps-script/Reminders.gs`.

Apply migration `032_email_reminders_password_recovery.sql` through the guarded migration workflow before enabling these features on a hosted database. Keep the four metadata tables persistent, especially `customer_session_security`, which invalidates login sessions after password changes. Back up first. The local migration was applied after a verified local backup; this does not migrate Hostinger.

Backend-only configuration: `GOOGLE_REMINDERS_WEB_APP_URL`, `REMINDERS_SHARED_SECRET`, `PASSWORD_RESET_ORIGIN`, optionally `EXPIRY_REMINDER_DAYS`. Use the real HTTPS frontend origin in production and the matching origin in Google Script properties. Google daily polling needs the public HTTPS backend URL; it cannot reach localhost. No Google deployment, credentials setup, Git commit or hosted changes are performed by adding these files. Password recovery returns a clear unavailable message until configured; existing login and guest checkout continue normally.


### Paid online receipt corrections (migration 033)
Apply `033_paid_receipt_corrections.sql` through the migration runner before using protected corrections. It adds an immutable audit table; no original orders or payments are rewritten. Admin > Reports > Order History > Edit receipt exposes reason/password fields for online orders and linked correction PDFs/history. Item or amount changes require the current admin password again. Contact-only correction copies require a reason. Corrections record the net original payment/refunds at that instant and show additional payment or refund due; they do not collect/refund money or change sales reports. Arrange settlement separately and retain its evidence. Latest correction supersedes prior correction copies. Active unpaid Stripe checkouts cannot be edited; direct discount/delivery-fee updates and deletion of Stripe records are blocked. Offline receipts retain normal editing. Neither the password nor payment credentials are stored in the audit.


### Permanent order numbers and cancellation
Order/receipt numbers now use the existing AUTO_INCREMENT order_id everywhere, including PDFs, confirmation links, history, dashboard polling and rewards references. Gaps from old test deletions are expected; do not reset AUTO_INCREMENT or reuse IDs in production. Existing local test receipts may have different displayed numbers from the former row-count numbering; their order IDs and data are unchanged. Wrong orders are cancelled via the existing status endpoint, retained in history with their items, and excluded from the active kitchen queue. Legacy DELETE requests are rejected. Cancellation never automatically refunds money. No schema migration or order-data rewrite is needed for this change.


### Scheduled kitchen queue
The live kitchen queue uses preferred_date in Finland calendar time rather than creation date. It includes today's work (including today's completed column) and earlier unfinished orders; it excludes future orders, older completed orders and cancellations. Legacy rows without preferred_date fall back to their Finland creation day. Initial dashboard and lightweight polling share the same predicate. Cards show scheduled date/time and an earlier-day unfinished warning. History and sales date filters still refer to creation date. This fix does not rewrite orders or require a schema migration.


### Privacy & Ordering publication and remaining operational checks
`/privacy-ordering` contains selected-language English/Finnish information. It is linked from the footer, customer registration, checkout and WhatsApp form. The expandable privacy details cover controller identity, purposes/grounds, accounting retention, providers/transfers and rights, with primary-authority links.
This publication does not certify GDPR compliance. Before commercial launch, the owner must review actual Hostinger/Google/Stripe/Cloudflare/HeiGIT data-processing arrangements, any overseas-transfer safeguards and provider log/backup retention. Consumer Gmail/Apps Script must be assessed for appropriate business data-processing terms. The site currently saves allergy notes with orders without a separate recorded explicit-consent control; assess the Article 9 basis and implement consent/minimisation/removal before collecting health data. Establish a manual or automated schedule for unnecessary notes, inactive accounts, security records and backup deletion; do not assume the website already auto-purges these. Accounting evidence is retained at least six years from the end of the calendar year in which the financial period ended; keep only legally necessary personal details in those records. Handle access/correction/erasure/objection/restriction/portability and consent-withdrawal requests through the published email, verify identity proportionately and normally respond within one month. Confirm that owner identity/contact and the cancellation practice match operations. No customer data has been purged or retention automation enabled by adding this page.
