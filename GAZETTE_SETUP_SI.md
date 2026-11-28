# Gazette Library — Setup සහ භාවිතය

## ඇතුළත් දේ

- Public **`/gazettes`** (සහ `/si/gazettes`, `/en/gazettes`): title cards, issue date, language, PDF size, Sinhala/English keyword search, year/language filters සහ pagination.
- **`/gazettes/[id]`**: same-origin embedded PDF reader, wider viewer, open-in-new-tab සහ download. Browser එකේ embedded PDFs support නැත්නම් Open PDF / Download fallback භාවිත කරන්න.
- Home page එකේ recent publications section එකක්; desktop/mobile header සහ footer links.
- **Admin → Gazettes & Usage** හෝ **System Settings → Manage Gazettes**: title + PDF upload, description, issue date, language, publish/draft, metadata edit, PDF replacement සහ private preview.
- Total document opens / download requests, per-document counts සහ 14-day chart; 30-day totals. Manual refresh + 60-second refresh.

## එක්වරක් අවශ්‍ය SQL update

Existing production site එකට **GAZETTE-INSTALL.sql** පමණක් Supabase → SQL Editor තුළ database owner ලෙස Run කරන්න. Admin Gazette page එකේ setup error card එකෙන්ද **Download SQL setup** ලබාගත හැක. SQL එකට token/password paste කරන්න එපා.

මෙම update එක canonical **`supabase/schema.sql`** හි `GAZETTE LIBRARY MIGRATION START/END` කොටසමයි. අලුත් project එකකට full `schema.sql` run කළා නම් නැවත වෙනම gazette migration අවශ්‍ය නැහැ. Repository එකට අමතර SQL fragments/README.md එකතු කර නැහැ. SQL re-run කිරීම idempotent වන අතර existing member/voter/news/gallery data මකන්නේ නැහැ.

**පරණ Gazette SQL එක දැනටමත් run කර තිබුණත් මෙම අලුත් version 2 update එක නැවත run කරන්න.** Backup restore සඳහා අවශ්‍ය superadmin-only table DML සහ existing private PDF overwrite policy මෙයට ඇතුළත්ය.

Migration එකෙන් `gazettes`, `gazette_events`, private `gazettes` bucket, role/section-based RLS, deduplicated usage functions සහ `gazette_schema_version` marker එක සකස් කරයි. PDF limit එක **25 MiB (26,214,400 bytes)**. Upload එක browser එකෙන් authenticated Storage SDK එකට සෘජුව යන නිසා Next/Vercel request-body upload limit එකට යටත් නොවේ. Save කරන server එක actual storage size සහ PDF header එක නැවත පරීක්ෂා කරයි.

Server එකට existing **SUPABASE_SERVICE_ROLE_KEY**, NEXT_PUBLIC_SUPABASE_URL සහ NEXT_PUBLIC_SUPABASE_ANON_KEY අවශ්‍යයි. Service key එක client/browser එකට නොයයි. Optional `GAZETTE_ANALYTICS_SECRET` දාන්නේ නම් දිග random secret එකක් server env එකේ පමණක් තබන්න; නැති නම් existing service key එකෙන් domain-separated HMAC භාවිත වේ.

## Permissions සහ publishing

- Active superadmin ට Gazette management ඇත. Active admin කෙනෙකුට sections list එකෙන් **gazettes** grant කළ යුතුය; existing empty sections/all-sections behavior පවත්වා ඇත.
- Public users ට published records පමණක් පෙනේ. Draft originals private storage තුළයි; anonymous storage reads නැහැ.
- Admin preview URL එක විනාඩි 5කට පමණක් වලංගු signed URL එකකි. Public metrics එකට admin previews එකතු නොවේ.
- Gazette record deletion superadmin-only. එය එම gazette usage records සමඟ මකා public access වහාම නවතයි; private original PDF එක recovery සඳහා Storage හි පවතී. PDF replacement එකෙන් පෙර original එකද private ලෙස පවතී. අනෙකුත් tables මකන්නේ නැහැ.
- PDF replace කළත් එකම document ID එකේ usage totals/history පවතී; අලුත් independent publication එකකට Upload Gazette භාවිත කරන්න.

## Usage ගණනේ අර්ථය

- Count එක එක් browser session + gazette + action + UTC day එකකට වරක් පමණි. Native viewer byte-range fetches / refreshes නිසා double-count නොවේ.
- Opens = public PDF response served. Downloads = successful download-mode PDF response requested. මේවා **unique people, සම්පූර්ණයෙන් කියවූ වාර හෝ file එක device එකේ save කළ බව** තහවුරු කිරීමක් නොවේ.
- Raw IP addresses, emails හෝ raw visitor cookie IDs usage table එකේ ගබඩා නොවේ. Server-signed HttpOnly, SameSite=Lax cookie එක දින 30ක් browser එකේ පවතී; database dedupe key එක HMAC hash එකකි.
- Cookie clear කිරීම, වෙනත් browser/device භාවිතය හෝ automated requests ගණනට බලපායි. මෙය fraud-proof identity analytics පද්ධතියක් නොවේ.
- Usage database තාවකාලිකව unavailable වුවත් PDF access නවත්වන්නේ නැහැ; response header එක analytics unavailable බව සලකුණු කරයි. Admin data unavailable නම් zero/healthy totals ලෙස පෙන්වන්නේ නැහැ.

## Backup / restore

- Canonical catalog එකේ tables 31ක්: Gazette metadata, counters සහ usage historyත් ඇතුළත්ය.
- Referenced private PDFs `file_url` මගින් existing full-media capture එකට ඇතුළත් වේ. Restore එකේ `gazettes` bucket එකේ original paths වෙත bytes යයි; public bucket එකක් බවට පත් කරන්නේ නැහැ.
- Encrypted full backups තුළ PDFs SQL payload සහ encrypted-media package එකේ encrypted ලෙස පවතී. Images-only preview එක PDF thumbnails ලෙස නොපෙන්වන නිසා PDF නැති බව එයින් නිගමනය කරන්න එපා; manifest/media file hashes සහ restored Gazette reader භාවිත කර පරීක්ෂා කරන්න.
- SQL update apply කිරීමට පෙර existing hourly backups නොනවතින ලෙස: feature marker නැති අතර අලුත් tables දෙකම explicitly absent නම් පමණක් `uninstalledFeatures: ["gazettes"]` ලෙස manifest එකේ සටහන් කර core backup දිගටම සාදයි. Gazette records export කළ බව කියන්නේ නැහැ. Partial migration, permission failure හෝ marker තිබියදී unreadable tables නම් තවමත් full backup fail වේ.
- Export/import දෙකේම Gazette `storage_path`, private PDF bytes, actual byte size සහ PDF header ගැළපීම පරීක්ෂා කරයි. Missing/corrupt PDF හෝ වැරදි size/path එකක් තිබේ නම් upload/deletion කිරීමට පෙර import නවතී. සාමාන්‍ය සහ encrypted ZIP → import → re-export round-trip tests ඇත.
- Restore permission preflight එක active superadmin සහ version 2 SQL function එක තහවුරු කරන්නේ files upload/table deletion කිරීමට පෙරයි. Section admins/public/blocked superadmins ට direct restore/usage forgery/PDF overwrite අවසර නැත.
- Restore කළ Gazette metadata එකේ short-lived signed URL වෙනුවට target project එකේ durable authenticated locator එක තබයි. එය public link එකක් නොවේ; reader තවමත් server authorization යටතේ `storage_path` stream කරයි. Media verification/report එකේ **Gazette PDFs** වෙනම ගණනක් ඇත.
- Full restore එක database + Storage අතර atomic transaction එකක් නොවේ. Preflight පසු network/database failure එකක් වුවහොත් partial changes සිදුවිය හැක; failure report බලන්න සහ ආරක්ෂිත backup copy එකක් තබන්න. Version 2 target SQL ස්වයංක්‍රීයව apply නොවේ.
- Private bucket එක restore කිරීමට පෙර canonical SQL/migration එක run කර තිබිය යුතුය. Browser Import එක extensions/policies/schema ස්වයංක්‍රීයව apply නොකරයි.

## Validation සීමා

Automated tests: validation, real embedded PostgreSQL RLS/usage/idempotency, mocked API/storage upload-finalization and PDF streaming, byte ranges, signed-cookie dedupe, private PDF export/import හා existing regression suites. Browser checks: search/filter/pagination, reader/download, admin upload/edit/publish/draft/delete සහ mobile/desktop overflow. Browser/API storage fixtures **production writes හෝ live admin upload තහවුරු කිරීමක් නොවේ**. Production migration, real upload, public read/download සහ usage increment එක deploy පසු smoke-test කළ යුතුය.
