# Local verification results

Build: successful React/Vite production bundle. Cloudflare local Worker, SQLite D1 and R2 emulator run successfully.

API integration suite (3 scenario tests, passed):
- Resume two-part upload after partial completion; reject incomplete finalization; compare SHA-256 of original and downloaded bytes, validate retry idempotency, actual ZIP64 output (unzip integrity check), receipt, manual deletion and cross-account access restrictions.
- 15 independent authenticated camera accounts simultaneously request 1 GB reservations. Only capacity-fitting requests are admitted; remaining requests return insufficient storage. Actual 9.5 GB limit remains intact. Reservations are simulated; no 15 GB of media is transferred.
- Upload 40 of 100 small files, then continue the remaining 60. Repeated first request returns existing file and 100 unique completed objects are visible. This is a simulated interruption between requests, not a radio-level field test.

UI integration: Chromium mobile emulation (390px; scroll width exactly 390px after correcting file-input overflow) and desktop passed: sign-in, file selection, incremental hash, real local upload, office inbox and receipt. Physical Android/iPhone tests are pending. See browser test script.

Unit tests (3 passed): multipart bounds and filename sanitization; PostgreSQL query translation; local verification that signed multipart URL includes exact Content-Length and expiry.

Not verified: actual external Supabase Auth/PostgreSQL and cloud R2/Hyperdrive integration, signed direct upload against a cloud account; device-kill and real low-RAM behaviour; real cellular outages; 5 GB physical transfer; 4+ GB desktop ZIP disk save; 7-day live cron expiry; push delivery when dashboard closed; provider billing and runtime limits. These are required pre-production acceptance gates, not claimed completed.
