# Desi Dawat deployment preparation

This guide prepares the existing React/Vite + Express + MySQL project for Hostinger. It does not authorize purchasing a plan, changing a production database, connecting a public domain, or publishing the site.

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
- Build-time environment variable: `VITE_API_BASE_URL=https://<api-preview-or-subdomain>/api`
- Build-time environment variable: `VITE_TURNSTILE_SITE_KEY=<Cloudflare Turnstile site key>`
- Verify direct navigation and refresh on `/admin/login` and `/order-confirmation` after deployment.

### Backend/API

- Repository root directory: `backend`
- Start command: `npm start` (the package script starts `src/server.js`)
- Entry file, if requested: `src/server.js`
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

1. Export a verified backup of the existing database and uploaded images.
2. Create a staging database from that backup (or an isolated copy) in Hostinger. Use a least-privilege application user.
3. Select the staging database and run the read-only `database/hostinger_preflight.sql`. It now checks the current feature columns and key indexes for orders, accounts, rewards, allergens, documents, menu, inventory, and opening hours. Resolve each `MISSING` result against the actual schema; some fields are expected to be missing before their numbered migration.
4. Confirm the legacy prerequisites before applying migration 001: `opening_hours` must have `day_key`, `open_time`, `close_time`, and `is_closed`; `customer_orders` and `customer_order_items` must already exist with the columns and types the migration chain expects. This repository still has no production-grade base schema for a clean database. `database/test-schema.sql` is only a disposable test fixture and must never be loaded into production.
5. Back up staging, then review and apply the numbered migrations in ascending order from `001_add_runtime_columns.sql` through `024_add_preferred_order_date.sql`, omitting no migration needed by the deployed features. Keep a written record of every applied filename and result; the scripts do not yet have a shared migration ledger. Several ALTER scripts are intentionally one-time and will fail if blindly rerun, so compare existing columns and indexes before each script instead of treating the full set as repeatable.
6. Review the data-changing migrations before execution: `002` sets the restaurant schedule; `005` groups historical orders into customer profiles by normalized phone; `008` remaps the legacy sesame code; `010`/`011` assign display numbers; `012`/`013`/`017` change bilingual menu text; `018` initializes reward settings; `023` upserts allergen names and symbol paths. Compare the resulting menu, allergen assignments, opening schedule, and customer counts with the owner-approved values on staging.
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
