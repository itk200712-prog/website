# Site නැතිව offline recovery — වත්මන් update

- සැබෑ extracted-source build rehearsal එකෙන් `/hub` සඳහා අවශ්‍ය `hub.html` සහ source SVG assets snapshot එකෙන් අඩුවූ බව හමු විය. Source discovery එක HTML/SVG සඳහා පුළුල් කර actual archive byte-comparison regression එක් කළා. පැරණි ZIP වලට එම files පසුකාලීනව එකතු නොවේ; අලුත් backup අවශ්‍යයි.

- `public/recovery/recover-backup.mjs` Node.js 20+ built-ins පමණක් භාවිත කරන standalone tool එකකි. Backup/password සමඟ **වෙනම පිටපතක්** කලින් තබාගන්න. Admin Backup පිටුවේ download link ඇත. Encrypted ZIP එකේ ඇතුළේ ඇති පිටපත පමණක් මුලින් decrypt කිරීමට ප්‍රමාණවත් නොවේ.
- පැරණි site/API/npm නොමැතිවත් whole ZIP AES-GCM/PBKDF2 decrypt කර central/local ZIP headers, CRC, paths, symlinks, expanded sizes සහ manifest hashes validate කරයි. Required source/schema files නැත්නම් නවත්වයි.
- Empty/new destination එකකට පමණක් `project/`, `archive/`, `DATABASE-REVIEW.sql`, `RECOVERY-STATUS.json` ලියයි. සියලු files verify කිරීම සහ SQL decryption පසු පමණක් writes ආරම්භ කරයි. Existing project overwrite නොකරයි. Auth packets encrypted ලෙසම පවතී.
- Tool එක SQL/JS/npm/shell execute හෝ provider API call නොකරයි. Output private decrypted data නිසා folder ආරක්ෂා කරන්න. Trusted source review පසු dependency install/build/deploy owner කරයි.
- Backup එකේ `recovery/START-HERE-SI.txt`, `RESTORABILITY.json` සහ exact tool copy එක ඇත. Restorability JSON එක provider recovery complete යැයි නොකියයි; owner access/env/root/MFA/timer අවශ්‍යතා පැහැදිලි කරයි.
- Source project reconstruction සහ managed data import වෙනම පරීක්ෂා වේ. මේවා live production disaster recovery rehearsal එකකට සමාන නොවේ. Hosting/provider/DNS/account access, missing legacy workbook bytes සහ root/bootstrap conflicts code එකෙන් මවා විසඳිය නොහැක.

# මුල් Excel files සහ වෙන වෙනම SQL — වත්මන් update

- ✅ නව manual member/voter imports සඳහා මුල් XLSX/XLS/XLSM/CSV bytes private `register-originals` bucket එකේ තබයි. `data_files` හි original filename, authenticated locator, size සහ SHA-256 ගබඩා වේ. 32 MiB/file සීමාව ඇත. මුල් bytes නොවෙනස් නිසා formatting/formulas/වෙනත් sheets වැනි workbook content එම bytes තුළම පවතී; backup එක macros execute නොකරයි.
- ✅ සියලු තෝරාගත් files parse/preserve කර target columns check කිරීමෙන් පසුව පමණක් replace/delete ආරම්භ කරයි. Failed preparation එකක private orphan object ඉතිරි විය හැක; shared content-addressed objects ස්වයංක්‍රීයව delete නොකරයි. Import එක තවම transaction එකක් නොවේ.
- ✅ Original metadata ඇති files actual bytes/hash සමඟ export/import preflight එකේ validate වේ. Missing/corrupt original එකක් තිබේ නම් backup/restore error වේ; legacy metadata-only uploads තවම support වේ. Target bucket/schema owner install කළ යුතුයි.
- ✅ ZIP එකේ `sql/supabase/schema.sql` සහ එක් එක් supplemental repository SQL source වෙන වෙනම exact content/hash සමඟ ඇත. Root `schema.sql` combined එකත් පවතී. Owner review කර combined හෝ individual ක්‍රමයෙන් එකක් තෝරන්න; දෙකම නැවත run නොකරන්න. Browser Import SQL auto-run නොකරයි.
- ✅ `recovery/EXTERNAL-SERVICES.json`, `MANUAL-SETUP-SI.txt`, `ENVIRONMENT-TEMPLATE.txt` ඇතුළත්. Template එක හිස්; actual hosting env/DNS/provider account configuration export කළා යැයි නොසලකන්න. ලබාගත නොහැකි දේ item-by-item flag වේ.
- ⚠ කලින් upload කර මුල් bytes ගබඩා නොකළ Excel files මවාගත නොහැක. ඒ originals නැවත manual upload කළ යුතුයි. පහත පැරණි original-workbook සීමා එම legacy uploads සඳහා පමණි.
- ⚠ Canonical schema හි PRIVATE REGISTER ORIGINALS columns/bucket/policies install කර code deploy කර අලුත් encrypted backup එකක් ගන්න. මෙය තවම local වෙනසක් පමණයි.

# Users 100 / MEGA / settings අමතර පරීක්ෂාව — 2026-10-18

පහත ප්‍රතිඵල isolated synthetic fixtures සඳහාය; production restore හෝ real MEGA/SMTP login පරීක්ෂාවක් නොවේ.

- ✅ වෙනස් passwords 100ක් සහිත missing users 100ක් encrypted export → server restore endpoint → bcrypt verification හරහා පරීක්ෂා කළා. පැරණි password 100/100 ගැළපුණා; වැරදි password ප්‍රතික්ෂේප වුණා. නැවත import කිරීමේදී accounts 100ම preserve වුණා.
- ✅ Existing account එකක newer password preserve වන බවත් backup-era password එයට නැවත බලෙන් නොයොදන බවත් වෙනම test ඇත. එබැවින් සියලුම 100ට සෑම අවස්ථාවකම old password login ලැබෙන බවට unconditional guarantee නැත.
- ✅ `backup_secrets` අගයන් URL/JSON/inline image ලෙස පෙනුණත් opaque ලෙස තබයි: secret නිසා remote fetch, media rewrite හෝ audit exposure නොවේ. Existing target-only secret keys මකා නොදමයි.
- ✅ Actual encrypted full ZIP import පසු MEGA email/password, SMTP fields, cron/encryption/import/download secrets සහ unknown future secret values exact ලෙස සැසඳුණා. Quotes, Sinhala, newlines, URL-like values සහ MEGA password outer whitespace ඇතුළත්ය.
- ✅ Restored values actual SMTP loader හරහාත් server-used schedule credential parser හරහාත් කියවූවා; සැබෑ SMTP mail හෝ MEGA connection නැත.
- ✅ Hourly interval, 350-copy retention, destination toggles, folder සහ Encryption ON schedule settings round-trip වුණා. මෙය database timer install හෝ සැබෑ පැයකට වරක් execution තහවුරුවක් නොවේ.
- ✅ MEGA password save කිරීමේදී surrounding whitespace ඉවත් වීම නිවැරදි කළා. Import පසු Backup page එක saved credentials/schedule නැවත load කරයි.
- ✅ Media suite එක actual ZIP decrypt/import/re-export, bytes/hash සහ values පරීක්ෂා කරයි: Board/bot/template images, Gazette/private PDFs, registers, typed arrays, relationships සහ generated table catalog.

## තවම වෙනම අවශ්‍ය දේ

- ⚠ මෙම update එකට පෙර upload කළ Excel workbook bytes app එක ගබඩා කර නැති නිසා byte-identical originals/macros/formatting restore කළ නොහැක. Stored register rows, metadata හා generated XLSX/CSV extracts පමණක් recover කළ හැක. මුල් uploads වෙනම රැකගන්න.
- ⚠ Owner SQL, matching deployed code, target schema/storage policies, root/bootstrap access, environment keys සහ fresh-project timer install/host configuration වෙනම අවශ්‍යයි. Browser Import uploaded SQL/code ක්‍රියාත්මක නොකරයි.
- ⚠ MEGA account password value restore වීම, provider එක account එක පිළිගන්නා බවට guarantee එකක් නොවේ: account validity/MFA/provider restrictions පවතී. Unconfirmed/banned/MFA/passwordless/provider users සඳහා සාමාන්‍ය password login කොන්දේසි වෙනස් වේ.
- ⚠ Restore cross-service transaction එකක් නොවේ. Safety backup අවශ්‍යය. Runtime lock/outbox/history rows restore වුවත් ඒවා live running job එකක් හෝ delivered notification එකක් නැවත ඇති කරන්නේ නැත; schedule/outbox review කරන්න.
- ⚠ මේ වෙනස්කම් local පමණයි; push/deploy/production owner SQL හෝ production data changes කර නැත.

# අලුත් Auth/password backup සහ restore

- Encryption ON full ZIP එකේ original Auth IDs + bcrypt password hashes `auth/ACCOUNTS-*.enc` ලෙසද, ID/index එක `auth/INDEX.json` ලෙසද ඇතුළත් වේ. මුළු ZIP එකත් encrypt වේ. Plaintext/Base64 password copies තවම තහනම්.
- Database owner විසින් canonical `ENCRYPTED AUTH RECOVERY SETUP` SQL block එක run කළ යුතුයි. Hash-read RPC එක service_role සඳහා පමණයි.
- Root superadmin ලෙස Admin Import කර profiles තෝරා confirm කළ විට **නැති Auth accounts පමණක්** original ID/hash සමඟ මුලින් සාදයි. පවතින accounts/passwords overwrite/delete නොකරයි. Hash සහ original password අතර සම්බන්ධය එලෙසම තිබෙන නිසා supported recovered accounts සඳහා පරණ password භාවිත කළ හැක; confirmation/ban restrictions තවම බලපායි.
- Conflicting IDs/emails, missing hashes/unsupported algorithms තිබේ නම් error පෙන්වයි. Fresh target root/bootstrap identity conflicts owner විසින් විසඳිය යුතුයි. Missing MFA-enabled users සඳහා වෙනම owner-managed Auth/MFA recovery අවශ්‍යයි; MFA අහෝසි කර account සෑදෙන්නේ නැත.
- Plain/පැරණි backups වලට නව hashes ස්වයංක්‍රීයව එකතු නොවේ. SQL uploaded code Browser Import එකෙන් run නොවේ; Auth recovery එක verified server Admin API එක හරහා පමණි. Sessions/provider/hosting settings restore නොවේ.
- 500 users බැගින් encrypted export packets සහ 20 users බැගින් restore requests; repeat import idempotent. Auth/storage/data across-service transaction නොවන නිසා අසාර්ථක restore එකක partial new accounts ඉතිරි විය හැක; safety backup තබා error review කර retry කරන්න.

පහළ older notes වල වෙනම Auth recovery අවශ්‍ය බව සඳහන් කොටස් packet නොමැති plain/legacy backups සඳහා තවම අදාළයි.

# ආරක්ෂක update — වත්මන් backup හැසිරීම

- Encryption ON නම් මුළු ZIP අන්තර්ගතයම encrypt වේ: SQL/schema/source, register Excel/CSV, manifest සහ images. Outer ZIP එකේ `FULL-BACKUP.enc` පමණි. Browser Import එක password දී විවෘත කර අභ්‍යන්තර manifest පරීක්ෂා කරයි. පැරණි ZIPs තවම import කළ හැක; ඒවා retroactively encrypted නොවේ.
- `profiles.password_display` export/import කිරීමේදී හිස් කරයි. Original passwords සහ ඒවායින් සෑදූ Auth recovery SQL නව backups වල නොමැත. Existing Auth users/password hashes වෙනස් නොවේ. නව encrypted Auth packets ඇති විට missing accounts Admin Import එකෙන් original ID/hash සමඟ සාදයි; legacy/plain backups සඳහා matching Auth IDs වෙනම provision/recover කළ යුතුය.
- Canonical schema හි `PASSWORD PRIVACY HARDENING` block එක owner ලෙස run කළ විට පවතින reversible copies පමණක් ඉවත් වේ; accounts හෝ Auth hashes මකා නොදමයි. පැරණි offsite backups වෙනම ආරක්ෂා/ඉවත් කරන්න.
- Browser Import uploaded SQL run නොකරයි. Safety backup encryption password අවශ්‍යය. Unencrypted export එකක් හිතාමතා තෝරාගත්තොත් ZIP එකේ සියලු දත්ත sensitive ලෙස සලකන්න.

පහළ පැරණි inventory හි password recovery/partial-encryption විස්තර ඉහත වත්මන් හැසිරීමෙන් supersede වේ.

# Backup / Import සම්පූර්ණතා පරීක්ෂාව

## SQL backup සහ run කිරීම

- Root `schema.sql` එකේ canonical `supabase/schema.sql` සහ `supabase/` යටතේ සියලු supplemental `.sql` files, path markers සමඟ ඇතුළත් වේ. Build වෙලාවේ නව SQL files ද ස්වයංක්‍රීයව හඳුනාගනී. Canonical schema එකම ප්‍රධාන source එකයි; අලුත් migration fragments හදන්න අවශ්‍ය නැත.
- `SQL-INVENTORY.json` එකේ SQL source ලැයිස්තුව, combined schema SHA-256 සහ data encryption තත්ත්වය ඇත. `SQL-INSTALLATION-SI.txt` එකේ owner-run පිළිවෙළ සහ ආරක්ෂක සීමා ඇත. දෙකම ZIP manifest hash/size පරීක්ෂාවට ඇතුළත් වේ.
- Fresh Supabase project: owner ලෙස review කළ `schema.sql` මුලින් run කර, පසුව data restore කරන්න. Canonical required-email registration, Gazette, chat සහ timer ඇතුළත් වේ. Supplemental blocks සඳහා අනාගත dependency order owner review කළ යුතුයි.
- Browser Import SQL execute නොකරයි. Existing project update එකකට අදාළ canonical update blocks review කරන්න. Live database එකේ අතින් එකතු කළ arbitrary objects හෝ hosting/env මෙයින් dump නොවේ.

## නිවැරදි කළ දේ

- Director Board photos ඇතුළු `site-images` ගොනු **URL පමණක් නොව සැබෑ bytes සමඟ** SQL backup එකට ඇතුළත් වේ. සාමාන්‍ය ZIP එකක `media/board/…` යටතේ Board photo files ද වෙනම දැකිය හැක.
- Public URL, signed/authenticated URL, URL-encoded නාම, nested objects/arrays සහ JSON ලෙස ගබඩා කළ settings වල image references හඳුනාගනී. වෙනත් project එකකට restore කළ විට ඒවා අලුත් ගොනු URL වෙත මාරු කරයි.
- Board photo වැනි external media URL එකක් තිබුණොත් එහි ගොනුවත් capture කරයි. සාමාන්‍ය website/social links සියල්ල download කිරීමට උත්සාහ නොකරයි.
- Storage listing එකේ පෙර තිබුණු folders 6 / files 10,000 සීමාවෙන් නිහඬව ගොනු මඟහැරීම ඉවත් කර ඇත. Coverage counter හි files 5,000 සීමාවත් ඉවත් කර ඇත. ආරක්ෂිත nesting සීමාව ඉක්මවුවහොත් error එකක් පෙන්වයි; සම්පූර්ණ බව නොකියයි.
- පැරණි `site_images_backup` cache rows අලුත් image bytes නැවත overwrite කිරීම නවතා ඇත. පැරණි SQL backup එකක duplicate cache inserts තිබුණොත් මුලින් තිබෙන fresh image block එකට ප්‍රමුඛත්වය දෙයි.
- Table, file, public asset, canonical schema හෝ source snapshot එකක් ලබාගත නොහැකි නම් **full backup එක අසාර්ථක බව පෙන්වයි**. Missing files නිහඬව අත්හරින්නේ නැත.
- Board table එක පමණක් තෝරා restore කළත් අවශ්‍ය photos ස්වයංක්‍රීයව restore වේ.
- Image upload හෝ referenced-file පරීක්ෂාව අසාර්ථක නම් database tables මකා නැවත පිරවීම ආරම්භ නොකරයි. Storage uploads කිහිපයක් ඊට පෙර සිදුවී තිබිය හැක; මෙය transaction එකක් නොවේ.
- Backup වෙලාවේ හිස්ව තිබුණු News/Gallery වැනි tables ද හිස් තත්ත්වයට restore වේ. එම නිසා පසුව ඉතිරි වූ පැරණි posts නැවත පෙන්වන්නේ නැත.
- Gallery replies වල parent comment එක UUID අනුපිළිවෙළින් පසුව තිබුණත්, parents මුලින් restore කරයි. Missing parents පරීක්ෂාව table deletion එකට පෙර සිදු වේ.
- ZIP manifest එකේ සඳහන් **සෑම file එකකම** තිබීම, size හා SHA-256 hash import preview එකට පෙර පරීක්ෂා කරයි. Corrupt/missing files ඇති ZIP එකක් restore කිරීමට ඉඩ නොදේ.
- Restore verification එක දැන් 52,013 expected rows වෙනුවට row එකක් තිබීම “හරි” ලෙස පිළිගන්නේ නැත. Replace කරන tables වල exact counts සසඳයි. ආරක්ෂාවට merge කරන profiles/secrets සහ history retention වෙනම සලකයි.
- Canonical `supabase/schema.sql` එකට එකතු කරන supported tables/primary keys build වෙලාවේ catalog එකට එකතු වේ. FK dependencies අනුව import order සැකසේ. Unsupported composite keys හෝ cross-table cyclic dependencies තිබුණොත් build එක නවතා දැනුම් දෙයි; table එක නිහඬව අතහැරෙන්නේ නැත.
- Source snapshot එකට package files සහ build generator ඇතුළත් කර ඇත. Backup helper APIs superadmin හෝ නිවැරදි cron secret එකට පමණක් සීමා කර ඇත.

මෙම code gaps තහවුරු කර නිවැරදි කර ඇත. Live production එකේ Board photos මඟහැරුණු නිශ්චිත සිදුවීම/හේතුව remote inspection එකකින් තහවුරු කර නැත.

## Backup එකට ඇතුළත් database tables — දැනට 29

| කොටස | ඇතුළත් tables / දත්ත |
|---|---|
| Users / admins | `profiles` — නම, NIC, contact details, roles, profile fields, ගබඩා කර තිබෙන login-recovery fields |
| අවසර | `special_download_access` — Download With Special අවසර; අනෙකුත් app permission/settings fields ද ඒවා තිබෙන rows තුළ |
| Site settings | `system_settings` — notices, visibility toggles, WhatsApp/contact options, theme/animation/hero/chat settings, schedules, email configuration සහ එහි ගබඩා කර ඇති අනෙකුත් values |
| රහස් | `backup_secrets` — app එක මෙහි ගබඩා කරන API/SMTP/MEGA/backup passwords, cron/encryption values සහ backup-mail retry/outbox state |
| සාමාජික / ඡන්ද හිමි | `member_rows`, `voter_rows` — සියලු columns හා rows; `data_files` — file names/count metadata; `data_imports` — import history |
| අයදුම්පත් | `membership_applications` |
| අධ්‍යක්ෂ මණ්ඩලය | `board_members` — සියලු විස්තර හා photo references; photo file bytes ද media backup එකේ ඇත |
| ව්‍යාපාර / ශාඛා | `business_units`, `business_services`, `business_contacts`, `business_branches` |
| News / Gallery | `news`, `gallery_items`, `gallery_comments` — posts, media references, comments/replies සහ ගබඩා කර ඇති metrics |
| ඉන්ධන | `fuel_prices`, `fuel_stock` |
| Messages / notifications | `messages`, `notify_emails` |
| F28 | `f28_members`, `f28_items` |
| Chat | `chat_sessions`, `chat_messages`, `live_chat_events` |
| Logs / backup metadata | `admin_activity_logs`, `backup_history`, `site_images_backup` — image archive rows අලුත් ගොනු capture එකෙන් නැවත සකසයි |

`select("*")` නිසා මේ tables වල අලුතින් එකතු කරන columns ද backup වේ. Managed schema එකට පිටින් අතින් හදන arbitrary database objects මෙම app catalog එකට ස්වයංක්‍රීයව හඳුනාගන්නේ නැත.

## Images / ගොනු

- `site-images` bucket එකේ සියලු listed files, භාවිත වන folder එක කුමක් වුවත්: Board, profile/member/application photos, news/gallery/business/hero/bot images වැනි upload කළ අන්තර්ගතය.
- `public/` manifest එකේ සියලු site assets: icons, images, fonts ආදිය. දැන් ගොනු **39ක්**; build වෙලාවේ නව public assets ස්වයංක්‍රීයව එකතු වේ. Public source/source-map files සඳහා ආරක්ෂිත exclusions අදාළ වේ.
- App data තුළ හඳුනාගත් media/file references. External files සඳහා public HTTP(S) access අවශ්‍යය; 32 MiB/file, timeout සහ SSRF ආරක්ෂිත සීමා අදාළ වේ. Blocked/expired/login-required/unreachable file එකක් තිබුණොත් backup එක නවතා error එකක් පෙන්වයි—එය `site-images` වෙත නැවත upload කර retry කරන්න.
- වෙනත් Supabase buckets වල referenced files තිබුණොත් capture කරයි. Restore කළ යුතු project එකේ අදාළ buckets/access policies මුලින් සකස් කර තිබිය යුතුය. ඒ files public `site-images` bucket එකට දමා private data public නොකරයි. එවැනි private-bucket references සඳහා සාදන signed URL පැයකින් expire වේ; භාවිත කරන app එකට එය නැවත සාදාගැනීමේ ක්‍රමය අවශ්‍යය. දැනට app එකේ සාමාන්‍ය uploads භාවිත කරන්නේ public `site-images` bucket එකයි; ඒවාට මේ පැයක සීමාව නැත.
- Inline `data:` image එකක bytes දැනටමත් row එකේ තිබෙන නිසා එයත් SQL තුළ රැකේ. `blob:` / `file:` වැනි තාවකාලික photo reference එකක් නම් නැවත upload කළ යුතු බව දන්වයි.

## ZIP ගොනු ලැයිස්තුව

| ZIP entry | අන්තර්ගතය |
|---|---|
| `schema.sql` | Canonical tables, app functions/RPC, RLS, triggers සහ schema එකේ සඳහන් storage setup |
| `database.sql` | App table data, media bytes (base64), media reference mapping, empty-table metadata සහ login-recovery SQL |
| `media/…` | Uploaded/referenced media වල binary පිටපත්; සාමාන්‍ය backup එකේ Board photos `media/board/…`. External Board photos `media/referenced-media/…`. Encrypted mode හි මේ plain copies නොදමයි; bytes encrypted SQL එකේ තිබේ |
| `site-assets/public/…` | Public icons/images/fonts ආදිය |
| `site-source/…` | Capture කළ app/frontend/API source, CSS/cursor/components, config/package/build files; actual environment secrets සහ generated/dependency directories නොමැත |
| `Members-Register.xlsx`, `Voters-Register.xlsx` | Export කළ DB snapshot එකෙන් නැවත සාදන registers |
| `Members-Register.csv`, `Voters-Register.csv` | එම snapshot එකේ UTF-8 CSV registers |
| `manifest.json` | Version/date, table/file counts, sizes හා SHA-256 hashes |
| `README.txt`, `RECOVERY.txt` | Inventory, recovery පියවර සහ සීමා |

## වැදගත් සීමා — “මුළු Supabase/Vercel account එකේ clone එකක්” නොවේ

1. **මුල් Excel workbook bytes:** වත්මන් update පසු private originals සහ metadata ඇති uploads සඳහා exact workbook bytes backup/restore වේ. ඊට පෙර bytes ගබඩා නොකළ uploads සඳහා rows/metadata සහ generated extracts පමණයි; original formatting/macros/formulas මවාගත නොහැක.
2. **Supabase Auth:** Encryption ON නව backups වල original IDs සහ supported bcrypt hashes encrypted packets ලෙස ඇතුළත් වේ. Admin Import එක missing accounts පමණක් restore කරයි; existing accounts/passwords වෙනස් නොකරයි. `password_display` සෑම නව export/import එකකම හිස් කරයි. මෙය full `auth` schema dump එකක් නොවේ: MFA/provider identities/sessions වෙනම recover කළ යුතුයි. Plain/legacy ZIPs වල hash recovery නැත.
3. **Hosting / external services:** Vercel environment values, Supabase service-role/anon keys, DNS/domain/SSL configuration, mail-provider account, GitHub credentials, provider-side config හා logs ස්වයංක්‍රීයව export/import නොවේ. App එකේ DB තුළ ගබඩා කළ configuration පමණක් table backup එකෙන් ආපසු ලැබේ.
4. **අනෙකුත් buckets:** Referenced නොවන arbitrary buckets, old backup ZIP copies සහ MEGA ගබඩාව සම්පූර්ණයෙන් nested backup නොකරයි. එය recursive backup growth වැළැක්වීමටත් අවශ්‍යය.
5. **Code / schema deploy:** Browser Import එක deployed source code, SQL schema/functions/policies හෝ environment settings ස්වයංක්‍රීයව apply නොකරයි. Fresh project එකකට canonical schema run කර source නැවත deploy කළ යුතුය. ZIP source එකෙන් repo එක ගොඩනගන්නේ නම් root `schema.sql` එක `supabase/schema.sql` ලෙසත් තබන්න; `site-source/` project root වෙතත් `site-assets/public/` public folder වෙතත් copy කර dependencies install/build කරන්න.
6. **Encryption:** වත්මන් Encryption ON backup එකේ මුළු inner ZIP එකම seal කරයි: SQL, Auth packets, Excel/CSV extracts, schema/source, images/files සහ manifest ඇතුළත්ය. Outer ZIP එකේ `FULL-BACKUP.enc` පමණි. Legacy partial-encrypted ZIPs සඳහා එම ආරක්ෂාව පසුකාලීනව ලැබෙන්නේ නැත.
7. **Snapshot / rollback:** මෙය single database transaction/PITR snapshot එකක් හෝ atomic restore එකක් නොවේ. Export වෙලාවේ bulk edits/imports නවතා තැබීම හොඳය. Restore වෙලාවේ error එකක් ආවොත් සමහර storage writes හෝ කලින් tables වෙනස් වී තිබිය හැක. Safety ZIP එක තබාගන්න.
8. **පැරණි backup:** ඒ ZIP එකට නොගත් photo bytes නව code එකෙන් මවාගත නොහැක. File එක තවම live storage එකේ තිබෙන විට **update පසු අලුත් backup එකක් ගන්න**. Missing old files නැවත upload කිරීමට සිදුවිය හැක.

## භාවිත කරන පිළිවෙළ

1. Code deploy වීමෙන් පසු superadmin ලෙස Admin → Backup & Restore විවෘත කරන්න.
2. අලුත් Full ZIP එකක් ගන්න. Unencrypted ZIP නම් `media/board/` හෝ external photos සඳහා `media/referenced-media/` බලන්න. Encrypted නම් image bytes SQL තුළ තිබෙන නිසා plain media folder එකක් නොමැති වීම සාමාන්‍යය.
3. Restore rehearsal එක production වෙනුවට staging/test project එකක කරන්න. Canonical schema/setup, accounts සහ bucket access නිවැරදිව සකස් කරන්න.
4. Import Preview/manifest verification බලන්න. Safety backup එක තෝරා තබාගෙන අවශ්‍ය tables/RESTORE confirm කරන්න. Errors/verification warnings නැති බවත් Board photos/public pages පෙනෙන බවත් බලන්න.
5. Manual සහ scheduled backups දෙකම එකම builder එක භාවිත කරයි. පෙර SMTP immediate-report/retry behavior, one backup-recipient configuration, next-hour scheduling සහ actual ZIP-byte size reporting වෙනස් කර නැත. Old installed cron HTTP-timeout migration එක කලින් කර නැත්නම් එම වෙනම deployment උපදෙස් තවමත් අදාළය.

## පරීක්ෂණ සටහන්

- Isolated fixtures මත full engine export/import, exact photo bytes, 52,013 rows, signed/relative/external/nested URL rewrite, deep/10,000+ storage pagination, private bucket handling, empty tables, Gallery reply dependencies, failures, ZIP hashes, encryption සහ future schema discovery පරීක්ෂා කරයි.
- මේවා live production restore, production storage completeness හෝ SMTP inbox receipt තහවුරු කිරීමක් නොවේ.
- Dependency audit එකේ existing Next/PostCSS/Nodemailer/SheetJS advisory reports තවම තිබේ. මෙම backup patch එක full dependency-security upgrade හෝ penetration-test certification එකක් නොවේ; ඒ සඳහා වෙනම compatibility/security remediation අවශ්‍යය.

### අවසන් local verification

- Regression suite: **409 passed, 0 failed**.
- Backup/media behavioral suite: **46 passed**.
- SMTP/retry behavioral suite: **33 passed**.
- Production Next.js build: **passed**.
- `npm test` දැන් source metadata නැවත generate කර suites තුනම ධාවනය කරයි.
- ඉහත ප්‍රතිඵල local/mocked පරීක්ෂණ වලට පමණි; deployed production හෝ real inbox තහවුරු කිරීමක් නොවේ.

## Image verification + live scheduler diagnostics update

- Every new full backup includes `MEDIA-VERIFICATION.json`: Board, Live Chat bot and template/animation reference counts, matched captured files, missing counts, and per-file byte hashes. It intentionally does not expose old signed URLs or personal object names in plaintext inventories of encrypted SQL backups.
- **Encryption ON does not remove images.** They are inside encrypted `database.sql`. Admin → Backup & Restore → select ZIP → enter the encryption/import passwords → Preview now shows thumbnails decoded from the BACKUP bytes, not live image URLs. No RESTORE is needed to inspect them. “Images පමණක් ZIP ලෙස download” extracts a decrypted image ZIP locally; keep it private.
- Inline `data:image` and custom local image references outside the public-file manifest are captured too. Template product/background image fields and their nested JSON arrays are checked.
- `Live Auto-Backup / Confirmation Email Check` is a read-only superadmin check. It distinguishes configured interval, observed authenticated cron heartbeat, consecutive successful scheduled runs, manual tests, pending SMTP reports and SMTP acceptance. SMTP acceptance is never labeled inbox receipt.
- Manual test observations are stored separately from real cron observations in existing private `backup_secrets` rows. No database migration is needed. A saved cron secret by itself is NOT proof of an installed/running pg_cron job.
- If cron observations remain missing after deployment / the next 15-minute check, use the Scheduled card’s Copy SQL with the SAME current secret and run it in Supabase SQL Editor. The installed job needs the existing 300000 ms HTTP-timeout fix; deploying code alone does not update installed SQL jobs.

### Production read-only observations for this follow-up

The publicly readable production settings were enabled at a 1-hour interval, targeting MEGA, with encryption ON. The server configuration endpoint reported its service configuration, cron secret, MEGA and encryption credentials as configured. These are configuration observations, **not proof of repeated hourly executions or inbox delivery**. Private history/outbox and an actual full backup ZIP were not available in this session.

The live database contained 5 non-empty Board photo references, 1 bot avatar reference and 70 template/animation storage references; all of those referenced public files were readable. Separately, the entire public `site-images` bucket contained 148 files, including 9 files under `board/`, 5 under `chat/`, 74 under `animation-products/` and 7 under `animation-bg/`. Stored bucket files can include older/unreferenced uploads, so their count is different from active database references.

A separate **PUBLIC MEDIA ONLY** recovery ZIP was created and read back to verify every SHA-256: all 148 public storage files + 39 deployed public assets = **187 files / 11,952,705 original bytes**. This is not a full database/Auth/scheduler backup and does not prove the contents of an older auto-backup ZIP.

### Follow-up verification results

- Regression suite: 409 passed; backup/media suite: 52 passed; scheduler diagnostics suite: 14 passed; SMTP/retry suite: 33 passed.
- Browser smoke test: backup-byte thumbnails render via blob URLs, pagination works, and the decrypted-image ZIP contains all 26 fixture images; no page errors. This was a local component fixture test, not a production admin login test.
- Runtime heartbeat checks include project/deployment identity so imported observations from another project are not accepted as this deployment's active timer.
- Production public media recovery archive was read back and every file hash verified. A private production hourly run and real inbox receipt still require authenticated diagnostics / recipient evidence.


## Latest change: independent encrypted images + automatic DB timer repair

- New encrypted backups keep uploaded images encrypted in BOTH `database.sql` and `encrypted-media/ALL-IMAGES.enc`. The separate payload contains actual file bytes and an encrypted per-file SHA-256 inventory, not live image links. Normal ZIP Preview verifies the representations match; the `.enc` payload can also be opened alone for image-only inspection without SQL/RESTORE. Plaintext register/public/source/schema limitations remain unchanged.
- The media inventory includes `implementation: encrypted-media-timer-v2` and the backup generation timestamp to distinguish an old ZIP from a newly generated one. Older ZIPs are not modified by deploying a fix.
- Generic object-store MIME headers are normalized for valid images so bytes already present are not hidden from thumbnails. Referenced empty image bytes fail media coverage; legitimate unreferenced zero-byte storage files are still preserved losslessly.
- Schedule Save and the explicit Install/Repair button use a superadmin-only DB RPC. **The single `supabase/scheduled-backup.sql` installer must be run once by the DB owner** before this works. It is secret-free, reads the current cron secret at dispatch time, recreates exactly one 15-minute checker, preserves next-hour scheduling, and exposes only sanitized status. Existing configured interval/retention/SMTP recipient behavior stays unchanged.
- `schema.sql` exported by the authenticated backup endpoint now combines canonical schema plus the timer installer for recovery; importing browser data alone does not apply functions/extensions/jobs.
- A real public-image encryption round trip matched Board 5/5, bot 1/1 and templates 70/70 (76 files, 3,802,869 original bytes). This was a read-only media-helper test with a temporary in-memory password, not a full DB export, deployed scheduled execution, production restore or inbox confirmation.
- Latest suites: 409 regression; 56 media; 17 diagnostics; 33 SMTP; 9 timer SQL tests. SQL tests use real embedded PostgreSQL with mocked cron/HTTP extension interfaces and check idempotency, secret rotation and caller privileges. Production timer installation/run and mail inbox receipt remain unverified without private production access/evidence.


## Gazette library addition

- Canonical catalog now includes **31 tables**: new `gazettes` metadata/counters and `gazette_events` deduplicated usage history are included.
- Referenced PDFs in the private `gazettes` bucket are captured/restored by the same authenticated media pipeline, including encrypted full backups. A private-PDF byte-for-byte round-trip fixture verifies metadata, counts and usage records too. Images-only thumbnails do not list PDF documents.
- Migration compatibility is explicit: before Gazette SQL is installed, only when BOTH new tables return a known missing-table error AND the `gazette_schema_version` marker is absent may the core snapshot continue without those tables. `uninstalledFeatures` and README identify the absent feature. Partial migration, permission errors, or unreadable tables after installation still abort the backup.
- Existing core tables, full backups and SMTP behavior remain covered by regression tests. The one-file Gazette migration and setup instructions are in GAZETTE_SETUP_SI.md / the admin setup download.

### Gazette restore correction (schema version 2)
- Current referenced private Gazette PDFs + title/description/date/language/publish state/file metadata + counters/events export/import ඇතුළත්ය.
- Gazette PDF bytes/size/header/path validation සහ active-superadmin/version-2 permission preflight upload/deletion පෙර සිදුවේ.
- Existing private PDF upsert අවසර active superadmin ට පමණි. Restored locator කල් ඉකුත් නොවන authenticated URL එකකි; public original එකක් නොවේ.
- Normal සහ encrypted ZIP import/re-export tests + real embedded PostgreSQL permission tests ඇත. Encrypted backups තුළ plaintext PDF/image copy එකක් නැත.
- Production SQL application සහ live restore තවමත් owner deployment පසු පරීක්ෂා කළ යුතුය. Restore එක cross-service atomic transaction එකක් නොවේ.

### Signup ප්‍රදේශ (Area)
- `profiles.area` field එකේ ලියාපදිංචියේදී තෝරාගත් exact Sinhala නම සුරැකේ; මුල් අංක සුරකින්නේ නැහැ. ලැයිස්තුවේ ප්‍රදේශ 52කි.
- Existing profiles full-row export නිසා සාමාන්‍ය/encrypted backup සහ import තුළ area අගයත් ඇතුළත්ය. NULL පැරණි අගයන් එලෙසම රැකේ; අනුමාන backfill එකක් නැත.
- Restore target එකට area SQL update එක පළමුව run කරන්න. Admin area counts UI state එකක් නොව restored profile rows වලින් නැවත ගණනය කරයි.
- Automated fixtures මඟින් area + NULL profile values normal/encrypted SQL payload import තුළ රැකෙන බව පරීක්ෂා කරයි; live production restore කර නැත.

### නවතම update export/import audit
- Gazette library/reader/glass styles, News language fix, footer WhatsApp SVG, signup Area picker/admin filter සහ අදාල backend code: real generated `site-source/` snapshot එකේ current file content සමඟ byte-for-byte සසඳයි. සාමාන්‍ය/encrypted ZIP දෙකේම source content සහ manifest hashes පරීක්ෂා කරයි.
- Area 52ටම account fixture එක බැගින් සහ NULL legacy account එකක් export → import කර per-area counts නැවත පරීක්ෂා කරයි. Gazette PDF bytes/metadata/usage round-trips ද පරීක්ෂා කරයි. මෙය isolated fixture proof පමණි; production archive inspection/restore proof නොවේ.
- අලුත් ආරක්ෂාව: `profiles.area` data restore කරන විට exact allowlist + target `member_registration_ready()` check upload/deletion පෙර සිදුවේ. Area SQL නැති target එකක් හෝ invalid area backup එකක් කිසිම upload/table deletion කිරීමට පෙර ප්‍රතික්ෂේප වේ. Gazette-v2 restore preflight ද පවතී.
- Source code ZIP තුළ ආරක්ෂා වුවත් **Browser Import එක source/CSS deploy නොකරයි**. අලුත් deployment එකකට `site-source/` contents project root එකට, ZIP root `schema.sql` → `supabase/schema.sql`, `site-assets/public/` → `public/` copy කර env වෙනම දී build/deploy කරන්න. Generated source/catalog/Gazette SQL prebuild මඟින් නැවත සෑදිය හැකි බව isolated recovery test එකෙන් තහවුරු කරයි.
- සම්පූර්ණ database+Storage restore එක cross-service transaction එකක් නොවේ; preflight පසු network/write error එකකදී partial restore විය හැක. Safety ZIP එක සුරකින්න. Import browser එකට schema apply කිරීම හෝ hosting env/secrets වෙනස් කිරීම කළ නොහැක.

### මුළු-site දෙවැනි audit — structured data / Gallery comments / login සීමා
- **හමු වූ සැබෑ fix:** `business_services.features_en/features_si` PostgreSQL `text[]` columns JSON text ලෙස SQL එකට ලියවී තිබුණි. දැන් valid PostgreSQL array literals ලියයි; Browser Import එක typed arrays ලෙස ලබාගනී. Sinhala, quotes, backslashes, commas, empty arrays/elements, NULL elements සහ newline අගයන් real embedded PostgreSQL තුළ export SQL run කර සසඳයි. පරණ JSON-array backups ද Browser Import එකෙන් කියවයි. Canonical schema වෙතින් array/JSON column metadata auto-generate වේ; TEXT JSON settings TEXT ලෙසම පවතී.
- **හමු වූ සැබෑ fix:** duplicate Gallery images merge කරන විට duplicate item ID එකේ comments/replies canonical item ID එකට remap වේ. Export සහ පරණ backup Import දෙකේම comments සහ reply-parent links රැකේ. Dangling Gallery item references upload/deletion පෙර reject වේ; comments-only partial import එක target item IDs වෙනස් නොකරයි. Real embedded PostgreSQL foreign-key checks ද සිදු කරයි.
- **Hash fix:** Uint8Array subarray එකක් hash කරද්දී එයට අදාළ නොවන backing-buffer bytes ගණන් නොගනී.
- Database catalog එකේ **31 tables** ම encrypted SQL export/import payload audit එකට යයි. Gazette PDF/metadata/events, Board/bot/templates සහ 52k+ register tests වෙනම පවතී. මෙය production archive හෝ live database restore පරීක්ෂාවක් නොවේ.
- `LOGIN-RECOVERY.json` සහ manifest recovery coverage පෙන්වයි; නව encrypted packets ඇති විට missing-only Auth recovery Admin Import හරහා ලැබේ. Legacy/plain ZIPs සඳහා එය නැත. **මෙය full Supabase Auth dump එකක් නොවේ:** provider config, MFA, active sessions, Vercel env/secrets සහ hosting settings වෙනම රැකිය යුතුයි.

### AGENTS සහ security checks
- Project `AGENTS.md` සහ runnable `scripts/test-backup-security.mts` දැන් `site-source/` snapshot එකට ඇතුළත් වේ. Workspace-level `AGENTS.md` එක project එකෙන් පිටත `/home/user/AGENTS.md` ලෙස ඇත; ඒ පෞද්ගලික workspace එකම app backup එකට එකතු නොකරයි.
- `npm run test:security` මඟින් ZIP traversal/original paths, missing/changed/undeclared files, invalid manifest, size limits, encryption tampering සහ mocked source/schema/coverage authorization පරීක්ෂා කළ හැක. Normal `npm test` එකටත් එය ඇතුළත්ය.
- Import එක manifest සඳහන් නොකළ payloads දැන් ප්‍රතික්ෂේප කරයි. Encrypted archive එකක plaintext `media/` files ප්‍රතික්ෂේප කරයි. Browser limits: entries 20,000; එක් file එකකට 256 MiB; total declared/known expanded size 1 GiB. මෙය signed authenticity proof එකක් හෝ සියලු decompression/DoS අවදානම් නැති බවට සහතිකයක් නොවේ.
- Dependency findings දැන් remediate කළා: Next 15.5.29, Nodemailer 10.6.1, PostCSS 8.5.34 (transitive override ඇතුළුව), official SheetJS 0.20.3 සහ selector-parser 6.1.6. `npm audit` / production audit දෙකේම known findings 0 බව නැවත පරීක්ෂා කරයි. මෙය vulnerability-free සහතිකයක් නොවේ. Node.js 20+ අවශ්‍යයි. අවශ්‍ය package.json/package-lock.json දෙකම backup source එකේ ඇති අතර SheetJS download URL + SHA-512 integrity lock එකේ ඇත; Excel හෝ අවශ්‍ය files ඉවත් කර නැහැ.

## නව Hub / Admin workspace / session upgrade

උපස්ථයේ recovery වගකීම් වෙනම ගොනු තුනක ඇත:
- `recovery/RESPONSIBILITIES.json`: machine-readable manual / automatic-after-user-action / never-automatic වෙන්කිරීම.
- `recovery/AUTOMATIC-STEPS-SI.txt`: Export, decrypt/verify සහ explicit Restore confirmation පසු සිදුවන වැඩ.
- `recovery/MANUAL-ADMIN-STEPS-SI.txt`: owner/admin විසින් provider/env/schema/root setup, source build/deploy, preview/confirmation සහ පසු පරීක්ෂාව කළ යුතු වැඩ.

`site-source/src/app/hub/hub.html`, Hub route/nonce helper, admin dictionary/CSS, session guard සහ signed-window source එකම snapshot එකේ ඇතුළත් වේ. Source නැවත deploy කළ පසු `/hub`, `/en/hub`, `/si/hub` ලබාගත හැක. Browser Import එක source deploy කිරීමක් නොවේ. නව build එක deploy කළ පසු අලුත් backup එකක් ගන්න.

Encryption ON: මුළු inner ZIP එකම `FULL-BACKUP.enc` තුළය; මෙම ලේඛන/source/Hub/media ද එහි ඇතුළත්ය. නිවැරදි encryption password අවශ්‍යයි; පසුව password වෙනස් කළත් පැරණි ZIP එකට පැරණි password එකම අවශ්‍යයි. Outer ZIP එකට plaintext media/source siblings එක් නොකරන්න. Encryption OFF: source/data/media plain ZIP එකේ ඇත; Auth password-hash recovery ඇතුළත් නොවේ. Download/Import authorization passwords සහ archive-decryption password වෙනම වගකීම් වේ.

නව සාමාජික පිවිසුමට පැය 6ක absolute app session window එක තිබේ; admin/superadmin exempt වේ. Signing secret එක server env තුළ නැවත සැකසීම admin/owner වගකීමකි. Live sessions restore නොකරයි. App logout/refresh denial යනු කලින් නිකුත් කළ Supabase JWT එක provider මට්ටමින් වහාම අවලංගු කිරීමක් නොවේ.

තත්ත්වය: Admin shared language switch සහ බොහෝ labels පරිවර්තනය කර ඇත; සියලු legacy help/alert/dynamic strings තවම සම්පූර්ණ නැත. උපස්ථය තබාගන්නේ ලබාදුන් source එකම මිස නොකළ පරිවර්තන නොවේ.

## අනිවාර්ය පැය හයේ හිමිකරු සැකසුම

නව canonical SQL හි `ABSOLUTE MEMBER SESSION POLICY` මුල් Auth session වේලාවෙන් පැය හයක් පසු member දත්ත ප්‍රවේශය ප්‍රතික්ෂේප කරයි. SQL ස්ථාපනයට අමතරව හිමිකරු Auth Custom Access Token hook ලෙස `public.member_access_token_hook` සක්‍රීය කළ යුතුයි. Push හෝ Browser Import මඟින් මෙය සිදු නොවේ. Hook claim නැති සාමාජික පිවිසුම fail closed වේ; admin/superadmin exempt වේ. පරණ sessions/tokens ඉවත් කර hosted initial-login/refresh/REST/RPC/storage/Realtime පරීක්ෂා කිරීම හිමිකරුගේ rollout වගකීමකි. SQL කේත හෝ uploaded source ස්වයංක්‍රීයව ධාවනය නොකරයි.

Admin EN/SI උපදෙස්, alerts සහ progress සඳහා offline catalog එකද source snapshot එකේ ඇත. පුද්ගලික වාර්තා, SQL සහ තාක්ෂණික හඳුනාගැනීම් පරිවර්තනය නොකරයි.
