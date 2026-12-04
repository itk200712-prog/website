# Encrypted Auth credential recovery — current update

- Original passwords/Base64 copies remain prohibited. Encrypted full ZIPs now additionally contain service-exported bcrypt hashes and original Auth IDs in `auth/ACCOUNTS-*.enc`, with a verified `auth/INDEX.json`. Auth packets are never added to unencrypted exports.
- Install the canonical `ENCRYPTED AUTH RECOVERY SETUP` block as owner. Its read-only SECURITY DEFINER RPC is executable only by service_role, not anon/authenticated. It does not change accounts/passwords.
- Auth export requires active root-superadmin (MFA AAL2 if enrolled) or exact server cron secret. Restore requires an active root-superadmin; cron cannot restore. Responses never return plaintext hashes or upstream credential errors.
- Confirmed Browser Import restores missing Auth accounts first through the server Admin API, using original ID/hash. It never overwrites/deletes/updates existing Auth accounts/passwords. Identity/email conflicts fail visibly. Existing target root/bootstrap identity conflicts must be reconciled by the owner; no silent ID remapping.
- Import is not transactional across Auth/storage/database: partial new-account creation can occur before a later failure. Retry is missing-only/idempotent. Keep safety backups. MFA-enabled missing accounts require separate owner-managed Auth/MFA recovery; do not silently remove MFA. Sessions, OAuth/provider settings, hosting/env are not restored.
- Supported recovery scope: application-profile email/password accounts with valid bcrypt hashes (cost 4–14). Missing/passwordless/unsupported credentials stop encrypted export instead of claiming a full password backup. Plain/legacy archives without packets retain their previous limits.

The following older hardening notes about separate Auth recovery are superseded for NEW encrypted ZIPs with these packets. Password privacy and other controls still apply.

# Security hardening — current behavior

- Profile passwords are never stored/displayed. The canonical `PASSWORD PRIVACY HARDENING` SQL block clears old copies and scrubs future writes, including legacy restores; it does not change Auth password hashes or delete accounts. Apply that block as database owner after a safety backup. Existing offsite backups may still contain passwords: restrict/delete or re-encrypt them and consider owner-approved password rotation.
- Auth refresh tokens persist only in HttpOnly/Secure (production)/SameSite=Lax server cookies. Legacy localStorage/JS-readable token copies are discarded, not silently trusted or migrated; users may need to sign in again. Browser REST/realtime access tokens exist only in memory. This is a hybrid SDK session: active XSS can still use/steal an in-memory access token, so it is NOT a complete HttpOnly-only BFF or proof of XSS immunity.
- `/api/auth/session` verifies same-origin POST requests. New app passwords require 12 characters and at most 72 UTF-8 bytes; existing passwords are accepted at sign-in. Configure the same minimum in Supabase Auth to protect direct public Auth API calls. Endpoint rate limits are process-local, not durable distributed abuse protection.
- Encrypted backups now seal the complete inner ZIP (SQL, source, registers, manifest, private/public media) under AES-GCM with PBKDF2. Outer ZIP exposes only `FULL-BACKUP.enc`. Import requires the password, authenticates ciphertext and verifies the inner manifest. Old plain/partially encrypted ZIPs remain supported; they do not gain confidentiality retroactively. Unencrypted exports remain an explicit option; handle them as sensitive.
- Password-based automatic Auth reconstruction from profile backups is removed. Fresh-target restores require a separate trusted Supabase Auth backup/provisioning with matching user IDs, or administrator reset/provisioning. Browser Import never creates Auth users or executes SQL. Keep an owner recovery method before restoring onto a fresh project.
- Admin MFA must be enrolled and tested with backup recovery factors by the account owner; this change does not silently require MFA and lock out existing administrators.
- Revoke the exposed GitHub token in GitHub Settings. Never reuse it for another push. Revocation cannot be claimed from this code change.

The older notes below are historical guidance; current code/live evidence takes precedence. Older password-display and partial-encryption descriptions are superseded above.

# 🔐 Security Policy — Panduwasnuwara New MPCS

මේ ලේඛනයේ තියෙන දේවල් **හැම අලුත් update එකකදීම රැකෙන්න ඕනේ**. `scripts/test.mts` එකේ
ඒවා අල්ලන **regression tests** තියෙනවා — ඒවා fail වුණොත් deploy කරන්න එපා.

## HTTP Security Headers (pentestnet report — 07 Nov 2026)

`next.config.ts` → `headers()` එකෙන් හැම route එකකටම set වේ.
**හැර `Content-Security-Policy` එකට** — ඒක `src/middleware.ts` එකේදී **හැම request එකකටම අලුත් nonce එකක්
සමඟ** හැදේ (එකම header එක දෙපැත්තෙන් යැව්වොත් browser එක headers දෙක intersect කරන නිසා nonce එක
reject වේ → **CSP එක next.config.ts එකට ආපහු දාන්න එපා**).

| Header | Value | තත්ත්වය |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'` · **`script-src 'self' 'nonce-…' 'strict-dynamic'`** (`unsafe-inline` **නෑ**) · `style-src 'self' 'unsafe-inline'` · `connect-src` Supabase විතරයි · `object-src 'none'` · `base-uri 'self'` · `frame-ancestors 'self'` | ✅ |
| `X-Frame-Options` | `SAMEORIGIN` | ✅ |
| `X-Content-Type-Options` | `nosniff` | ✅ |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | ✅ |
| `Permissions-Policy` | හැම feature එකක්ම `()` — `geolocation=(), microphone=(), camera=(), payment=(), usb=(), …` (`src/lib/permissions-policy.ts` → middleware). කිසිම origin එකකට (self ටත්) අවසර නෑ. **pentestnet warning එක false positive — පහළ බලන්න** | ✅ |
| `Cross-Origin-Opener-Policy` | `same-origin` | ✅ |
| `X-Powered-By` | **ඉවත්** (`poweredByHeader: false`) | ✅ |
| `Strict-Transport-Security` | Vercel auto (`max-age=63072000; includeSubDomains; preload`) | ✅ |

**රන්න එපා:** `default-src *`, `script-src 'unsafe-inline'`, `script-src 'unsafe-eval'` (production), `frame-ancestors *`,
`Permissions-Policy` එකේ `(self)` හෝ `*` (scan එකට ඒක "specific origin" නෙවෙයි).
`script-src` එකේ `'unsafe-inline'` දැම්මොත් pentest report එකේ **warning** එකක් එනවා වගේම nonce එකත්
නිෂ්ඵල වේ. Nonce එක `x-nonce` request header එකෙන් server components වලට ලැබේ.
`unsafe-eval` දාන්නේ development එකේදී විතරයි (`NODE_ENV !== "production"`).

## ⚠ pentestnet "permissions-policy" warning — false positive (සාක්ෂි සහිතව)

scan එකේ එන *"Privacy-sensitive feature 'X' is not restricted to specific origins"* note එක
**අපේ header එකේ වැරැද්දක් නෙවෙයි** — pentestnet ගේ parser එක header එකේ **පළවෙනි directive එක විතරයි**
කියවනවා. එකම header එකේ order එක විතරක් වෙනස් කරලා තමයි මේක ඔප්පු කළේ (production එකේම scan කරලා):

| Production header (එකම syntax, එකම values) | scan එකේ note වුණේ | "Pass" වුණේ |
|---|---|---|
| `camera=(…) first, microphone=(…) second, …` | geolocation, microphone, payment | **camera** (1st) |
| `geolocation=(…) first, microphone=(…) second, …` | camera, microphone, payment | **geolocation** (1st) |
| `geolocation=(), microphone=(), camera=(), …` | camera, microphone, payment | **geolocation** (1st) |

`()`, `(self)`, `("https://<site>")` — මේ **තුනම** එකම warning එක දුන්නා. ඒ කියන්නේ
feature එකේ value එක කියවන්නේ නෑ; header එකේ **පළමු එක විතරයි** කියවනවා.

තහවුරු කිරීමක්: **cloudflare.com** (`geolocation=(), camera=(), microphone=()`) ටත් එකම warning
එකම එනවා — note වෙන්නේ `camera, microphone, payment` (එයාගේ පළවෙනි එක `geolocation` නිසා ඒක pass).

**ඒ නිසා:** කවදාවත් මේ warning එක නිසා `*` දාන්න එපා. අපේ header එක spec-compliant (MDN/W3C) සහ
උපරිම ආරක්ෂිත (`()` = deny all). Pentestnet support එකට මේ වගුව යවන්න පුළුවන්; නැත්නම්
securityheaders.com / Mozilla Observatory වලින් cross-check කරන්න.

## Well-known files

- `/robots.txt` — `src/app/robots.ts` (admin/api/dashboard disallow, sitemap link)
- `/sitemap.xml` — `src/app/sitemap.ts`
- `/.well-known/security.txt` — RFC 9116 (`src/app/.well-known/security.txt/route.ts`)
- ⚠ මේවා middleware එකේ `ROOT_FILES` list එකේ තියෙන්න ඕනේ — නැත්නම් `/en/robots.txt` වලට redirect වෙලා pentest එකේ "Not found" වෙනවා.

## Secrets — කවදාවත් client bundle එකට යන්න එපා

- `supabase/schema.sql` **server-only** (`/api/backup/schema` — admin/superadmin හෝ cron secret)
- Seed/default passwords placeholders විතරයි
- `SUPABASE_SERVICE_ROLE_KEY`, Gemini key, `backup_secrets` — server පමණයි
- පරීක්ෂාව: `npm run build` → `grep -r "MPCS@\|Admin@123" .next/static` → **0** විය යුතුයි

## API routes

| Route | Auth |
|---|---|
| `POST /api/scheduled-backup` | `x-backup-secret` = `backup_secrets.backup_cron_secret` |
| `GET /api/backup/schema` | Bearer (admin/superadmin) **හෝ** `x-backup-secret` |
| `POST /api/admin-reset-password` | same-origin + rate-limit + Bearer + role checks (root superadmin පමණයි admin ගේ password) |
| `POST /api/baymax-ai` | origin check + rate-limit + server-side key |

## Data (RLS)

- `profiles`, `backup_secrets`, `backup_history`, `special_download_access`, `admin_activity_logs`,
  `messages`, `membership_applications`, `f28_members`, `fuel_stock` → anon අයට කියවන්න බෑ ✅
- `member_rows` / `system_settings` → public read (site එකේ list/settings) — NIC public පෙන්වන නිසා.
  අවශ්‍ය නම් column-level restriction එකක් දාන්න පුළුවන්.
- `register_counts()` → `security invoker` (RLS apply වේ) + `grant execute to anon, authenticated`

## Update කරද්දී run කරන්න

```bash
npm run gen:site-source     # snapshot
npx tsx scripts/test.mts    # 354 tests — security regression ඇතුළුව
npm run build               # tsc + lint + prerender
```

යම් test එකක් security එකට සම්බන්ධ නම් (`security:`, `backup:`, `counts:`, `excel import:`) — ඒක fix කරලාම deploy කරන්න.


## Repeatable backup security checks

- `npm run test:security`: isolated ZIP inventory/path/hash/size/encryption tests and mocked authorization tests for source/schema/coverage routes. Included in `npm test`. This is not a production penetration test.
- `npm run test:security:deps`: registry advisory audit for production dependencies; exits nonzero when advisories remain. Run separately from behavioral tests. Do not interpret passing behavior tests as a clean dependency audit.
- ZIP manifests must declare `database.sql` and every non-directory payload. Original and normalized entry paths must be safe. Modified/missing/undeclared files fail before restore payloads are read. Browser safety limits: 20,000 entries, 256 MiB per file, 1 GiB total declared/known expanded size. Large backups need a separately reviewed recovery path; do not silently bypass checks.
- SHA-256 manifests detect corruption but are not signed and do not prove origin. Only import backups you trust. Legacy ZIPs without manifests remain unverified. Browser Import never executes uploaded source or schema SQL.
- Dependency remediation: Next 15.5.29, Nodemailer 10.6.1, PostCSS 8.5.34 (including Next's transitive PostCSS via an explicit override), SheetJS 0.20.3 from its official HTTPS distribution, and postcss-selector-parser 6.1.6. The lockfile pins the SheetJS tarball integrity; do not revert to npm's old xlsx 0.18.5. Official install guidance: https://docs.sheetjs.com/docs/getting-started/installation/nodejs/ . Node.js 20+ is required by the upgraded mailer.
- After remediation both `npm audit` (including development dependencies) and `npm audit --omit=dev` report zero known findings at verification time. This is an advisory-database result, not proof that no vulnerabilities exist. Rerun before deployment. Real library regression tests cover Excel read/write and SMTP MIME generation without sending real mail.

## Opaque backup credentials and restore validation

- Never discover/fetch/rewrite media inside `backup_secrets`; a URL-shaped password is still a password. Export scans, preview media audit and import rewrites exclude this table while preserving every stored value. Credentials remain sensitive in intentionally unencrypted exports.
- The MEGA save form preserves entered password whitespace. After import, the backup form reloads persisted settings/credentials rather than offering stale pre-import values.
- Isolated regressions cover 100 distinct original password hashes through encrypted server export/import, idempotent retry, exact encrypted-ZIP secret/settings restoration and actual SMTP configuration loading without sends. These are not hosted GoTrue sign-in, MEGA credential validation or production restore tests.

## Private originals and individually archived SQL

- New manual register uploads preserve original spreadsheet bytes (32 MiB maximum) in private `register-originals`, with content-addressed keys and authenticated locators, never public URLs or long-lived signed tokens. Canonical policies allow admins only. Existing legacy uploads cannot gain missing bytes retroactively.
- Parse/preserve all chosen originals and check metadata columns before destructive replacement. Failed preparation can leave private unreferenced content-addressed objects; do not delete shared hashes automatically. Later register writes remain nontransactional.
- Export and restore validate original metadata against exact size/SHA-256 before restore uploads/deletions. Byte preservation does not prove file safety; never execute workbook macros or imported SQL.
- Separate SQL files in `sql/supabase/` are exact repository artifacts, not newly invented live database dumps. Keep combined schema canonical. External recovery inventory and empty environment template explicitly flag unavailable provider/env/DNS data; server environment secrets are not silently exposed.

## Standalone disaster recovery

- Public `recover-backup.mjs` contains no credentials and uses Node built-ins only. Save a trusted copy separately before losing access to the site. An encrypted archive cannot bootstrap a tool stored only inside itself.
- Validate ZIP local/central headers, CRC, paths, no symlinks, declared sizes and every manifest hash before materializing a new protected directory. No overwrite and no archived code/SQL execution. Auth packets stay encrypted; decrypted SQL output is sensitive. Hashes/CRC do not authenticate archive origin.
- Recovery tool tests include real full-archive and SQL crypto compatibility, wrong passwords, hash/CRC corruption, traversal/symlink/undeclared entries and overwrite refusal. Missing manifests fail closed in this standalone tool; legacy browser import remains separately reviewed.
- Source reconstruction does not restore provider credentials/infrastructure or silently reconcile bootstrap/root identity conflicts. Dependencies require a registry or separately retained cache after source review.

## Signed member login window and Hub CSP

Ordinary members receive an HttpOnly HMAC-SHA256 `mpcs_member_window` cookie bound to the verified user ID and original login time. It expires at six hours without sliding on refresh; roles are read from `profiles`, never trusted from the request. Only exact admin/superadmin roles are exempt, and profile-lookup failure denies session issuance. Use a stable server-only `MEMBER_SESSION_SIGNING_KEY` or the service-role fallback. Missing legacy windows require sign-in. Rotation logs members out; it is not a password reset.

The browser keeps only an in-memory deadline, uses monotonic timing and never extends a known same-login deadline. Browser suspension can delay the visual sign-out until resume; database authorization does not depend on that timer.

Canonical `supabase/schema.sql` now adds an owner-run absolute member policy. `member_session_is_active()` uses the verified `session_id` and `auth.sessions.created_at`, not refreshed `iat` or editable metadata. Restrictive authenticated policies cover existing RLS-enabled public tables and private Storage; a PostgREST pre-request guard also covers SECURITY DEFINER RPCs. The Auth-only `member_access_token_hook` caps member JWT `exp` at the original session start + six hours and supplies a signed deadline claim. Staff remain exempt. The application refuses member login if those required signed claims are absent. The installer refuses to overwrite an existing different pre-request hook; the owner must compose it first. New tables must enable RLS and rerun/review the canonical installer.

**Not activated by Git deployment:** the owner must review/apply canonical SQL and enable the Custom Access Token hook in hosted Auth. Test initial login and refresh against the real provider before acceptance; local PGlite cannot prove provider hook timing or a live Realtime connection closing. Drain/re-authenticate legacy member sessions and allow old issuer tokens to expire before declaring rollout complete. Existing public media/anonymous pages and already downloaded bytes are not revocable private sessions.

Service-role review: member Gazette requests first perform an Auth check and user-JWT RPC authorization before any service-role PDF fetch; expiry rejection must stop GET/HEAD, iframe-cookie and session-exchange paths. Backup/source/Auth-recovery/password-reset/admin mail APIs require verified staff/root or the private worker secret, not merely any valid JWT. Public chatbot/contact/presence behavior intentionally remains anonymous. The only application `createSignedUrl` call is in admin restore; canonical private Gazette/register bucket SELECT policies require staff, so ordinary members cannot mint private signed URLs. Public site-images are intentionally public. Other owner-created buckets/policies, previously distributed private signed URLs and future private broadcast channels require a separate provider inventory; a public download cannot be recalled.

Hub inline scripts receive the middleware per-request nonce; invalid/missing nonce fails closed, and response caching is disabled. No script unsafe-inline exception was added. Uploaded Hub URLs remain as supplied; absent social URLs remain inactive rather than guessed.

Admin translations are explicit dictionaries; unknown/private records are not transmitted to a translation service or rewritten by DOM observers. All current Admin/shared visible JSX and inventoried literal/template controls use the locale layer, including help, confirmations and backup progress. Static coverage and runtime tests do not prove every external/provider error or every CRUD state has been visually reviewed. Technical code, filenames, brands and authored private records intentionally remain unchanged.

## Bot observability and public grounding

The new anonymous usage endpoint requires same-origin POST, a signed HttpOnly presence cookie, bounded metadata, UUID message IDs and an instance-local hashed-IP request limiter. It never accepts arbitrary table names, SQL, URLs, key labels or message text. Public clients cannot write analytics tables directly. Authenticated dashboard access verifies the current active role/section before service-role reads; key changes require active superadmin. No raw key is returned by the new endpoint. Summary execution is service-role-only and the tables have RLS with section-scoped read/root restore policies.

Public website evidence is fetched only from configured Supabase anon REST paths with a strict source/column allowlist and active/published filters, never user URLs or private records. Evidence is bounded, stripped of HTML/control characters and explicitly treated as untrusted data, not instructions. No model tools can execute SQL/code or change accounts. Provider analytics capture actual status and optional usage metadata without storing prompts/keys. Missing/failed telemetry can undercount activity; these metrics are not authoritative billing. Presence is approximate and expires; restore never revives archived users as live sessions. Owner-approved retention and actual hosted provider checks remain operational responsibilities.

## Section-scoped sidebar notification metadata

`admin_sidebar_notifications` executes only for an active admin/superadmin and returns counts/latest timestamps for permitted sections, never record contents. The API uses the caller's JWT (not service-role escalation), fixed RPC path, bounded timeouts and private/no-store responses. Anonymous/member/disabled profiles fail closed. Gallery review metadata is protected on insert/update so public submissions cannot mark themselves reviewed; the review RPC requires an active Gallery admin. `admin_sidebar_signals` publishes only section/revision/time with section-scoped RLS; private message/application/chat tables are not newly published for this feature. Only active superadmins may restore signal metadata. No user data is embedded in badge titles or Realtime payloads.

## Admin mutation audit and workflow metadata

The canonical `ADMIN CHANGE AUDIT` installer uses statement-level transition tables and SECURITY DEFINER functions with empty search paths. Committed admin table/storage statements record counts, table and operation only; generated actor identity is read from the database, not request metadata. Service-role workers are labelled separately. The log table is excluded to prevent recursion, and high-volume public telemetry/signals are not audited as admin edits. Trigger failures abort the associated DB statement rather than silently dropping a committed mutation's audit. Workflows/Auth/provider operations spanning multiple services are not transactional with this log and expose a safe `auditRecorded` flag where applicable.

`record_admin_activity` is active-admin-only and discards all unknown fields, accepting only bounded uppercase action identifiers, known outcome labels and numeric counts. Legacy free-form client detail strings are no longer persisted, removing password/API key/private-record leakage through shared mutation summaries. Ordinary admins cannot directly insert forged logs or update prior logs; active superadmins retain explicit restore/update and deletion powers. Logs are not tamper-proof against the database owner/root admin or trusted uploaded history. The backup restore engine merges activity IDs and never deletes target history as a restore side effect. No external audit/compliance guarantee is made; use provider audit exports for events outside application paths.

Backup Status filenames remain private in session memory and are rendered as escaped text, never uploaded as audit metadata. Prototype-like object keys in untrusted archives are not inherited as display-name mappings. Exact storage readback verification is opt-in for manual import; network/permission/hash errors do not produce success ticks or permit subsequent database deletion. This readback is evidence of bytes at that time, not a cross-service transaction, permanent durability guarantee or deployment of archived source/schema files. Missing original workbook SQL is repaired only by owner-reviewed additive setup; importer safety checks are not bypassed.

Dated Backup Status stores private filenames/statuses (never bytes or credentials) in `backup_file_runs` under active-superadmin RLS. The bounded metadata RPC derives actor/time server-side, strips unknown file fields and accepts only known phases/kinds/states. A revision guard prevents stale progress from replacing terminal results; callers cannot mutate another actor's operation through this RPC. Service workers are labelled separately. Direct active-root writes remain available for trusted merge restore, not an immutable audit guarantee. This history is not scanned as media or rewritten into new storage URLs, and never accompanies an encrypted backup in plaintext. Records cannot prove today's remote-file availability, provider deployment or actions before installation. User-visible persistence failures must not turn live progress into claimed durable history.

Current-file verification uses authenticated SDK downloads to the configured Supabase project, never arbitrary URLs from archive/history metadata. Bucket/object targets reject URL, traversal, query/hash and unsafe paths. Per-file expectations contain only bounded size and SHA-256 (allowlisted by SQL), not bytes, signed URLs or secrets. Unknown/legacy evidence, changed data and denied reads cannot create a current green check. Choosing a date/read-only archive is not a restore. Server-derived keyset cursors cover tied timestamps without exposing file JSON in date lists; only active superadmins may enumerate them. Saved archive history is trusted-owner data, not an externally signed ledger; matching current bytes does not establish past causation or exact database row equivalence.
