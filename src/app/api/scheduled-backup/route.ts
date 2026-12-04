import {attachFileEvidence} from '@/lib/backup-file-evidence';
// ============================================================================
//  POST /api/scheduled-backup — නියමිත දවස්/වෙලාවට auto backup (server only)
//  · Supabase pg_cron එක විනාඩි 15කට වරක් මේ route එක කැඳවයි
//    (x-backup-secret header එක backup_secrets හි backup_cron_secret විය යුතුයි).
//  · දවස/වෙලාව Admin → Backup & Restore settings අනුවයි (ශ්‍රී ලංකා වේලාව).
//  · Backup = MANUAL backup එකට සම්පූර්ණයෙන්ම සමාන FULL ZIP එකමයි
//    (schema.sql + database.sql — logins/passwords + images base64 + tables 28ම
//    + Registers XLSX/CSV + manifest + RECOVERY). එකම generateBackupZip()
//    builder එක service-role client එකකින් දුවන නිසා කිසිවක් අඩු වෙන්නේ නෑ.
//  · ගමනාන්ත: Supabase private 'backups' bucket එක සහ/හෝ MEGA folder එක.
//  · රහස් (cron secret, MEGA email/password, encryption password) backup_secrets
//    එකේ — server එක service-role key එකෙන් විතරක් කියවයි; browser එකට එන්නේ නෑ.
//  · settings වල encrypt on නම් ZIP එක Encryption Password එකෙන් encrypt වෙනවා
//    (manual encrypted backup එක වගේම Admin Import එකෙන් restore කළ හැක).
// ============================================================================

import {randomUUID} from 'node:crypto';
import {buildBackupFileInventory,originalFileNames,type BackupFileItem} from '@/lib/backup-file-status';
import {saveBackupFileRun} from '@/lib/backup-status-history';
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import ws from "ws";
import { recordBackupRuntime } from "@/lib/backup-diagnostics";
import type { MediaAudit } from "@/lib/backup-media-audit";
import { readRemoteMedia } from "@/lib/backup-media-server";
import { generateBackupZip, type BackupClient } from "@/lib/backup";
import { BACKUP_HISTORY_KEEP, backupHistoryIdsToPrune } from "@/lib/backup-utils";
import { formatFileSize, type BackupReportInput } from "@/lib/backup-report";
import { routeEmailsServer } from "@/lib/mail-routes-server";
import { enqueueBackupReport, flushBackupReportQueue, backupMailHistoryLabel } from "@/lib/backup-mail-queue";
import {
  autoBackupFileName,
  backupDueDecision,
  lkMidnightMs,
  parseScheduleSettings,
  parseScheduleSecrets,
  nextRunLabel,
  SCHEDULE_LAST_SUCCESS_KEY,
  SCHEDULE_SECRET_KEYS,
  SCHEDULE_SETTING_KEYS,
  type BackupScheduleSettings,
} from "@/lib/scheduled-backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// FULL ZIP එක හදලා upload කරන්න විනාඩි කිහිපයක් යන්න පුළුවන් — 60s මදි (504 timeout වෙනවා)
export const maxDuration = 300;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const SUPA_BASE = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
const ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

function svcHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, ...extra };
}

async function restGet(path: string, key: string): Promise<unknown[] | null> {
  if (!SUPA_BASE || !key) return null;
  try {
    const res = await fetch(`${SUPA_BASE}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

async function loadSchedule(): Promise<BackupScheduleSettings> {
  const keys = Object.values(SCHEDULE_SETTING_KEYS).join(",");
  const rows = (await restGet(
    `system_settings?select=key,value&key=in.(${keys})`,
    SERVICE_KEY || ANON_KEY
  )) as { key: string; value: string }[] | null;
  const map = new Map((rows ?? []).map((r) => [r.key, r.value]));
  return parseScheduleSettings((k) => map.get(k));
}

/** auto backup එක encrypt කරන password key එක — manual backup එකේ එකමයි */
const ENCRYPTION_SECRET_KEY = "backup_encryption_password";

async function loadSecrets(): Promise<{ cronSecret: string; megaEmail: string; megaPassword: string; encryptionPassword: string }> {
  const keys = [...Object.values(SCHEDULE_SECRET_KEYS), ENCRYPTION_SECRET_KEY].join(",");
  const rows = (await restGet(`backup_secrets?select=key,value&key=in.(${keys})`, SERVICE_KEY)) as
    | { key: string; value: string }[]
    | null;
  return parseScheduleSecrets(rows ?? []);
}

/** අන්තිම සාර්ථක scheduled backup එකේ **ISO වේලාව** — history එක prune වුණත් hidden setting එකෙන් මතකයි. */
async function lastScheduledSuccessAt(): Promise<string | null> {
  const [historyRows, settingRows] = await Promise.all([
    restGet(
      "backup_history?select=created_at&action=eq.scheduled&status=in.(success,partial)&order=created_at.desc&limit=1",
      SERVICE_KEY
    ) as Promise<{ created_at: string }[] | null>,
    restGet(
      `system_settings?select=value&key=eq.${SCHEDULE_LAST_SUCCESS_KEY}&limit=1`,
      SERVICE_KEY || ANON_KEY
    ) as Promise<{ value: string }[] | null>,
  ]);

  const stored = settingRows?.[0]?.value?.trim() ?? "";
  // අලුත් අගය = ISO වේලාව · පරණ අගය = "yyyy-mm-dd" (එදා LK රෑ 12:00 ලෙස ගනී)
  const storedMs = /^\d{4}-\d{2}-\d{2}$/.test(stored)
    ? lkMidnightMs(stored)
    : Number.isFinite(Date.parse(stored))
      ? Date.parse(stored)
      : null;
  const historyIso = historyRows?.[0]?.created_at;
  const historyMs = historyIso && Number.isFinite(Date.parse(historyIso)) ? Date.parse(historyIso) : null;

  const best = [storedMs, historyMs].filter((v): v is number => v != null && Number.isFinite(v));
  if (!best.length) return null;
  return new Date(Math.max(...best)).toISOString();
}

/** run lock එක ගලවනවා (success/fail දෙකේදීම) */
async function clearRunLock(): Promise<void> {
  try {
    await fetch(`${SUPA_BASE}/rest/v1/system_settings?key=eq.backup_schedule_running_at`, {
      method: "PATCH",
      headers: svcHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
      body: JSON.stringify({ value: "0" }),
      cache: "no-store",
    });
  } catch {
    /* lock එක ඉතුරු වුණත් විනාඩි 12කින් ඉබේම නිදහස් වේ */
  }
}

async function storeLastScheduledSuccessDate(iso: string): Promise<void> {
  try {
    await fetch(`${SUPA_BASE}/rest/v1/system_settings`, {
      method: "POST",
      headers: svcHeaders({ "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({ key: SCHEDULE_LAST_SUCCESS_KEY, value: iso }),
      cache: "no-store",
    });
  } catch {
    /* history එක තිබෙන නිසා backup එක නවත්වන්නේ නෑ */
  }
}

// ── FULL backup ZIP — manual Download එක හදන builder එකමයි (service-role) ──
// encryptPassword දීලා ඇත්නම් database.sql එක manual encrypted backup එක වගේම
// AES-GCM වලින් encrypt වෙනවා → Import එකේදී ඒ password එකම දීලා restore කළ හැක.
async function buildFullBackupZip(
  encryptPassword = "",
  assetBaseUrl?: string, // Format v3: public assets fetch කරන්න මේ request එකේම origin එක
  cronSecret = "", // schema.sql embed කරන්න /api/backup/schema වලට (server-backup auth)
  backupName = "automatic-backup.zip"
): Promise<{ inventoryRecorded:boolean; zip: Buffer; totalRows: number; tables: number; images: number; mediaCoverage: NonNullable<BackupReportInput["mediaCoverage"]> }> {
  const sb = createClient(SUPA_BASE, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Node runtime එකේ realtime init එකට ws ඕනේ (අපි realtime පාවිච්චි කරන්නේ නෑ)
    realtime: { transport: ws as never },
  });
  let meta: { tableCounts: Record<string, number>; imageCount: number; mediaAudit?: MediaAudit } = { tableCounts: {}, imageCount: 0 };
  const runId=randomUUID();let inventory:BackupFileItem[]=[];
  await saveBackupFileRun(sb,{id:runId,action:'scheduled',name:backupName,phase:'reading',revision:1,files:[]});
  let blob:Blob;
  try{blob = await generateBackupZip(() => {}, {
    client: sb as unknown as BackupClient,
    encryptPassword: encryptPassword || undefined,
    assetBaseUrl,
    cronSecret: cronSecret || undefined,
    readMedia: async (url) => { const media = await readRemoteMedia(url); return { b64: media.bytes.toString("base64"), type: media.type }; },
    onInventory:(paths,mediaPaths,originalFiles,evidence)=>{inventory=attachFileEvidence(buildBackupFileInventory(paths,mediaPaths,originalFileNames(originalFiles)),evidence);},
    onMeta: (m) => {
      meta = m;
    },
  });}catch(error){await saveBackupFileRun(sb,{id:runId,action:'scheduled',name:backupName,phase:'failed',revision:2,files:inventory});throw error;}
  const inventoryRecorded=await saveBackupFileRun(sb,{id:runId,action:'scheduled',name:backupName,phase:'exported',revision:2,files:inventory});
  const zip = Buffer.from(await blob.arrayBuffer());
  const totalRows = Object.values(meta.tableCounts).reduce((a, b) => a + b, 0);
  return { inventoryRecorded,zip, totalRows, tables: Object.keys(meta.tableCounts).length, images: meta.imageCount, mediaCoverage: { files: meta.mediaAudit?.totalFiles ?? 0, board: meta.mediaAudit?.groups.find((g) => g.category === "board")?.captured ?? 0, bot: meta.mediaAudit?.groups.find((g) => g.category === "bot")?.captured ?? 0, templates: meta.mediaAudit?.groups.find((g) => g.category === "templates")?.captured ?? 0, gazettes: meta.mediaAudit?.groups.find((g) => g.category === "gazettes")?.captured ?? 0, missing: meta.mediaAudit?.groups.reduce((n, g) => n + g.missing, 0) ?? 0 } };
}

// ── Supabase Storage destination ──
async function uploadToSupabase(fileName: string, zip: Buffer, keep: number): Promise<void> {
  const path = `auto/${fileName}`;
  const res = await fetch(`${SUPA_BASE}/storage/v1/object/backups/${path}`, {
    method: "POST",
    headers: svcHeaders({ "Content-Type": "application/zip", "x-upsert": "true" }),
    body: new Uint8Array(zip),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Supabase storage upload failed (${res.status})`);
  // verify — upload එකට පස්සේ file එක ඇත්තටම bucket එකේ තියෙනවද?
  try {
    const listRes = await fetch(`${SUPA_BASE}/storage/v1/object/list/backups`, {
      method: "POST",
      headers: svcHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefix: `auto/${fileName}`, limit: 5 }),
      cache: "no-store",
    });
    if (listRes.ok) {
      const files = (await listRes.json()) as { name: string }[];
      if (files.length && !files.some((f) => f.name === fileName)) {
        throw new Error(`Supabase verify failed — "${fileName}" bucket එකේ හමු වුණේ නෑ`);
      }
    }
  } catch (e) {
    if (String((e as Error).message).includes("verify failed")) throw e;
    /* list එක fail වුණත් upload එක සාර්ථක — නවත්තන්නේ නෑ */
  }

  // අලුත්ම keep ගාණ තියාගෙන පරණ ඒවා මකයි
  // (keep 350 වෙනකම් දෙන්න පුළුවන් නිසා list එක පිටු ගණනාවකින් කියවයි — Supabase
  //  එකේ එක list එකක උපරිමය 1000ක් නිසා pagination ඕනේ)
  try {
    const need = Math.max(keep + 25, 200);
    const names: string[] = [];
    for (let offset = 0; offset < Math.max(need, 1000); offset += 500) {
      const listRes = await fetch(`${SUPA_BASE}/storage/v1/object/list/backups`, {
        method: "POST",
        headers: svcHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          prefix: "auto",
          limit: 500,
          offset,
          sortBy: { column: "name", order: "desc" },
        }),
        cache: "no-store",
      });
      if (!listRes.ok) break;
      const page = (await listRes.json()) as { name: string }[];
      names.push(...page.map((f) => f.name));
      if (page.length < 500) break;
    }
    const stale = [...new Set(names)]
      .filter((n) => n.startsWith("mpcs-full-backup-") || n.startsWith("database-"))
      .sort((a, b) => b.localeCompare(a)) // අලුත්ම මුලට (filename එකේ දිනය තියෙන නිසා)
      .slice(keep)
      .map((n) => `auto/${n}`);
    if (stale.length) {
      await fetch(`${SUPA_BASE}/storage/v1/object/backups`, {
        method: "DELETE",
        headers: svcHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ prefixes: stale }),
        cache: "no-store",
      });
    }
  } catch {
    /* cleanup අසාර්ථක වුණත් backup එක හරි */
  }
}

// ── MEGA destination ──
type MegaFileLike = {
  name: string | null;
  directory: boolean;
  timestamp?: number;
  children?: MegaFileLike[];
  reload?: (deep?: boolean) => Promise<unknown>;
  loadAttributes?: () => Promise<unknown>;
  upload: (opts: { name: string; size: number }, source: Buffer) => { complete: Promise<MegaFileLike> };
  mkdir: (name: string) => Promise<MegaFileLike>;
  delete: (permanent?: boolean) => Promise<void>;
};
type MegaStorageLike = {
  ready: Promise<MegaStorageLike>;
  root: MegaFileLike;
  mkdir: (name: string) => Promise<MegaFileLike>;
  close: () => Promise<void>;
};

/** MEGA root/folder එකේ children refresh කරනවා — list එක හිස් නම් reload කරලා ආයෙ බලයි */
async function megaChildren(folder: MegaFileLike): Promise<MegaFileLike[]> {
  const reload = (folder as unknown as { reload?: (deep?: boolean) => Promise<unknown>; loadAttributes?: () => Promise<unknown> });
  try {
    if (reload.reload) await reload.reload();
    else if (reload.loadAttributes) await reload.loadAttributes();
  } catch {
    /* reload බැරි වුණත් දැනට තියෙන list එකෙන් යනවා */
  }
  return folder.children ?? [];
}

/**
 * MEGA upload — "MPCS Backups" folder එක **හොයාගෙන** ඒකට upload කරයි.
 * (කලින් `root.children` හිස් නම් — MEGA root list එක lazy load නිසා —
 *  එකම නමින් අලුත් folder එකක් හැදිලා backup එක වෙන folder එකකට යන ප්‍රශ්නය තිබ්බා.
 *  දැන් reload කරලා බලනවා, හම්බුණොත් ඒකම පාවිච්චි කරනවා. upload එකට පස්සේ
 *  නැවත list කරලා file එක ඇත්තටම තියෙනවද verify කරනවා — නැත්නම් error.)
 */
async function uploadToMega(
  email: string,
  password: string,
  folderName: string,
  fileName: string,
  zip: Buffer,
  keep: number
): Promise<{ folder: string }> {
  const mega = (await import("megajs")) as unknown as {
    Storage: new (opts: { email: string; password: string; keepalive?: boolean }) => MegaStorageLike;
  };
  const openStorage = async () =>
    await new mega.Storage({ email, password, keepalive: false }).ready;
  let storage = await openStorage();
  try {
    // ① folder එක හොයනවා (children reload කරලා) — නැත්නම් අලුතින් හදනවා
    let root = await megaChildren(storage.root);
    let candidates = root.filter((f) => f.directory && (f.name ?? "") === folderName);
    // එකම නමින් folders කිහිපයක් තිබ්බොත් (පරණ duplicate) → files වැඩිම එක තෝරනවා
    let folder = candidates[0];
    if (candidates.length > 1) {
      let best = -1;
      for (const c of candidates) {
        const kids = await megaChildren(c);
        if (kids.length > best) {
          best = kids.length;
          folder = c;
        }
      }
    }
    if (!folder) folder = await storage.mkdir(folderName);
    // ② upload (එක වරක් fail වුණොත් MEGA session එක අලුතින් අරගෙන ආයෙ එක වරක්)
    const put = async (f: MegaFileLike) => {
      await f.upload({ name: fileName, size: zip.length }, zip).complete;
    };
    try {
      await put(folder);
    } catch {
      try {
        await storage.close();
      } catch {
        /* ignore */
      }
      storage = await openStorage();
      root = await megaChildren(storage.root);
      candidates = root.filter((f) => f.directory && (f.name ?? "") === folderName);
      folder = candidates[0] ?? (await storage.mkdir(folderName));
      await put(folder);
    }
    // ③ verify — folder එකේ ඇත්තටම අලුත් file එක තියෙනවද?
    const after = await megaChildren(folder);
    const mine = after
      .filter((f) => !f.directory)
      .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0) || String(b.name).localeCompare(String(a.name)));
    if (!mine.some((f) => f.name === fileName)) {
      throw new Error(`MEGA verify failed — "${fileName}" folder එකේ හමු වුණේ නෑ`);
    }
    // ④ පරණ ඒවා (keep ගාණට වඩා) මකනවා
    const autoFiles = mine.filter(
      (f) => (f.name ?? "").startsWith("mpcs-full-backup-") || (f.name ?? "").startsWith("database-")
    );
    for (const stale of autoFiles.slice(keep)) {
      try {
        await stale.delete(true);
      } catch {
        /* එක file එකක් මකන්න බැරි වුණත් දිගටම යනවා */
      }
    }
    const dupNote = candidates.length > 1 ? ` (folders ${candidates.length})` : "";
    return { folder: `${folderName}${dupNote}` };
  } finally {
    try {
      await storage.close();
    } catch {
      /* ignore */
    }
  }
}

async function pruneBackupHistory(): Promise<void> {
  try {
    const rows = (await restGet(
      "backup_history?select=id,created_at&order=created_at.desc,id.desc&limit=1000",
      SERVICE_KEY
    )) as { id: string; created_at: string }[] | null;
    const staleIds = backupHistoryIdsToPrune(rows ?? [], BACKUP_HISTORY_KEEP);
    if (staleIds.length === 0) return;
    await fetch(`${SUPA_BASE}/rest/v1/backup_history?id=in.(${staleIds.join(",")})`, {
      method: "DELETE",
      headers: svcHeaders({ Prefer: "return=minimal" }),
      cache: "no-store",
    });
  } catch {
    /* cleanup අසාර්ථක වුණත් backup එක හරි */
  }
}

async function recordHistory(input: {
  fileName: string;
  fileSize: number;
  tables: number;
  rows: number;
  status: string;
  detail: string;
  encrypted?: boolean;
}): Promise<void> {
  try {
    const res = await fetch(`${SUPA_BASE}/rest/v1/backup_history`, {
      method: "POST",
      headers: svcHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
      body: JSON.stringify({
        action: "scheduled",
        actor_name: "Scheduled Auto-Backup",
        actor_role: "system",
        file_name: input.fileName,
        file_size: input.fileSize,
        encrypted: !!input.encrypted,
        tables_count: input.tables,
        rows_count: input.rows,
        status: input.status,
        detail: input.detail,
      }),
      cache: "no-store",
    });
    if (res.ok) await pruneBackupHistory();
  } catch {
    /* history නැතත් backup එක හරි */
  }
}

/**
 * 📧 Auto Backup Report ලිපින — Admin → Emails → “Auto Backup Reports” card එකෙන්
 * (mail_route_backup_1..10). එකක්වත් දාලා නැත්නම් contact_email_1/2 වලට යයි.
 */
async function loadBackupReportEmails(): Promise<string[]> {
  return routeEmailsServer("backup");
}

/** GET — Admin card එකේ status එකට (රහස් කිසිවක් එවන්නේ නෑ) */
export async function GET() {
  if (!SERVICE_KEY) return json({ ok: true, serverConfigured: false, cronReady: false, megaConfigured: false, encryptionConfigured: false });
  const [settings, secrets] = await Promise.all([loadSchedule(), loadSecrets()]);
  return json({
    ok: true,
    serverConfigured: true,
    backupRevision: "encrypted-media-timer-v2",
    serverTime: new Date().toISOString(),
    cronReady: Boolean(secrets.cronSecret),
    megaConfigured: Boolean(secrets.megaEmail && secrets.megaPassword),
    encryptionConfigured: Boolean(secrets.encryptionPassword),
    enabled: settings.enabled,
  });
}

export async function POST(req: NextRequest) {
  if (!SUPA_BASE || !SERVICE_KEY) return json({ ok: false, reason: "server_not_configured" }, 500);

  const secrets = await loadSecrets();
  const provided = (req.headers.get("x-backup-secret") ?? "").trim();
  if (!secrets.cronSecret || provided !== secrets.cronSecret) {
    return json({ ok: false, reason: "unauthorized" }, 401);
  }

  let force = false;
  try {
    const body = (await req.json()) as { force?: unknown } | null;
    force = body?.force === true;
  } catch {
    /* body නැති cron call එකක් වෙන්න පුළුවන් */
  }

  const observedAt = new Date().toISOString();
  const observe = (phase: string, extra: Parameters<typeof recordBackupRuntime>[3] = {}) => recordBackupRuntime(force, observedAt, phase, extra);
  await observe("received");
  // Drain saved reports even when no backup is due. SMTP failures must not rebuild the ZIP.
  let retryWarning = "";
  try { await flushBackupReportQueue({ limit: 1 }); }
  catch (error) { retryWarning = (error as Error).message; }

  const settings = await loadSchedule();

  // 🔒 එකම වෙලාවේ runs දෙකක් දුවන්න දෙන්නේ නෑ (cron එක විනාඩි 15කට වරක් වැටෙන නිසා
  //    විනාඩි 15ට වඩා යන run එකක් තිබ්බොත් දෙපාරක් upload වෙන්න පුළුවන්).
  if (!force) {
    const lockRows = (await restGet(
      "system_settings?select=value&key=eq.backup_schedule_running_at&limit=1",
      SERVICE_KEY || ANON_KEY
    )) as { value: string }[] | null;
    const startedMs = Number(lockRows?.[0]?.value ?? 0);
    if (Number.isFinite(startedMs) && startedMs > 0 && Date.now() - startedMs < 12 * 60_000) {
      await observe("skipped", { reason: "already_running" });
      return json({ ok: true, skipped: true, reason: "already_running" });
    }
  }
  await fetch(`${SUPA_BASE}/rest/v1/system_settings`, {
    method: "POST",
    headers: svcHeaders({ "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify({ key: "backup_schedule_running_at", value: String(Date.now()) }),
    cache: "no-store",
  }).catch(() => undefined);

  try {
  if (!force) {
    const last = await lastScheduledSuccessAt();
    const decision = backupDueDecision(settings, last);
    if (!decision.due) {
      await observe("skipped", { reason: decision.reason });
      return json({
        ok: true,
        skipped: true,
        reason: decision.reason,
        slotAt: decision.slotAt,
        nextRun: decision.nextAt,
      });
    }
  } else if (!settings.toSupabase && !settings.toMega) {
    await observe("failed", { reason: "no_destination" });
    return json({ ok: false, reason: "no_destination" }, 400);
  }

  const fileName = autoBackupFileName();
  await observe("building", { file: fileName });
  const startedAt = Date.now();
  // 🔒 settings වල encrypt on නම් manual එකේ Encryption Password එකම පාවිච්චි කරයි.
  // Encryption ON must fail closed if its password is missing. Never upload a plaintext fallback.
  const encPw = settings.encrypt ? secrets.encryptionPassword : "";
  const encrypted = Boolean(encPw);
  const encryptWarning = "";
  // Auto ZIP එක හදන්න කලින්ම පරණ History clean කරයි — එවිට MEGA/Supabase එකට යන
  // backup file එක ඇතුළේත් තියෙන්නේ අලුත්ම history 5 විතරයි.
  await pruneBackupHistory();
  let built: Awaited<ReturnType<typeof buildFullBackupZip>>;
  try {
    if (settings.encrypt && !encPw) throw new Error("Encryption is ON but the saved encryption password is missing; plaintext upload blocked");
    built = await buildFullBackupZip(encPw, req.nextUrl.origin, secrets.cronSecret,fileName);
  } catch (e) {
    const detail = `FULL ZIP build failed: ${(e as Error).message}`;
    let queueKey = "";
    try {
      queueKey = await enqueueBackupReport({ status: "failed", source: "auto", fileName, fileSize: 0,
        durationMs: Date.now() - startedAt, failures: [detail], encrypted,
        schedule: `Every ${settings.intervalHours}h from save time (${nextRunLabel(settings)})` }, await loadBackupReportEmails(), detail);
    } catch { /* history below records that the report could not be queued */ }
    await recordHistory({ fileName, fileSize: 0, tables: 0, rows: 0, status: "failed",
      detail: `${detail} · Email report: ${queueKey ? "PENDING SMTP" : "queue write failed"}`, encrypted });
    if (queueKey) await flushBackupReportQueue({ key: queueKey }).catch(() => undefined);
    await observe("failed", { reason: "build_failed", file: fileName });
    return json({ ok: false, reason: "build_failed", detail }, 500);
  }

  // ගමනාන්ත දෙකම ඇත්නම් සමගාමීව upload කරයි (වේගය වැඩි වෙන්න)
  const done: string[] = [];
  const failed: string[] = [];
  const uploads: Promise<void>[] = [];
  if (settings.toSupabase) {
    uploads.push(
      uploadToSupabase(fileName, built.zip, settings.keepCount)
        .then(() => void done.push("Supabase"))
        .catch((e: Error) => void failed.push(`Supabase: ${e.message}`))
    );
  }
  if (settings.toMega) {
    if (secrets.megaEmail && secrets.megaPassword) {
      uploads.push(
        uploadToMega(secrets.megaEmail, secrets.megaPassword, settings.megaFolder, fileName, built.zip, settings.keepCount)
          .then((r) => void done.push(`MEGA${r?.folder ? ` (${r.folder})` : ""}`))
          .catch((e: Error) => void failed.push(`MEGA: ${e.message}`))
      );
    } else {
      failed.push("MEGA: email/password save කරලා නෑ");
    }
  }
  await Promise.all(uploads);

  const status = done.length && !failed.length ? "success" : done.length ? "partial" : "failed";
  const detail = [
    force
      ? "Manual test run"
      : `Every ${settings.intervalHours}h from save time (${nextRunLabel(settings)})`,
    `Media verified: Board ${built.mediaCoverage.board}, Bot ${built.mediaCoverage.bot}, Templates ${built.mediaCoverage.templates}, Gazette PDFs ${built.mediaCoverage.gazettes ?? 0}, missing ${built.mediaCoverage.missing}`,
    ...(!built.inventoryRecorded?['Backup Status inventory NOT saved; check history SQL/setup/access.']:[]),
    `FULL ZIP = manual backup (schema + logins + ${built.images} images + registers)`,
    encrypted ? "🔒 Encrypted (Encryption Password)" : "Not encrypted",
    encryptWarning,
    done.length ? `Saved to: ${done.join(" + ")}` : "",
    failed.length ? `Failed: ${failed.join("; ")}` : "",
    `Took ${Math.round((Date.now() - startedAt) / 1000)}s`,
  ]
    .filter(Boolean)
    .join(" · ");

  // Commit the completion marker and report to durable storage before attempting SMTP.
  // Upload completion immediately triggers a report in THIS request, not the next backup slot.
  const report: BackupReportInput = {
    status: status as "success" | "partial" | "failed", source: "auto", fileName,
    fileType: encrypted ? "ZIP — Full backup (encrypted database.sql + schema.sql + registers + site files)"
      : "ZIP — Full backup (database.sql + schema.sql + registers + site files)",
    fileSize: built.zip.length, durationMs: Date.now() - startedAt,
    destinations: done, failures: failed, rows: built.totalRows, tables: built.tables, images: built.images, mediaCoverage: built.mediaCoverage,
    encrypted, schedule: force ? "Manual test run" : `Every ${settings.intervalHours}h from save time (${nextRunLabel(settings)})`,
  };
  let queueKey = "";
  let emailOutcome = { sent: 0, pending: true, error: "" };
  try { queueKey = await enqueueBackupReport(report, await loadBackupReportEmails(), detail); }
  catch (error) { emailOutcome.error = `Report queue failed: ${(error as Error).message}`; }
  await recordHistory({ fileName, fileSize: built.zip.length, tables: built.tables, rows: built.totalRows,
    status, detail: `${detail} · ${backupMailHistoryLabel(emailOutcome)}`, encrypted });
  if (done.length) await storeLastScheduledSuccessDate(new Date().toISOString());
  if (queueKey) {
    try { emailOutcome = await flushBackupReportQueue({ key: queueKey }); }
    catch (error) { emailOutcome.error = (error as Error).message; }
  }
  const reportSent = emailOutcome.sent;
  const reportError = emailOutcome.error;

  await observe(done.length ? "saved" : "failed", { reason: status, file: fileName, emailAccepted: emailOutcome.sent, emailPending: emailOutcome.pending });
  if (!done.length) return json({ ok: false, reason: "upload_failed", detail }, 500);
  return json({
    ok: true,
    file: fileName,
    fileStatusHistoryRecorded:built.inventoryRecorded,
    size: built.zip.length,
    sizeFormatted: formatFileSize(built.zip.length),
    rows: built.totalRows,
    tables: built.tables,
    images: built.images,
    mediaCoverage: built.mediaCoverage,
    seconds: Math.round((Date.now() - startedAt) / 1000),
    encrypted,
    destinations: done,
    emailReportsSent: reportSent,
    emailReportMethod: reportSent ? "smtp" : "none",
    emailReportPending: emailOutcome.pending,
    emailReportDelivery: "unconfirmed",
    emailReportError: reportError,
    warnings: [encryptWarning, retryWarning, ...failed, ...(emailOutcome.pending ? [`Backup saved, but report email is pending: ${reportError || "SMTP retry queued"}`] : [])].filter(Boolean),
  });
  } catch (error) { await observe("failed", { reason: "unexpected_error" }); throw error; }
  finally { await clearRunLock(); }
}
