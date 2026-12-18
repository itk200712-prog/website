# Backup එකෙන් පමණක් source නැවත ගොඩනැගීම

පැරණි site/GitHub නැති විට කලින් වෙනම තබාගත් `recover-backup.mjs` සහ backup ZIP/password භාවිත කරන්න. Node.js 20+ මත `node recover-backup.mjs BACKUP.zip NEW_FOLDER` ධාවනය කරන්න. Tool එක built-ins පමණක් භාවිත කර decrypt/manifest verification කර source project එක materialize කරයි; archived SQL/code run නොකරයි. Tool එක Admin Backup පිටුවෙන් download කළ හැක; encrypted ZIP එක ඇතුළේ පමණක් තබාගෙන නොසිටින්න.

ඉන් පසු target provider/env/root setup, source review, dependency install/build/deploy සහ Admin Import අවශ්‍යයි. `npm ci` සඳහා registry access හෝ වෙනම dependency cache අවශ්‍යයි. මෙය provider infrastructure/credentials restore කිරීමක් නොවේ. Bootstrap seed IDs සහ archived root identity වෙනස් විය හැක; owner review අනිවාර්යයි.

# 🚀 Deploy මාර්ගෝපදේශය (සිංහලෙන් — පියවරෙන් පියවර)

පඳුවස්නුවර නව බහු අරමුණු සමූපකාර සමිති වෙබ් අඩවිය — GitHub → Vercel + Supabase.

---

## පියවර 1 — Supabase දත්ත සමුදාය

1. https://supabase.com → sign in → **New Project** (හෝ දැනට ඇති project එක භාවිතා කරන්න — ref: `gdablxopbyzyqdyphtib`)
2. වම් පස **SQL Editor** → **New query**
3. **`supabase/schema.sql`** file එකේ මුළු අන්තර්ගතයම copy කර paste කර **Run** කරන්න
   (එකම SQL file එකයි — tables + සියලු දත්ත + image storage ඔක්කොම ඇතුළත්)
4. **Authentication → Providers → Email** → "Confirm email" **OFF** කරන්න (NIC login සඳහා අවශ්‍යයි)
5. **Settings → API** වලින් මේ දෙක copy කරගන්න:
   - Project URL
   - anon public key

## පියවර 2 — පිවිසුම් පරීක්ෂා කිරීම

Fresh recovery සඳහා `recovery/START-HERE-SI.txt` අනුගමනය කරන්න. Owner විසින් archived root ID/email සහ target bootstrap identities reconcile කර ප්‍රවේශය සූදානම් කළ යුතුයි. Canonical seed account එක archived root account එකට එකම ID යැයි නොසලකන්න; default/demo passwords production සඳහා භාවිත නොකරන්න.

- නව encrypted Auth packets මඟින් missing accounts original ID/hash සමඟ recover කළ හැක. Existing accounts/passwords overwrite නොවේ.
- Identity/root conflicts, MFA/ban/confirmation restrictions owner විසින් විසඳිය යුතුයි. Auth recovery SQL/file import එකකට root login එකක් ස්වයංක්‍රීයව මැවෙන්නේ නැහැ.
- Source/SQL review කර isolated restore rehearsal එකකට පසුව පමණක් production වෙත යන්න.

## පියවර 3 — GitHub එකට push කිරීම

```bash
cd coop-web
git init   (දැනටමත් repo නම් අවශ්‍ය නෑ)
git add .
git commit -m "Panduwasnuwara MPCS website"
git remote add origin https://github.com/ඔබේ-username/ඔබේ-repo.git
git push -u origin main
```

⚠️ **`.env.local` GitHub එකට යන්නේ නැති බවට වග බලා ගන්න** (`.gitignore` එකේ ඇත). වැරදීමකින් push වුණොත් Supabase → Settings → API → **Rotate keys**.

## පියවර 4 — Vercel එකට deploy කිරීම

1. https://vercel.com → **Add New → Project**
2. GitHub repo එක තෝරන්න → **Import**
3. **Environment Variables** එකේ target project values එකතු කරන්න:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL (පියවර 1)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon public key (පියවර 1)
   - `SUPABASE_SERVICE_ROLE_KEY` = target project server-only key; කිසිවිටක NEXT_PUBLIC_ නමින් නොදාන්න.
4. **Deploy** ඔබන්න
5. Deploy වූ පසු https://ඔබේ-වෙබ්-අඩවිය.vercel.app ලිපිනයෙන් පිවිසෙන්න

## පියවර 5 — Hero Background Images (upload/delete)

**Admin → System Settings → Hero Background Images** එකෙන්:
- **⬆ Upload Image** — ඔබේ computer එකෙන් image එකක් ඇතුළත් කරන්න (Supabase Storage එකට upload වේ)
- 🗑️ delete කළ විට upload කළ image එක storage එකෙනුත් ඉවත් වේ
- ↑ ↓ පිළිවෙල වෙනස් කරන්න · උපරිම images 10ක් · **Save Settings** ඔබන්න

## පියවර 6 — SMTP ONLY email සැකසීම

1. යවන Gmail ගිණුමේ Google Account → Security → **2-Step Verification ON**.
2. https://myaccount.google.com/apppasswords → app name `MPCS Website` → Create → අකුරු 16ක App Password copy කරන්න. සාමාන්‍ය Gmail password එක භාවිත නොකරන්න; App Password chat එකක share නොකරන්න.
3. **Admin → Emails → Mail Server (SMTP)** පුරවන්න:
   - Gmail address = යවන Gmail එක
   - App Password = ඉහත ලබාගත් එක
   - From name = `Panduwasnuwara MPCS`
   - Host = `smtp.gmail.com`
   - Port = `465` (TLS); `587` නම් STARTTLS භාවිත වේ
   - From email = යවන Gmail එකම
4. **SMTP සුරකින්න**. Blank password එකෙන් දැනට saved password මැකෙන්නේ නෑ. Password එක server-side `backup_secrets` තුළයි; GET response එකෙන් password එවන්නේ නෑ. Full backup/export/import එකට ඇතුළත්.
5. **SMTP Test — saved settings** → Inbox / Spam / All Mail බලන්න. වෙනත් test recipient ලිපිනයක් දාන්නත් පුළුවන්.
6. එක් එක් කාරණාවේ card එකේ ලැබිය යුතු ලිපින දාලා **Save → Test**. Recipient email සඳහා වෙනම SMTP accounts/passwords/keys අවශ්‍ය නැහැ. එක sender account එකෙන් යවයි. Card එකකට උපරිම ලිපින 10යි. ලිපින 7කට ඕන නම් එම card එකේ තවත් ලිපිනයක් ඔබමින් 7ම දාලා Save කරන්න. එක් එක් recipient එක වෙනම SMTP message එකක් ලබයි; අනෙක් recipients ලැයිස්තුව නොපෙන්වයි.
7. **Auto Backup Reports** card එකේ recipients Save → Admin → Backup → test run → History බලන්න. Actual ZIP size = final compressed bytes. උදා: `36.7 MB (36,700,000 bytes)`; ZIP එක email attachment නොවේ.

**SMTP පමණයි:** provider selector, access-key forms සහ වෙනත් mail services/fallback නැහැ. SMTP නැත්නම් / auth error / recipient rejection නම් error පෙන්වයි. එක recipient fail වුණත් අනෙක් ලිපිනවල send දිගටම සිදුවේ. Form data/Admin messages වෙනම සුරැකේ.

SMTP Save කළ විට පරණ භාවිත නොවන mail-provider රහස් rows පමණක් cleanup වේ; SMTP credentials, routes සහ වෙනත් රහස් මැකෙන්නේ නෑ. නව SQL run කිරීමක් අවශ්‍ය නැහැ. පරණ backup එකක් restore කළත් retired settings email යැවීමට භාවිත වෙන්නේ නෑ.

**Server accepted ≠ inbox delivered.** Instant delivery සහතික කළ නොහැක. Inbox/Spam පරීක්ෂා කරන්න; authentication error නම් App Password නැවත සාදන්න.

## පියවර 7 — WhatsApp Password Recovery

Admin → System Settings → **Password Reset WhatsApp Number** → `94742352670` (දැනටමත් ඇත).
"Forgot Password?" click කළ විට member කෙනෙකුගේ විස්තර සමඟ WhatsApp message එකක් මෙම අංකයට සැකසේ.

---

## නිතර අසන ප්‍රශ්න

**"Supabase වින්‍යාස වී නොමැත" යැයි පෙන්වයි නම්:**
`.env.local` එකේ keys ඇතිද බලා `npm run dev` නැවත අරින්න (browser Ctrl+Shift+R). Vercel එකේ නම් Environment Variables නැවත බලා redeploy කරන්න.

**password එකෙන් පිවිසිය නොහැකි නම්:** NIC එක නිවැරදිද? Supabase → Authentication → Users එකේ user ඉන්නවද? ඉන්නවා නම් SQL එකෙන්:
```sql
update auth.users set encrypted_password = extensions.crypt('නවpassword', extensions.gen_salt('bf'))
where email = 'nic@members.mpcs.lk';
```

**admin පිටුවට යන්න බැරි නම්:** Middleware එකෙන් admin/superadmin පමණයි ඇතුළු වෙන්නේ. පිවිසීමෙන් පස්සේ role එක `admin` හෝ `superadmin` දැයි බලන්න.

## 💾 Backup එකේ **සියල්ලම** තියෙනවද කියා බලන විදිහ

Admin → **Backup & Restore** → උඩම තියෙන **📋 Backup Coverage — සියල්ල ඇතුළත්ද?** card එකේ
**"දැන් පරීක්ෂා කරන්න"** button එක ඔබන්න. එතකොට මේවා ගණන් කරලා පෙන්වයි:

| කාණ්ඩය | ඇතුළත් දේ |
|---|---|
| 👤 ගිණුම් · Admin · රහස් | Admin/සාමාජික login ගිණුම් (password සමඟ), roles, backup රහස්, site settings |
| 📊 සාමාජික · ඡන්ද හිමි · Excel | member_rows / voter_rows (52,000+), Members/Voters-Register.xlsx, applications, F28 |
| 🖼️ Images · Files · Design | Storage bucket එකේ හැම image එකක්ම, public/ icons/images/fonts, site design source files |
| 🌐 Site අන්තර්ගතය | Board members, businesses, news, gallery, fuel prices, notify emails |
| 💬 සන්නිවේදනය · Logs | messages, live chat, activity logs, backup history |

හරිත ✅ = දත්ත තියෙනවා · කහ ⚠ = හිස් (ඒක වැරැද්දක් නොවේ) · රතු ✗ = ගණන් ගන්න බැරි වුණා.

> 🔁 **හැම අලුත් update එකක්ම backup එකට අපේම එකතු වේ** — `src/` එකේ අලුතෙන් හදන
> file එකක් හෝ `public/` එකට දාන icon/image/font එකක් වුණත් `npm run build` එකේදී
> self-regenerate වෙනවා. (`scripts/test.mts` එකේ test 2කින් ඒක සෑම build එකකදීම තහවුරු කරයි.)

---

Designed By Induwara Thathsara · පඳුවස්නුවර නව බහු අරමුණු සමූපකාර සමිතිය

---

## 🔄 Update එකක් ආවම (GitHub → Vercel)
> මම (AI එක) update එකක් හදලා commit කළාම, ඔයාගේ site එකට (GitHub → Vercel) යන විදිහ.

---

### 🅰️ හැඩය A — සරලම ක්‍රමය (නිර්දේශිත ✅)

**ඔයා කිසිවක් කරන්න ඕන නෑ!** මට කියන්න "update එක push කරන්න" කියලා —
මම මෙතන ඉඳන්ම GitHub repo එකට push කරන්නම් → **Vercel එක auto deploy වෙනවා** 🚀

ඊළඟ වතාවට token එකක් ඕන වෙනවා:
1. github.com → Settings → Developer settings → **Personal access tokens → Tokens (classic)**
2. **Generate new token** → ✅ **repo** tick → Generate → `ghp_...` copy
3. මට එවන්න (මම push කරලා කියන්නම් — ඉවරයි!)
4. ⚠️ දවසකට පස්සේ github.com එකේ ගිහින් ඒ token එක **Delete** කරන්න (ආරක්ෂාවට)

---

### 🅱️ හැඩය B — ඔයාම Push කරනවා නම්

#### 1️⃣ අලුත් code එක ගන්න
1. **Arena එකෙන් workspace එක නැවත Download කරන්න**
2. Download එක **extract** කරලා **`coop-web`** folder එක අරින්න
3. ඇතුළේ තියෙන **හැම දෙයක්ම** (Ctrl+A → Ctrl+C) copy කරන්න

#### 2️⃣ පරණ project folder එකට දාන්න
1. ඔයාගේ project folder එක අරින්න  
   (උදා: `C:\Users\computer\Downloads\workspace-xxxx\coop-web`)
2. **Ctrl + V** → **"Replace the files in the destination"** ✅
3. ⚠️ **`.git` folder එක replace කරන්න එපා** (එන dialog එකේ තිබුණොත් **Skip** කරන්න)  
   — නැත්නම් ඔයාගේ GitHub connection එක නැති වෙනවා

#### 3️⃣ Push කරන්න (cmd එකේ)
```
cd C:\Users\computer\Downloads\workspace-xxxx\coop-web
git add -A
git commit -m "update"
git push
```
> login ඇසුවොත්: Username = ඔයාගේ GitHub username · Password = `ghp_...` token එක

#### 4️⃣ Deploy
- ඔයාගේ repo එක **Vercel එකට connect කරලා ඇත්නම්** → push එකෙන් **ස්වයංක්‍රීයව deploy වෙනවා** ✅
- නැත්නම් → vercel.com → project එක → **Deployments → ⋮ → Redeploy**

---

### 💡 පොඩි උපදෙස්
- Project folder එක **Downloads එකේ නෙවෙයි**, නිතර මකෙන්නේ නැති තැනක (උදා: `C:\mpcs-site`) තියාගන්න — එතකොට හැම update එකකදීම අලුත් folder හොයන්න ඕන නෑ
- පරණ `.env.local` file එක **කිසිවිටෙක GitHub එකට push කරන්න එපා** ⚠️
- අවුලක් ආවොත්: `git status` කියලා screenshot එකක් මට එවන්න

## SMTP 535 BadCredentials / provider mismatch

- `@mail.com` සහ `@gmail.com` වෙනස් providers. `@mail.com` username එක `smtp.gmail.com` වෙත යැවීමෙන් වැරදි login එකක් ලැබේ. Site එක ලිපිනය ඉබේම වෙනස් නොකරයි.
- Gmail භාවිත කරන්න නම් සැබෑ Gmail / Google Workspace sender username එක + එම ගිණුමේ 2-Step Verification/App Password + `smtp.gmail.com:465` + නිවැරදි From email දාන්න.
- Mail.com තබාගන්න නම් Mail.com preset → `smtp.mail.com:465` (හෝ 587 STARTTLS) + Mail.com account එකට අදාළ SMTP credentials. SMTP access/account restrictions provider එකෙන් තහවුරු කරන්න. Gmail App Password එක Mail.com account එකකට භාවිත කළ නොහැක.
- Sender username / host වෙනස් කරන විට password එකත් නැවත දාන්න; වෙනත් ගිණුමේ saved password එක වැරදි server එකකට යවන්නේ නෑ.
- Save → Test. 535 දිගටම ආවොත් නිවැරදි account එකෙන් අලුත් credentials සාදන්න. Site code එකෙන් වැරදි password එක නිවැරදි කළ නොහැක; password chat එකට එවන්න එපා.
- Auto Backup Reports card එකට recipient emails 7ම Add → Save → Test. SMTP password එක එක sender එකට පමණයි. සැබෑ backup report අවශ්‍ය නම් Admin → Backup → test run → History + inbox බලන්න.
- Official Mail.com SMTP data: https://support.mail.com/premium/imap/server.html

## Backup සාර්ථක වුණත් report email නොඑනවා නම් — durable SMTP outbox update

- ZIP build/upload සම්පූර්ණ වූ වහාම report එක private `backup_secrets` outbox එකේ සුරැකී එම completion request එකේම SMTP send වේ. SMTP fail වුණොත් ඊළඟ authenticated cron check එකේ retry වේ; නව backup එකක් due වීම අවශ්‍ය නැහැ, ZIP එක නැවත සාදන්නේ නැහැ.
- Auto Backup Reports card එකේ save කළ recipients පමණයි; Contact inbox එකට fallback නොවේ. එහි නිවැරදි ලිපිනය දාලා Save කරන්න.
- Accepted recipients සුරැකෙන නිසා partial failure එකකදී ඉතිරි ලිපින පමණක් retry වේ. Parallel workers සඳහා atomic lease එකක් සහ සෑම run/recipient එකකටම stable Message-ID එකක් ඇත. SMTP acceptance හා DB acknowledgement අතර process එක කඩා වැටුණොත් SMTP මඟින් exactly-once inbox delivery සහතික කළ නොහැක.
- Backup History detail එකේ `SMTP accepted (...)` හෝ `PENDING SMTP retry` + හේතුව පෙන්වයි. Backup successful වීම සහ email accepted වීම වෙන වෙනම තත්ත්වයන්.
- **Timer HTTP timeout update:** Admin → Backup → Scheduled card → **SQL එක copy කරන්න** → Supabase SQL Editor → paste → Run. SQL එකට secret paste නොකරන්න; current secret එක private table එකෙන් සෑම tick එකකම කියවයි. නව SQL එකේ `timeout_milliseconds := 300000` තිබිය යුතුයි. කෙටි HTTP timeout එකක් full ZIP + SMTP request එකට ප්‍රමාණවත් නොවිය හැක.
- Admin → Backup → **දැන්ම Test එකක් දුවවන්න** භාවිත කර සැබෑ ZIP + completion report පරීක්ෂා කරන්න. `Test report` button එක sample email එකක් පමණයි.
- Outbox එකට නව table එකක් අවශ්‍ය නැහැ; පවතින backup/export/import coverage තුළ සුරැකේ. SMTP send attempt එක completion මොහොතේම වේ; සැබෑ inbox delivery තහවුරු කළ නොහැක.

## Board photos + full backup audit

- See `BACKUP_INVENTORY_SI.md` for the full Sinhala inventory, recovery steps and explicit limits.
- Deploy this update, then make a NEW full backup. Old ZIPs cannot recover photo bytes they never captured.
- No new DB migration is needed for this patch; media mapping uses existing `site_images_backup` columns. A full restore now retains empty-table metadata. Test on staging first and keep the safety ZIP.
- Normal ZIPs include `media/board/` copies as well as SQL-embedded bytes. Encrypted SQL retains uploaded media bytes without adding plaintext media copies. XLSX/CSV and public/source/schema files are not encrypted by this checkbox.
- Missing files/tables/schema/source and corrupt declared ZIP files now fail visibly instead of producing a falsely complete backup. Fix the reported access/missing-file issue and retry.
- Referenced files from other buckets are not moved into a public bucket: create matching private buckets/policies first. Their restored signed links expire after one hour and need a normal application refresh mechanism.
- Source restoration requires deployment. If rebuilding from ZIP, copy its root `schema.sql` to the project's `supabase/schema.sql` too; the build generator needs the canonical schema.
- npm scripts now declare the `tsx` test runner in devDependencies so the test gate is reproducible after `npm ci`.

### Verify image contents and actual hourly/SMTP observations

1. Full ZIPs now include `MEDIA-VERIFICATION.json`. With encryption ON, do not look for plaintext uploaded-image copies: choose the ZIP in Admin Backup Preview and decrypt locally to inspect/extract Board, bot and template images. RESTORE is not required.
2. Use **Live Auto-Backup / Confirmation Email Check** after deploying. It is authenticated/read-only and never sends sample messages. Look separately at cron heartbeat, consecutive scheduled runs, last success, SMTP-accepted and pending reports.
3. A force test is explicitly labeled manual, not evidence of hourly automation. Wait for real scheduled observations to confirm cadence. Inbox receipt still needs the recipient's inbox.
4. A missing heartbeat is not fixed by a configured secret alone. Re-run the Scheduled card's Copy SQL using the same current secret if the timer/job/timeout migration has not been installed. Heartbeat/media auditing itself uses existing tables, but the new install/repair/status RPCs REQUIRE the single timer SQL migration below.


## Latest required timer + encrypted-image update

1. Deploy the current source changes (not just the previous 72db4ef revision).
2. Run **`supabase/scheduled-backup.sql` once** in the production Supabase SQL Editor as the database owner. This is ONE secret-free update. If the current private cron secret exists, it repairs the timer immediately; it does NOT force an early backup. No member/voter/gallery/news tables are deleted or imported.
3. Admin → Backup & Restore → Save Schedule now calls the superadmin-only `mpcs_backup_timer_repair` RPC. **Install / Repair database timer** repairs without changing the save-time anchor. If SQL has not been applied, the UI reports that explicitly rather than claiming automation is ready. SQL contains the fixed production domain; a deliberate domain migration must update that destination.
4. Live status shows actual installed/active job, dynamic-secret use, last pg_net HTTP response/timeout, app heartbeat and saved history separately. A 401 suggests a secret mismatch; a 5xx is a handler failure, not success. A queued HTTP request is NOT backup completion.
5. Encrypted new full ZIPs contain **`encrypted-media/ALL-IMAGES.enc`** AND the backwards-compatible image bytes in `database.sql`. Uploaded media is NOT copied into plaintext `media/`. Use the normal ZIP Preview, or select the extracted `.enc` file in **Encrypted images පමණක් පරීක්ෂා කරන්න** with the same encryption password. No SQL import or restore is required. ZIP Preview checks both encrypted representations match by every file hash and category reference count.
6. Encryption ON + missing saved password now blocks the auto-backup instead of silently sending plaintext. Save the existing password through the encryption card first.
7. Existing MIME labels such as `application/octet-stream` no longer hide valid Board/template images in preview; detection uses image signatures and known image extensions.

Validation: 409 regression + 56 media + 17 diagnostics + 33 SMTP + 9 embedded-PostgreSQL SQL integration tests. SQL extension networking/cron are mocked in the embedded test: this is NOT evidence of a running production job. A separate read-only check downloaded current production Board 5 + bot 1 + template 70 images and passed actual encrypted-package byte/hash round trip; this is NOT a full production backup or inbox check.

Browser smoke test additionally passed AES-GCM+gzip image-package encrypt/decrypt, generic-MIME image detection, backup-byte thumbnails, pagination, decrypted image ZIP download, selection reset and no page errors. It was a local component fixture, not an authenticated production-admin session.


## Gazette Library

See **GAZETTE_SETUP_SI.md**. Run the **single GAZETTE-INSTALL.sql** (the marked gazette section of canonical schema.sql) once, then use Admin → Gazettes & Usage. A setup SQL download is available to authorized admins on the Gazette error/setup card. No secrets are pasted into SQL. The private PDFs, metadata, counters and usage history participate in full backup/restore. Until this optional feature is installed, existing core backups keep running and explicitly mark gazettes as not installed; unreadable installed data still causes a strict failure.

### Gazette backup restore — version 2 SQL required
Re-run the latest one-file `GAZETTE-INSTALL.sql` as database owner even if Gazette version 1 was already installed. Version 2 adds active-superadmin-only metadata/event restore and existing-private-PDF UPDATE permissions. Import preflight rejects missing restore authorization before uploading/deleting. No production SQL is applied by the code deployment. Confirm a fresh PDF upload, encrypted backup and an authorized restore on a disposable project before any production restore; restore is not atomic across Storage/database.

### Signup Area selection — required database migration
- Public Register now requires one of the 52 supplied Sinhala area names; original serial numbers are not stored or shown. Names/order are in `src/lib/registration-areas.ts`.
- Existing deployment: run **SIGNUP-AREAS-INSTALL.sql** once as DB owner in Supabase SQL Editor. It is the `MEMBER REGISTRATION AREAS MIGRATION START/END` block in the single canonical `supabase/schema.sql`, not a second repository SQL schema. Re-running is safe. Fresh projects use the full canonical schema.
- Install alongside deployment: signup intentionally stops before Auth creation until `member_registration_ready()` is available. SQL creates nullable `profiles.area`, exact-name constraint/index, atomic marked-signup profile capture and area self-write validation. It does not modify existing account rows, roles, passwords, members/voters or deletion policies.
- Admin → Registered Members has all-area/per-area/Not specified filters with complete paginated account loading, exact counts, combined search and area correction in the existing permission-controlled Edit dialog. Older accounts stay NULL/Not specified until explicitly assigned; no address/NIC guessing.
- Signup metadata contains name/NIC/phone/area and a workflow marker, never the password or its display encoding. New Auth + area-profile capture is transactional. Existing email-confirmation configuration is not changed; pending accounts get an activation message, not an immediate-sign-in claim. Reversible password-display copies are never stored; pending accounts may need the supported activation/password-reset process.
- Browser import does not apply schema migrations. Install the area migration on the target before restoring area-bearing profile rows. Legacy login reconstruction/SQL restores without the public-signup marker are not intercepted by signup capture; old NULL areas are valid.
- Production SQL is not applied by Git deployment. Test a real new signup + area-filtered admin view after the owner runs the migration; isolated SQL/browser tests are not production confirmation.


### Dependency security remediation
- Use Node.js 20 or newer (`package.json` engines). Run `npm ci` with the committed lockfile; do not regenerate or downgrade dependencies on deployment.
- Next 15.5.29 / Nodemailer 10.6.1 / PostCSS 8.5.34 are pinned. The PostCSS override also replaces Next's vulnerable nested copy; preserve it.
- `xlsx` is still present and functional. It now uses SheetJS's official `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` distribution with lockfile integrity, as documented by SheetJS. Dependency installation needs network access to that HTTPS host as well as the npm registry.
- Source backup includes package.json and package-lock.json, including exact URL/integrity. No runtime CDN script is added; Excel remains bundled with the application.
- Run `npm audit`, `npm run test:security`, `npm test`, `npm run build` and TypeScript checks before deploy. Passing audit results do not replace a production security review.
- Keep archive inventory/path/hash safeguards. Required exported files are declared in manifest.json and are not removed by verification. Do not bypass checks for an unexplained added file; inspect/re-export a trusted backup instead.

## Workspace / Hub / member-window upgrade (local acceptance checklist)

- `/hub`, `/en/hub`, `/si/hub` serve the uploaded `src/app/hub/hub.html`. The route reads the middleware request nonce and binds inline scripts to it. Do not publish the source HTML as a parallel public route without this CSP integration. Route output is private/no-store/noindex; it has no navigation-menu entry.
- Configure a stable server-only `MEMBER_SESSION_SIGNING_KEY` (random 32+ bytes recommended), or retain the server-only `SUPABASE_SERVICE_ROLE_KEY` fallback. Never prefix the signing secret with `NEXT_PUBLIC_`. Rotating the signing key invalidates member windows. Keep the same key on all instances; do not put real values in source or backups.
- Verified ordinary-user login starts an absolute 21,600,000 ms window. Token refresh and activity do not extend it. Exact database roles `admin`/`superadmin` are exempt. Legacy member cookies without a signed window require a fresh login. Live sessions are not restored from backup.
- **Required owner rollout:** review/apply canonical `supabase/schema.sql`, including ABSOLUTE MEMBER SESSION POLICY; enable `public.member_access_token_hook` in Authentication → Hooks → Custom Access Token (Postgres function). If another PostgREST pre-request hook exists, compose/review it with `public.enforce_member_session_window` before installation. Git push does not configure either service.
- Database authorization uses original `auth.sessions.created_at` + six hours and stable `session_id`; restrictive RLS covers existing managed tables/storage and pre-request covers RPCs. The Auth hook caps member JWT expiry and refresh cannot extend the deadline. Member login fails closed without signed hook claims. Staff roles are read from the database, not user metadata. Keep SQL and application rollout coordinated in a maintenance window to avoid unexpected member login failure.
- Before production acceptance verify hosted Auth initial login/refresh claims, direct REST SELECT/INSERT/UPDATE/DELETE, SECURITY DEFINER RPC denial, private storage, an already-open Realtime subscription and service-role-backed Gazette GET/HEAD at/after a short test deadline in an isolated provider project. Check staff access separately. PGlite fixtures do not prove hosted hook timing. Drain old member sessions/tokens and review old private signed URLs; public files/already-downloaded bytes cannot be revoked. See SECURITY.md for API/storage scope.
- All current Admin/shared visible JSX controls and inventoried literal/template help, alerts and progress messages use the offline EN/SI catalog. Unknown/private authored records, SQL, filenames, brands and provider diagnostics remain data, not translation inputs. Static/runtime coverage is not a claim that every CRUD/error state has been manually visually checked.
- Shared professional styles are scoped to `.admin-workspace` and `.member-workspace`; avoid moving these rules into global public/print selectors.
- Regenerate source, run the full/security suites, build, typecheck and diff checks. Use `node scripts/build-workspace-harness.mjs` then `node scripts/verify-workspace-browser.mjs` against a local build on port 3090 for isolated UI evidence. Hub tests use the real local route; dashboard tests use an explicit synthetic component harness, not a live account or an authenticated-route security rehearsal. Browser binaries/system libraries are separate prerequisites.
- After authorized deployment take a **new backup**. Older ZIPs do not retroactively acquire this source, Hub HTML, dictionary or recovery instructions.

## Bot Usage & Api — owner rollout and truthful usage

- Review/apply the **BOT USAGE AND API OBSERVABILITY** section in canonical `supabase/schema.sql`; do not create/run uploaded migration fragments. New source deployment alone does not install its three tables, RLS, indexes or summary RPC. Existing installs with all three tables absent are explicitly reported as `bot-usage-v1` uninstalled by backups; partial/unreadable installed data aborts backup rather than being omitted.
- Admin → **Bot Usage & Api** (`/admin/bot-usage`) is section-scoped. Only an active superadmin may replace/clear keys. Keep fields blank to preserve old values. The five existing `gemini_api_key` slots remain compatible. The optional server `GEMINI_API_KEY` is a separate ENV source, not a sixth editable slot or an exported environment backup. AI enable/model selection remains in Live Chat settings. Secret configuration refresh is bounded by a 30-second cache.
- A 429/invalid-key response rotates to the next distinct configured key immediately, within the total 32-second provider budget. Failed keys have bounded warm-instance cooldowns; these are not a distributed quota bypass. Separate keys in the same provider project may share quota. Hosted provider validity/quota/billing still requires owner verification; no real provider request was made in isolated tests.
- The dashboard polls actual stored counters every five seconds while visible. Provider attempt/status/elapsed/token fields come from actual HTTP responses, not invented quotas, dollar costs or remaining credits. Retries/continuations count as attempts; distinct server request IDs count AI requests. A missing token report is unknown, not zero consumption. Telemetry writes are best effort with short timeouts so an unavailable analytics service does not break chat.
- Live presence counts signed anonymous browser sessions with visible bot tabs and a heartbeat within 75 seconds (25-second heartbeat). It is approximate, not a count of verified humans. Hidden/closed tabs send close where possible; disconnected sessions age out. Multi-tab cookie sharing and network loss can affect this approximation. No message text, IP, name or raw key is written to the new analytics tables. Monitor metadata growth and define an owner-approved retention policy; no history is silently purged.
- Site grounding reads only allowlisted public, published/active records, cached up to 30 seconds, with bounded context and strict untrusted-record instructions. It never reads member/voter rows, profiles, secrets or private PDFs for AI. A browser conversation is not model fine-tuning and cannot teach permanent facts. The map is the owner-supplied `https://maps.app.goo.gl/YTEjg9isUKuZNhjU9`.
- New usage history, public-site grounding, five-key routing and CSS/scroll-reveal source travel in Encryption ON/OFF backups. Usage histories merge by primary ID during restore; restored presence is explicitly expired and never represented as current live users. Missing target Bot Usage SQL fails preflight before uploads/deletion. Browser Import never installs SQL or deploys source.
- Verify real hosted key failover, summary permissions, token counts and heartbeat expiry after owner setup. Check that missing search results show **Try again**, never a raw PostgREST parser message. Homepage/quick-action/Gazette motion must respect reduced-motion preferences and leave content accessible without JavaScript.

## Deterministic production fonts

The root layout uses `next/font/local`, not `next/font/google`. Inter, Noto Sans Sinhala and Abhaya Libre font files and their SIL OFL license notices ship under `public/fonts/` and enter the backup asset inventory automatically. Builds do not request Google Fonts CSS or parse external `@font-face` responses. This avoids the observed Vercel Google loader `Cannot read properties of null (reading '1')` failure while retaining the existing CSS variables and weights. Commit the font binaries and license files alongside the layout; do not add build-time download scripts.

## Gemini key-first/model fallback and provider quota

- Within the existing 32-second provider deadline, the router tries available distinct keys in slot order for the selected model. If none answers, it tries the remaining short model fallback chain (at most three models total). Every actual HTTP attempt still records its slot/model/status/tokens. Five keys returning 429 is evidence all attempted slots were rejected, not evidence rotation stopped after key one.
- A quota rejection cools down that key/model pair, not every model for the key. Invalid-key/auth failures cool down the whole key. Retry-After (seconds or date) and Google RetryInfo are honored with bounded delays; absent retry metadata defaults to 60 seconds. This cache is per warm server instance, not shared across Vercel workers; it is not a provider-wide traffic control guarantee.
- Rotation is bounded, not an infinite loop or quota bypass. Google limits apply per project, not per API key; five keys from one project do not multiply quota. Models have separate limits and a fallback only helps when it is available and has capacity. Check the actual project's AI Studio rate-limit page, model availability and billing tier; request a quota increase or adjust paid usage where appropriate. Do not solve quota exhaustion by repeatedly creating keys or disabling safeguards.
- Official explanation: https://ai.google.dev/gemini-api/docs/rate-limits . No hosted provider call or project-quota change is made by the isolated tests.

## Admin sidebar notifications — pending work, not page visits

Apply only the owner-reviewed `ADMIN SIDEBAR NOTIFICATIONS START` → `END` section of canonical `supabase/schema.sql` before deploying the new sidebar. It preserves all existing messages/accounts/comments, adds `gallery_comments.reviewed_at`, a small count-change signal table, active-role/section-scoped RPCs, review-state protection and source change triggers. Existing comments are initially unreviewed. No blanket mark-read operation is performed.

- Messages: unread messages; Applications: pending applications; Live Chat: unread visitor messages on open/joined sessions plus unread callback/contact requests; Gallery: comments/replies not yet explicitly reviewed; Gazettes: pending access requests. Callback requests legitimately appear under both Messages and Live Chat. Do not add the section counts as a unique global total.
- A section visit does not clear the badge. Read/reply, approve/reject, chat read/close, Gallery **Mark reviewed**/delete or Gazette approval clears the corresponding source work. These are shared workflow statuses, not personal per-admin inboxes. Admins only receive counters for their current allowed sections.
- Live signals contain only section/revision/time, never names, text, email addresses, tokens or API keys. Only this count-only table is added to the existing `supabase_realtime` publication. The sidebar re-queries measured counts after signals; it also refreshes every 10 seconds while visible if sockets fail. Hidden pages disconnect and refresh when shown again. Realtime is best effort, not a guaranteed delivery deadline. No desktop-notification permission, sound or endless flashing is used; bell motion respects reduced-motion.
- Settings-only sections (Emails, Animation, etc.) do not invent unread counts. Existing static NEW/SUPER labels remain when no actionable badge is present. Poll/auth/setup failure shows an unavailable warning instead of falsely claiming no pending work; access denial clears cached counts.
- Backup export/import includes the new field, signal table, canonical SQL and all notification source/CSS. Review state is authoritative; signal revisions are derived refresh hints and can advance during a real restore as source triggers fire. Browser Import never applies SQL or enables Realtime publication by itself. The target must have this setup before importing its new columns/tables.

## Admin Activities and restore-safe audit coverage

Apply only `ADMIN CHANGE AUDIT START` → `END` from canonical `supabase/schema.sql` after owner authorization. No migration fragments or uploaded SQL are auto-executed. This block installs metadata-only audit functions/statement triggers on the existing managed application tables and `storage.objects`; it creates no new application table. It does not reconstruct missing historical events, reset counters or mark existing work read.

- Successful INSERT/UPDATE/DELETE statements from a verified active administrator record the database-verified actor/role, source table, operation and row count. One bulk statement produces one audit record, not thousands of member-row events. A rollback also rolls back its success audit entry. A statement affecting zero rows creates no false change. No old/new row values, passwords, API keys, message text, spreadsheet contents or storage paths are copied into new audit details.
- Service-role background mutations are explicitly labelled **Server worker**, not falsely attributed to a human. Known admin server workflows additionally call the caller-JWT metadata RPC to attribute key changes, Gazette updates/access actions, password resets and missing-account Auth restore batches. Provider-side events not passing through these paths (e.g. dashboard Auth edits) require provider audit logs; no application can truthfully promise to capture all hosting/provider/account changes.
- Browser workflow logger accepts action identifier/outcome/numeric totals only. Old free-form detail arguments are ignored to prevent raw credentials or private fields leaking from forms/shared CRUD helpers. Names shown as actor identity come from the current profile, never the supplied payload. Successful direct table writes have transactional database audit coverage even if the browser navigates before its workflow call completes. Workflow logging itself is best effort and shows an explicit warning when not confirmed; a browser crash/network failure may leave **Started** without a terminal event. This is not an immutable/compliance-grade external audit ledger.
- Backup export/restore emits awaited start/result events. Restore outcomes include success/partial/failed/cancelled plus numeric table/row/issue counts; no arbitrary filenames, error messages or uploaded content enter activity details. Backup History remains a separate capped history. `admin_activity_logs` now merges by ID on restore and is never wiped; newer target restore-start records survive older snapshots. Restore verification accepts additional target audit rows. Explicit superadmin log deletion remains available; ordinary admins cannot rewrite old logs. Historical entries inside trusted archives retain their original contents/attribution; they are not newly verified past events.
- Activities displays the latest 500 records and refreshes every 10 seconds while visible. Readiness/error banners distinguish missing audit SQL or failed loads from an empty activity log. Source/schema/functions and activity history travel in both plain and encrypted backups; Browser Import does not install triggers or deploy source.
- Excluded from generic audit triggers: audit log itself (no recursion), public bot/presence telemetry, public view/download events, notification refresh signals and chat bot analytics. They are not administrator edits. Logging every read, heartbeat, typing tick or page visit is not claimed. Database audit checks current admin role; public/member writes are not misrepresented as staff actions.

## Excel upload readiness and Backup Status

The eligible-voter/member importer still fails closed before clearing rows when byte-exact original-file columns/private storage are unavailable. Missing-column/table errors now show a persistent setup panel, not only a toast. **Download Setup SQL** fetches the protected server schema as active superadmin and extracts only the idempotent register-originals columns/private bucket/access policies, plus PostgREST schema-cache reload. The owner must review/run it manually; the browser never executes schema SQL. Permission/network errors are not mislabelled as missing schema. Retry the original manual Upload after installation. No missing old original workbooks are fabricated. `.xlsm` labels strip the extension consistently with other supported formats. Register uploads also emit safe start/result workflow activities.

**Backup Status** is below Backup & Restore in the superadmin sidebar and at the top of that page. It inventories the selected decrypted/verified ZIP (or standalone SQL) and SQL-embedded media, mapping original workbook metadata back to its filename. A completed manual download also supplies the actual generated inner ZIP inventory without decrypting/re-reading the download. The list is session-only; private names/paths are not stored in localStorage or sent to an analytics/audit feed. New selections clear old previews/checkmarks even when verification of the new file fails. Safety downloads do not replace the user's selected import inventory.

Manual import opts into per-file storage readback, checking uploaded length and SHA-256 before emitting a green tick. Failed uploads, denied reads or mismatched bytes are not checked; they stop before database deletion. Successful storage writes before a later failure remain honestly checked (not rolled back). Pending files in successful partial restores are shown as not restored. Database.sql is checked only after the existing table-count verification and complete table selection succeed; this is not a field-by-field database equivalence proof. Source/schema/recovery documentation/generated register extracts remain **Read • manual/reference**, not falsely marked deployed or restored. Reading a ZIP and validating its hashes is not successful restoration. Filters match names/paths; only filename and status are rendered, with path available as a tooltip to disambiguate duplicate names. Refreshing/leaving the page discards this transient inventory; durable outcomes remain in Activities/Backup History.


## Dedicated Backup Status page

Backup Status now opens `/admin/backup-status` from the superadmin sidebar. The inventory panel is removed from Backup & Restore. A layout-scoped memory-only provider shares names, file verification updates and the busy lock across these admin routes, including updates from an already running import after navigating to Status. Navigating away does not cancel a running restore; do not reload/close the tab during a restore. Returning to Backup & Restore requires reselecting the file for a new import preview, but the latest status remains visible on Status. A full reload/logout drops this memory; no private inventory is written to browser storage. The Status route verifies an active superadmin before rendering names. No SQL changes are needed for this route move.

## Durable dated Backup Status history

Install only `BACKUP FILE STATUS HISTORY START` → `END` from the canonical schema as database owner after owner review. It adds the private `backup_file_runs` table, RLS, server-verified writer RPC and feature marker. No existing records are deleted. All file names and saved per-file states are visible only to active superadmins; do not make this table public or publish it to anonymous realtime. These filenames are deliberately private history, separate from metadata-only Activities.

The dedicated Status page now offers a Sri Lanka date picker, operation filter and timestamp/backup selector (latest 100 matches). Saved inventory/results survive reloads and can be read by another active superadmin. Every manual preview, download, confirmed import, and server-generated automatic backup uses its own UUID; a restore date is the confirmed import start, not the preview date. Future source/assets/storage files automatically appear in each newly generated backup inventory. No inventory is inferred from files not actually captured. Automatic history **exported** confirms generation only, not remote destination retention or restoration. Activities/Backup History still record high-level outcomes separately.

Progress snapshots batch for 500ms and terminal changes flush immediately; revisions prevent delayed requests overwriting newer results. A browser/network/process failure can leave the latest saved state **reading/restoring** or not save a last tick; that is not success. Warnings distinguish live results from confirmed persistence. Do not close/reload a running restore. The table is merge-only during restore so current/newer runs survive older archives; its JSONB inventories retain their types in plain/encrypted round trips. New schema/functions/source are included in future backups. Missing setup before any history ever existed is explicitly reported as an uninstalled optional feature and does not stop old scheduled backups; permission failures or a missing table after the installation marker remain strict export failures. Importing archived history requires the SQL first and fails before uploads/deletion if missing.

There is no reconstruction of pre-installation per-file history. Reference/extract/source/SQL entries remain read/manual, not falsely checked as deployed. Green media ticks mean exact bytes were read back and size/SHA-256 matched at restore time; they are historical verification, not a fresh health check of today's storage. The database.sql tick still uses the existing table-selection/count verification, not a row-by-row database comparison. Only operation timing/actor is server-derived; a trusted root can restore/edit uploaded history, so this is not a tamper-proof ledger. There is no new automatic file-history pruning; retain/export according to owner policy.

## Separate inventory, every restore date, and fresh read-only verification

Backup Status now has an independent names-only inventory at the top, including an optional local ZIP/SQL picker (plus encryption password). This verifies/reads the archive locally and saves only its inventory/checksums as a preview; it never executes imported code/SQL or starts a restore. Selecting an older restore below does not replace the top selected backup inventory. Newly captured files appear through generated/archive inventory discovery, not a hard-coded list.

The lower section loads all operation metadata through active-superadmin `list_backup_file_runs` keyset pages of 250. It groups **all saved import days** in Sri Lanka time, offers date/time selection and reports historical verified/restorable/failed/skipped/reference counts. No latest-100/1000 limit hides earlier restore days. Old history that was never captured is not synthesized. Metadata is polled every 30 seconds while visible and can be refreshed manually.

Selecting a restore automatically performs a read-only current-storage comparison using saved per-file byte length/SHA-256 and safely derived bucket/object keys. Current results have their own timestamp and distinguish exact match, changed bytes, unreadable/permission-denied, unknown baseline, and reference-only. Reselect/recheck does not replay restore, mutate objects or rewrite historical results. A Stop check button stops further reads; date changes discard stale results. Downloads may consume significant bandwidth for large backups. Only new v2 inventories capture expected checksum evidence; legacy rows without evidence explicitly remain unknown, never green based on an old saved status. Database.sql is not a stored object, and table counts cannot prove exact row values; exact current database contents remain unverifiable in this file checker. Matching bytes today does not prove that the historical restore caused them to exist.

Owner must rerun the canonical BACKUP FILE STATUS HISTORY block for v2: it preserves the existing table/rows, updates the bounded writer allowlist to retain byte/hash evidence, and adds the protected paginated listing RPC. Existing history IDs/times are not altered. No production SQL is auto-applied. Actual website database was inspected read-only during implementation: history table/writer/audit functions existed, but file-run history, import Backup History and import activity records were empty; no past restore was claimed verified.

### Operation-specific automatic dates and internal filenames

Backup Status offers Restores, Backup downloads, Backup previews and Automatic backups. Switching operation clears the previous operation's date/time and automatically chooses the latest saved matching day (Asia/Colombo) and newest matching record; the days dropdown contains only days with that operation. A manual older day/time remains selectable and is not reset by background refresh. Empty operation history clears stale date/results/files instead of inventing a date. Choosing another operation also sets the top inventory to “Selected operation’s backup”, showing that backup name and its saved internal filenames. The independent latest/manual inventory modes remain available. Preview/download/scheduled records show filenames, not restore-success ticks or automatic restore verification. The local ZIP/SQL reader can show an archive's contents even when no saved history exists. This UI change needs no additional SQL beyond the previously supplied v2 history setup.

## Backup Status section removed (owner request)

The standalone Backup Status section, sidebar entry and dedicated inventory/status UI components have been removed. Existing `/admin/backup-status` bookmarks redirect to `/admin/backup`; they no longer render a status page or fetch history. The internal backup operation provider is scoped to Backup & Restore instead of the whole admin shell. The status-specific setup warning is no longer rendered on that page. Backup & Restore, manual/scheduled archive generation, restore verification, Activities and ordinary Backup History remain intact. Existing protected per-file history tables/RPCs and archive metadata are retained for data preservation; no database/storage deletion, schema migration or live restore is required. Earlier Backup Status UI instructions above are superseded by this removal.


## Sinhala UI font — Iskoola Pota

Sinhala mode (`html lang="si"`) serves the owner-supplied original `public/fonts/IskoolaPota-Regular.ttf` for Sinhala glyphs, including devices without the font installed. Latin text remains Inter. Abhaya Libre and Noto Sans Sinhala remain fallback coverage. The shared stack covers public/Admin headings, forms/navigation, Tailwind sans/Sinhala utilities, and book-styled text; language switching restores the English-mode stack. Only Regular was supplied; bold uses browser synthesis, not a separately licensed/supplied bold file. Existing PDF/email templates are unchanged.

Public `/fonts/*` requests remain locale-neutral through middleware (with existing security headers), avoiding HTML redirects for font downloads.

The font is included automatically in the public-assets catalog and full backup ZIP; regression tests verify actual archived original bytes/hash and the independently recovered font/source project. No database/settings/SMTP/content/auth changes are needed.

Licensing: the original font metadata says © 2004 Microsoft Corporation. All rights reserved. The owner supplied this file and requested embedding/repository/backup inclusion; the archive contained no webfont licence. `public/fonts/IskoolaPota-NOTICE.txt` preserves provenance/hash and explicitly is not a licence grant. The owner must confirm the applicable public web-serving and redistribution rights; neither the filename nor embedding flags prove those rights.

## Multiple MEGA backup accounts / quota failover

Admin → Backup & Restore → Scheduled Auto-Backup → MEGA accounts: add/remove, enable/disable and reorder accounts; each has its own folder. Save MEGA accounts first, then Save Schedule. This list has a 50-account request/runtime safety cap (not fixed credential slots). Only active superadmins may read metadata/change credentials through `/api/admin/mega-accounts`; passwords never return from that endpoint. A blank password preserves the previous value only for the same ID and email; changing email requires a password. Deleted entries stop future use; existing MEGA files and legacy credential rows are not deleted. An explicitly saved empty list does NOT resurrect legacy credentials. Use only authorised accounts and comply with MEGA's terms; this feature does not change provider quotas or create accounts. The existing client authentication method does not support accounts requiring an MFA challenge; do not disable security on a personal account for this integration.

Before the first save the existing single-account email/password/folder is read as `legacy`. After saving, the private `backup_secrets.mega_accounts_v1` ordered JSON list supersedes legacy rows. `mega_rotation_v1` tracks the last verified account and sanitised attempt reasons. Both rows use existing RLS/private backup storage and enter the full encrypted backup along with every other secret; no schema migration/new table/environment key is needed. Keep private backups encrypted. Ordinary password-card and schedule loads no longer fetch MEGA password rows into the UI; the explicitly authorised full backup workflow still exports all secrets by design.

Each due backup builds ONE unchanged full archive. Upload starts with the last verified account (or first enabled account if absent/removed), cycles once through enabled accounts in configured order, prechecks storage, creates/reuses that account's folder, uploads the SAME ZIP bytes, then downloads the uploaded file as a stream and checks name, byte length and SHA-256. Storage/transfer quota, login, network/upload and verification errors record a failed attempt and try the next account; provider error text/credentials are not copied into history. No verified upload means no MEGA success and no MEGA completion marker. If Supabase is separately enabled its existing independently successful destination may still make the overall run partial. Runtime/timeout/transfer limits still apply, especially to large archives/many unreachable accounts; unlimited account failover in one Vercel invocation is not promised.

The existing configured per-folder post-success backup-copy retention remains: it runs ONLY after a verified upload, never before an upload to free space and never on an account that failed. Fallback does not overwrite/delete unrelated files or manufacture success. Account edits are audited as `MEGA_ACCOUNTS_UPDATED`; scheduler attempt summaries as `MEGA_BACKUP_FAILOVER`, with retry notes in Backup History/SMTP report context. All-accounts-failed uses the existing failed backup report/SMTP queue (delivery is not guaranteed). Metadata/state-write failures are surfaced as warnings, not as claims of durable telemetry.

Regression tests cover isolated full/quota/auth/upload/corrupt-content failover, sticky selection, disabled/empty lists, credential preservation/redaction, API permissions/origin/stale-save checks, and actual encrypted ZIP export/import of every account, folder and rotation state. Recovery tests separately materialize and build the archived source. No real MEGA upload, production database change, real SMTP message or deployment is performed by these tests. After deployment, save your additional account in Admin and verify an actual due backup plus SHA-256 verification/history; isolated tests do not establish production credentials, free space or recurring scheduler health.


## Sinhala conjunct shaping regression fix

The self-hosted Iskoola Pota face must cover BOTH Sinhala U+0D80–0DFF and join controls U+200C–200D, and precede Inter in the Sinhala-only font stack. Previously, the restricted font face excluded ZWJ/ZWNJ and the Latin face was first; this split shaping clusters and visibly broke words such as ක්‍රියාත්මක, ක්‍රියාකර, ප්‍රධාන and ශ්‍රී. Latin letters still resolve to Inter because the Sinhala face is Unicode-restricted. The original font file and all text/records are unchanged. Book and Tailwind/UI controls inherit the shared corrected Sinhala stack. No blanket letter-spacing/size/content replacements are applied.

`npm run test:typography` uses installed Playwright Chromium, actual repository font bytes and compiled Tailwind CSS, offline. It compares all unique joiner-bearing words from public/Admin Sinhala UI catalogs (plus regression examples) against the same original unrestricted font at five sizes/five weights, on desktop/mobile viewports, with Latin/font/language-toggle checks. The regular test/security suites also check the complete approved bilingual catalog's exact output and join-control preservation. These are rendering/integrity checks, not a claim of human linguistic review of every translation or browser/OS combination. Actual ZIP tests assert the fixed CSS and new regression source are exported; independent recovery builds check rebuildability.

The same page audit found a pre-existing member/voter notice crash when no notice setting was supplied: visibility used defaults, but translated text read the original undefined value. The component now uses the existing normaliser consistently for visibility, text and phone, preserving saved/disabled settings. Regression tests render the real notice component with missing/null/partial settings in both languages. No stored notice or database record is changed.

## Branded animated 404

Unknown routes retain Next's not-found handling and render a responsive, locale-aware recovery page: local CSS compass/orbit illustration, home/contact actions and service/news/member shortcuts. Both languages retain locale-prefixed destinations; there is no timed redirect, browser-history guessing, remote asset or animation package. Focus-visible styles and reduced-motion alternatives are included. `scripts/test-not-found.mts` covers the real component in both languages, correct links and reduced-motion rules. Browser verification must check actual unknown-route HTTP behavior, mobile overflow, locale changes, keyboard access and reduced-motion computed styles. No database change is required.

## Sinhala editorial and brand-spelling pass

The owner-approved brand spelling is **මැලිබන්**, not මාලිබන්. Seed business/service copy and canonical schema seed literals use it. Public business mapping, cards/heroes and knowledge answers correct this brand token only within Sinhala business/service presentation fields for `maliban-biscuits` / `maliban-kiri`. Existing database rows are not rewritten; contacts, personal names, original files, English names, slugs and URLs remain untouched. Old spellings remain accepted search aliases. Do not rerun the full schema merely to change a brand spelling.

The authored Sinhala public dictionary, shared public copy and Admin catalog received a targeted language-editing pass: membership instructions, registration/sign-in, directory labels, Gallery feedback, Gazette access/reader, live-chat instructions, page headings, default notices, administrative actions/statuses and mistranslated technical help. Examples include correcting the Gemini-name/astrology mistranslation, logo/footer help, application-vs-software wording, fuel stock terminology and an invalid foreign-script character in the privacy text. Public business/board headings and board chips now follow the selected locale; business-card actions and shared service/contact badges have Sinhala labels. No automatic remote translator or blanket rewriting of user-authored content was added. Brand names, file paths, API/SQL identifiers and necessary technical abbreviations stay recognisable. Saved announcements/notices, member records, messages and uploaded documents are not bulk-edited or linguistically certified by this pass.

`test-sinhala-copy.mts` checks real card/hero rendering with legacy brand rows, input immutability/private-contact preservation, search aliases, revised copy and hashes of the unchanged English Admin catalog/public dictionary. Existing Admin tests cover dynamic placeholders/count/private-value retention. The typography browser corpus also scans local public/Admin TSX sources alongside dictionaries for joiner-bearing words, comparing the original Iskoola Pota bytes offline on desktop/mobile. This is an extensive source/UI pass, not a guarantee that every future saved text, AI-generated reply or operating system has been human-proofread. Production deployment and authenticated live data workflows require separate verification; tests do not save records, send mail or upload backups.

Readability adjustments are narrowly scoped to Sinhala navigation, site-brand text, section badges and the business-hero kicker: slightly larger labels, vowel-mark line-height and normal tracking instead of Latin-style spaced lettering. English styles and original font bytes remain unchanged; no global letter-spacing override is used.

### Quota failover reliability update

The scheduler health GET reports `backupRevision: mega-quota-failover-v3` after this revision is deployed. This is a capability marker, not proof of a successful upload. Each account has a 90-second end-to-end deadline covering login, free-space lookup, folder creation, upload and SHA-256 readback. A non-settling SDK promise or logout no longer prevents the next enabled account from being attempted; late logins are closed without uploading. Cleanup/logout are bounded separately. Provider `-17`/`-24` quota errors (and temporary failures such as `-18`) during quota lookup use the underlying SDK promise API, avoiding the installed megajs 1.3.10 `getAccountInfo` callback's fall-through after an error. Raw error text and credentials remain excluded from attempt logs.

No schema change, new account or environment variable is needed for this code update. Existing saved enabled accounts are used automatically. The existing total hosting invocation limit still applies: 50 configured accounts does not promise 50 slow attempts in one invocation. Deploy the tested source to the production site, and make sure the existing timer targets that same site. A ZIP build/database statement timeout happens BEFORE account selection and must be resolved separately; changing MEGA accounts cannot fix it. Verify a real backup's second-account success, SHA-256 result and saved rotation state before calling production backup healthy. Offline quota/hang tests do not contact MEGA, prove free space or upload private data.

### Statement-timeout / timer destination repair

The production backup endpoint reports `adaptive-pages-mega-failover-v4` after this update is deployed. The full SQL exporter now runs at most two table reads concurrently, with sequential ordered pages per table instead of twelve concurrent page requests. `backup_file_runs`, cached image rows and original-file metadata start at ten rows per page; other tables start at 1,000. A PostgreSQL statement timeout retries the same offset at one tenth the page size, down to one row, and retains the reduced size for subsequent pages. Exact row counts and unique primary keys are required; permissions, missing data/counts, pagination duplicates/truncation or a persistent one-row timeout still stop the backup. No table, file inventory, private data or workbook is omitted to manufacture success. Smaller pages reduce payload/read pressure but cannot guarantee that an overloaded database or a single oversized row will fit the provider's limits.

The existing secret-free `supabase/scheduled-backup.sql` installer now targets `https://panduwasnuwarampcs.vercel.app/api/scheduled-backup`, replacing the obsolete hostname. As database owner, run the complete current installer once in Supabase SQL Editor, then check Admin's timer status. It replaces the timer functions and repairs the single cron job, reads the existing private cron secret, and does not force a backup, reset account configuration or delete user/member/history records. Merely deploying code does NOT rewrite a previously installed database function. Do not paste passwords, tokens or a service-role key into the installer. A health revision only proves the code capability; verify a later complete ZIP/upload and SHA-256 result before calling backup healthy.
