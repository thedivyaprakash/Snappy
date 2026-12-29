# Snappy - original-quality media transfer PWA

A private field-to-office media transfer application built from the Media Transfer PWA Project Report. **Local pilot implementation, not deployed.** Cloud credentials, physical-device testing, actual R2 signing and production runtime validation are remaining release gates.

## 1. Run locally

Requirements: Node.js 22+ (tested with 24), npm and a terminal. No paid account or cloud credentials needed for the local emulator.

```sh
npm ci
npm run build
npm run db:local
npm run preview
```

Open http://localhost:8787. Wrangler simulates R2 and the database on disk. This is not a public website.

Local-only demo credentials:

| Role | User ID | Password |
|---|---|---|
| Office administrator | admin | LocalAdmin-2026! |
| Cameraman | camera01 | LocalCamera-2026! |

Set `LOCAL_ADMIN_PASSWORD` and `LOCAL_CAMERA_PASSWORD` in `.dev.vars` before first login to use other local passwords. These demo credentials are not production authentication. To reset a disposable local environment, stop Wrangler and remove its local .wrangler state directory (deletes test media and data).

For frontend hot reload, run `npm run dev` in a second terminal while Wrangler runs. The Vite proxy points to port 8787. Test installability using the production build served by Wrangler; app shell caching is deliberately not active in Vite dev mode.

## 2. Implemented

- React/Vite/Tailwind PWA, mobile layout, install manifest and shell-only service worker.
- Individual user ID/password, role-scoped access, session cookies, login throttling, account creation, reset and revoke.
- Select multiple files and select/deselect all within the queue; event metadata, prioritisation and original filenames.
- 8 MiB fixed-size binary multipart transfer directly to R2 in production. No encoding, media compression or video splitting. Local R2 emulator uses a same-origin chunk endpoint.
- IndexedDB queue state plus authoritative database part receipts. Restore after reload; source files may require reselection and full hash validation. Already completed parts are skipped.
- Bounded concurrency (1–2 files), retries with backoff, progress/speed/ETA, pause/resume/cancel, photo-first, optional Wi-Fi gating where detectable, optional screen wake lock.
- Hash files incrementally in a dedicated Worker (4 MiB reads); SHA-256 metadata and exact size checks. Verify originals when saving desktop ZIP directly to disk.
- Atomic global storage reservations, 9.5 GB real-time cap, 80/90% warnings, usage estimate limits, stale multipart aborts, hourly expiry cleanup, 7-day retention, manual confirmation and deletion.
- Office inbox, filters, file preview, individual download, one-click ZIP, receipt acknowledgement, activity log, periodic refresh and in-app alerts.
- Desktop Chromium ZIP via File System Access and streaming ZIP64; local fallback uses streaming server ZIP. Production server ZIP is disabled until performance and quota checks pass. No full-archive buffering.
- Supabase Auth and PostgreSQL via Cloudflare Hyperdrive for production; D1 and local PBKDF2 demo auth for emulator only. PostgreSQL reservations acquire a transactional advisory lock before capacity checks.
- Custom upload scheduler instead of Uppy, for tighter control over persistent checkpoints, memory and original-file reselection. No alternate media processing.

## 3. Verification

Start the local emulator first, then run `npm test` against it. Use a disposable database, not the production service; tests create accounts and media.

```sh
npm test
npx playwright install chromium
node tests/ui-smoke.cjs
```

The test suite includes byte-level SHA-256 comparison, missing part rejection, retry idempotency, cross-user access denial, ZIP integrity, acknowledgement, delete authorization, session revocation, concurrent reservation cap and 40/100 partial delivery continuation. Browser smoke checks mobile upload and desktop receipt.

See TEST_RESULTS.md for actual observed results. Real-device PWA termination, iOS file reselection, low-RAM phones, 5 GB uploads, 4+ GB ZIP disk saves and extended weak-network testing remain mandatory before replacing WhatsApp.

## 4. Production preparation (not executed)

Production should use the supplied `wrangler.production.example.jsonc` (copy to a new production config; do not deploy the local config). Replace all placeholders. This artifact does not contain real cloud secrets, a live endpoint or an active deployment.

1. Create Supabase project; apply `supabase/0001_initial.sql`. Set up Cloudflare Hyperdrive using a restricted server-only PostgreSQL role with access to the application tables and sequences; keep anon/authenticated table access revoked. Set appropriate database TLS configuration. Create initial admin with `scripts/bootstrap-admin.mjs` using environment variables SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DATABASE_URL, AUTH_EMAIL_DOMAIN, ADMIN_ID, ADMIN_NAME, ADMIN_PASSWORD. Choose a private internal auth domain and disable public self-signup. Admin script must run only against the intended project.
2. Create private R2 Standard bucket and scoped S3 credentials. Apply CORS only for the production app origin (see config example), allow PUT/GET, expose ETag. Configure lifecycle abort and expiry backstop. Test actual signed Content-Length and ETag handling on all browsers. Set Worker secrets SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY; configure R2_ACCOUNT_ID, R2_BUCKET_NAME, SUPABASE_URL, AUTH_EMAIL_DOMAIN and Hyperdrive ID. Never put secrets into frontend variables or Git.
3. After approval, commit/push and configure Cloudflare deployment with the production config. Keep production server ZIP disabled unless proven safe under free Worker CPU allowance. Use desktop Chromium for streaming local disk ZIP. Confirm production Worker and Supabase pricing/limits; Hyperdrive and network execution may incur cost or hit limits. Measure all provider counters, do not rely only on the app counter. Treat the source repository as private, and run all production acceptance tests on real phones.

## Remaining constraints

- No absolute guarantee against app crashes or background suspensions. A terminated PWA may require reopening and original source reselection. Keep phone originals until receipt confirmation.
- The app counts approximate operation attempts, not provider billing; signed URLs may be retried and other bucket use is outside the app. No provider-side zero-cost guarantee.
- Browser push via VAPID/background subscription is not configured; periodic in-app delivery notifications work while the dashboard is open. Optional native-app background transfer and true push are later enhancements.
- Wi-Fi-only requires Network Information API exposing Wi-Fi; unsupported browsers conservatively pause this mode. Wake lock only works where supported and visible.
- 7-day automatic deletion can expire unacknowledged files; an expiry indicator is shown and undownloaded media is visible. Staff should copy files promptly; original phone files are never automatically removed.
- All production external integration remains unverified until credentials are supplied. Data integrity for individually downloaded files can be checked using the SHA-256 stored in the server record. A download click does not prove a successful save.
- Office should retain WhatsApp as backup during pilot. Start with 4–5 users, expand only after acceptance tests.


## Password-free pilot deployment

The public test workspace defaults to 500 MB in unconfigured environments. The explicitly configured Snappy pilot allows up to 9.5 GB of shared storage for capacity testing; use only non-sensitive sample media. The server enforces the global safety cap and operation limits, but these are not a guarantee against provider charges. Restore authentication before real team use. The live limit is reported by the storage API and displayed dynamically; changing the pilot cap requires a deployment. The pilot streams 8 MiB upload parts and original downloads through the private R2 Worker binding, bypassing S3 signing credentials and the Vercel proxy for media bytes. Only the approved Vercel origin is allowed cross-origin access to pilot media endpoints. Existing aborted uploads can be resumed by reselecting originals, or cancelled using **Cancel selected** to release reservations. Completed media still expires after seven days.

GitHub Actions tests the authenticated local emulator and the password-free pilot separately. On main, deployment uses `wrangler.pilot.jsonc` only when repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are configured. Keep the token scoped to deploying the existing Worker; never commit credentials. If secrets are absent, the deployment step reports that it was skipped. Vercel handles frontend deployment separately. Production acceptance requires testing the live Worker and actual devices after deployment.

### Simplified upload workflow

The test workspace opens on Upload. Select **Add files**, optionally enter notes or an event name, then choose **Start / resume**. A blank event is stored as `General upload`, and the date defaults to today. Transfer settings are collapsed; mobile navigation keeps Upload, Files and Overview accessible. The binding-backed transport returns a direct chunk base URL when an upload is created or resumed, avoiding redundant signing calls. The client uses one active file on detected slow/data-saving connections and up to two on other connections, falling back to one on errors; SHA-256 verification and 8 MiB multipart boundaries are retained. Actual throughput still depends on the device and connection. Use non-sensitive media while login is disabled.
