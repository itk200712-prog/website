"use client";
import { AdminText, useAdminLocale } from "@/lib/admin-locale";

import { readAuthPackets, restoreAuthPackets, type AuthPacket } from "@/lib/backup-auth-client";
import {attachFileEvidence,describeBackupMedia} from '@/lib/backup-file-evidence';
import {BackupStatusSession,useBackupStatusSession} from '@/components/backup-status-session';
import {applyRestoreFileEvent,beginFileRestore,buildBackupFileInventory,finishFileRestore,originalFileNames,originalNamesFromInserts} from '@/lib/backup-file-status';
import { openBackupArchive } from "@/lib/backup-whole-archive";

import { verifyBackupArchive } from "@/lib/backup-archive-security";
import { ENCRYPTED_MEDIA_PATH, decryptMediaPackage, verifyMediaPackageMatchesSql } from "@/lib/backup-encrypted-media";
import { repairBackupTimer } from "@/lib/backup-timer";

// ============================================================================
// Backup & Restore — SUPERADMIN ONLY
// Download = full-site ZIP (database.sql + schema.sql + registers) — password gated
// Import = full restore from ZIP/.sql (password gated)
// Download / Import / Encryption — passwords තුනම වෙන වෙනම, superadmin ට පමණයි පේන්නේ
// Backup History — කවුද, කවදාද, වෙලාව කීයද කියා download/import සටහන් site එකේම save වේ
// ============================================================================

import { useEffect, useState } from "react";
import {
  CalendarClock, Copy, DatabaseBackup, Download, Eye, EyeOff, History, KeyRound, Play, RefreshCw, ShieldCheck, Trash2, UploadCloud, Save,
} from "lucide-react";
import { AdminTopbar, useNotice } from "@/components/admin";
import { authedClient } from "@/lib/supabase/client";
import {
  BACKUP_TABLES, deleteBackupHistoryEntry, generateBackupZip, getBackupHistory, getBackupSecrets, parseBackupSql, pruneBackupHistory, recordBackupHistory,
  restoreBackup, setBackupSecret, verifyRestore, type BackupHistoryEntry,
} from "@/lib/backup";
import {
  BACKUP_FORMAT_VERSION, BACKUP_HISTORY_KEEP, decryptBackupText, isEncryptedBackupText, sha256Hex, summarizeInserts, readBackupTableCounts,
  type BackupManifest, type ParsedInsert,
} from "@/lib/backup-utils";
import {
  buildCronSql, DEFAULT_SCHEDULE, lkDateParts, MAX_KEEP_COPIES, MIN_KEEP_COPIES, nextRunLabel, normalizeScheduleHours, parseScheduleSettings,
  upcomingRunTimes, SCHEDULE_HOUR_OPTIONS,
  SCHEDULE_SECRET_KEYS, SCHEDULE_SETTING_KEYS, scheduleSettingsRows, type BackupScheduleSettings,
} from "@/lib/scheduled-backup";
import { BackupMediaPreview } from "@/components/backup-media-preview";
import { inspectBackupMedia, type CapturedMedia, type MediaAudit } from "@/lib/backup-media-audit";
import { PUBLIC_ASSET_FILES } from "@/lib/public-assets.generated";
import type { BackupDiagnostics } from "@/lib/backup-diagnostics";
import { logActivity } from "@/lib/activity";
import {
  BACKUP_COVERAGE, buildCoverageReport, type CoverageReport, type CoverageRow,
} from "@/lib/backup-coverage";
import { buildBackupReportEmail, formatFileSize as formatBackupFileSize } from "@/lib/backup-report";
import { getRouteEmails } from "@/lib/mail-routes";

function formatFileSize(size?: number | null): string {
  if (size == null || !Number.isFinite(size)) return "—";
  return formatBackupFileSize(size);
}

function formatHistoryTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-GB", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export default function AdminBackupPage() {
  return <BackupStatusSession><BackupRestorePage/></BackupStatusSession>;
}

function BackupRestorePage() {
  const { text: adminText } = useAdminLocale();
  const { show, node } = useNotice();
  const {fileItems,setFileItems,setStatusBackupName,setFilePhase,busy,setBusy,startStatusRun}=useBackupStatusSession();
  const [role, setRole] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<{ download: string; importPw: string; encryption: string } | null>(null);
  const [showPw, setShowPw] = useState(false);

  const [dlPw, setDlPw] = useState("");
  const [imPw, setImPw] = useState("");
  const [anim, setAnim] = useState<{ pct: number; msg: string; done: boolean } | null>(null);

  const [newDl, setNewDl] = useState("");
  const [newIm, setNewIm] = useState("");
  const [newEnc, setNewEnc] = useState("");

  const [encryptDl, setEncryptDl] = useState(true); // 🔒 වෙනම Encryption password එකෙන් encrypt කරන්නද
  const [encPw, setEncPw] = useState(""); // encrypted backup import එකට
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [history, setHistory] = useState<BackupHistoryEntry[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deletingHistoryId, setDeletingHistoryId] = useState<string | null>(null);
  const [pruningHistory, setPruningHistory] = useState(false);
  const [intervalDays, setIntervalDays] = useState(7);
  // 📅 Scheduled auto-backup (දවස් ගාණ + වෙලාව + Supabase/MEGA)
  const [sch, setSch] = useState<BackupScheduleSettings>(DEFAULT_SCHEDULE);
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [megaEmail, setMegaEmail] = useState("");
  const [megaPwInput, setMegaPwInput] = useState("");
  const [megaPwSaved, setMegaPwSaved] = useState(false);
  const [cronSecret, setCronSecret] = useState("");
  const [showCronSql, setShowCronSql] = useState(false);
  const [savingSch, setSavingSch] = useState(false);
  const [repairingTimer, setRepairingTimer] = useState(false);
  async function repairTimer() {
    setRepairingTimer(true);
    try { await repairBackupTimer(await authedClient()); show("✅ Database timer install/repair තහවුරු කළා. මෙය backup/email සාර්ථක බවට සාක්ෂියක් නොවේ; ඊළඟ due slot එකෙන් run වීම Live status තුළ පරීක්ෂා කරන්න."); }
    catch (e) { setShowCronSql(true); show(`⚠ ${(e as Error).message}`); }
    finally { setRepairingTimer(false); await checkBackupDiagnostics(); }
  }
  const [testingSch, setTestingSch] = useState(false);
  const [safetyFirst, setSafetyFirst] = useState(true); // 🛡 import එකට කලින් auto safety-backup
  const [confirmText, setConfirmText] = useState("");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  // 📋 Coverage — site එකේ හැම කොටසක්ම backup එකට එනවද (user/admin/login/images/excel…)
  const [coverage, setCoverage] = useState<CoverageReport | null>(null);
  // 📧 Auto Backup Report email — යැවූ ගණන / busy
  const [reportBusy, setReportBusy] = useState(false);
  const [reportEmails, setReportEmails] = useState<string[]>([]);
  const [coverageBusy, setCoverageBusy] = useState(false);
  const [coverageAt, setCoverageAt] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    fileName: string;
    authPackets: AuthPacket[];
    fileSize: number;
    inserts: ParsedInsert[];
    tables: { name: string; rows: number; known: boolean }[];
    totalRows: number;
    manifest: BackupManifest | null;
    manifestMsg: string;
    encrypted: boolean;
    /** Format v3: ZIP එකේ site-assets/public/ files (restore එකට යවයි) */
    siteAssets: { path: string; bytes: Uint8Array }[];
    mediaFiles: { path: string; bytes: Uint8Array }[];
    tableCounts: Record<string, number>;
    inspectedMedia: CapturedMedia[];
    mediaAudit: MediaAudit;
    /** Format v3: ZIP එකේ site-source/ design files ගාණ (CSS/cursor ඇතුළුව — hash verify වේ) */
    siteSourceCount: number;
    /** database.sql එක ඇතුළේ site-public/ image rows ගාණ (.sql import එකකදීත් පෙනේ) */
    sitePublicSqlCount: number;
    /** site files වල manifest hash තත්ත්වය */
    siteHashState: "verified" | "mismatch" | "unchecked" | "none";
  } | null>(null);

  const [mediaOnlyPreview, setMediaOnlyPreview] = useState<{ media: CapturedMedia[]; audit: MediaAudit } | null>(null);
  const [mediaOnlyBusy, setMediaOnlyBusy] = useState(false);
  async function inspectEncryptedImages(file: File) {
    setMediaOnlyBusy(true); setMediaOnlyPreview(null);
    try {
      if (!encPw) throw new Error("Encryption password එක ඇතුළත් කරන්න");
      setMediaOnlyPreview(await decryptMediaPackage(await file.text(), encPw));
      show("✅ Encrypted image payload decrypt + සියලු image hashes තහවුරු කළා. Restore කළේ නැහැ.");
    } catch (e) { show(`⚠ ${(e as Error).message}`); }
    finally { setMediaOnlyBusy(false); }
  }
  const [diagnostics, setDiagnostics] = useState<BackupDiagnostics | null>(null);
  const [diagnosticsError, setDiagnosticsError] = useState("");
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false);
  async function checkBackupDiagnostics() {
    setDiagnosticsBusy(true); setDiagnosticsError("");
    try {
      const sb = await authedClient();
      const { data } = await sb.auth.getSession();
      const res = await fetch("/api/backup/diagnostics", { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` }, cache: "no-store" });
      const result = await res.json();
      if (!res.ok || !result.ok) throw new Error("Live diagnostics ලබාගත නොහැකි වුණා — superadmin session / server configuration බලන්න");
      setDiagnostics(result);
    } catch (e) { setDiagnosticsError((e as Error).message); }
    setDiagnosticsBusy(false);
  }
  async function loadBackupHistory(): Promise<BackupHistoryEntry[]> {
    setHistoryLoading(true);
    const result = await getBackupHistory(BACKUP_HISTORY_KEEP);
    setHistory(result.entries);
    setHistoryError(result.error);
    setHistoryLoading(false);
    return result.entries;
  }

  async function deleteHistoryEntry(h: BackupHistoryEntry) {
    if (deletingHistoryId) return;
    const ok = confirm(
      adminText(`මේ Backup History සටහන මකන්නද?\n\n${h.file_name || "Backup"}\n\nමෙයින් මැකෙන්නේ history සටහන විතරයි — MEGA/Supabase එකේ තියෙන ZIP file එක මැකෙන්නේ නෑ.`)
    );
    if (!ok) return;
    setDeletingHistoryId(h.id);
    const err = await deleteBackupHistoryEntry(h.id);
    setDeletingHistoryId(null);
    if (err) return show(`⚠ ${err}`);
    setHistory((xs) => xs.filter((x) => x.id !== h.id));
    void logActivity("BACKUP_HISTORY_DELETE", `${h.file_name || "backup"} (${h.action})`);
    show("✅ History record එක මැකුවා — ZIP file එක තවමත් තියෙනවා");
  }

  async function pruneHistoryNow() {
    if (pruningHistory) return;
    setPruningHistory(true);
    const { deleted, error } = await pruneBackupHistory(BACKUP_HISTORY_KEEP);
    await loadBackupHistory();
    setPruningHistory(false);
    if (error) return show(`⚠ ${error}`);
    show(deleted > 0 ? `✅ පරණ history සටහන් ${deleted}ක් මැකුවා — අලුත්ම ${BACKUP_HISTORY_KEEP} විතරයි` : `✅ History එකේ අලුත්ම ${BACKUP_HISTORY_KEEP} විතරයි තියෙන්නේ`);
  }

  // 📅 Scheduled settings save — **savedAt = දැන් වේලාව** (save-time anchor).
  // ඒ නිසා පළවෙනි auto backup එක හැමදාම **ඊළඟ පැයෙන්** පටන් ගන්නවා (රෑ 12 බලා ඉන්නේ නෑ).
  async function saveSchedule() {
    if (sch.enabled && !sch.toSupabase && !sch.toMega) {
      return show("⚠ Backup එක යන තැනක් තෝරන්න — Supabase හරි MEGA හරි එකක්වත් on කරන්න");
    }
    if (sch.toMega && !megaEmail.trim()) return show("⚠ MEGA email එක දාන්න");
    if (sch.toMega && !megaPwSaved && !megaPwInput.trim()) return show("⚠ MEGA password එක දාන්න");
    setSavingSch(true);
    try {
      const sb = await authedClient();
      // anchor = අද (රෑ 12 baseline) · savedAt = දැන් වේලාව → **ඊළඟ slot එකෙන්** පටන් ගනී (save කරපු වේලාවෙන් පස්සේ)
      const next: BackupScheduleSettings = {
        ...sch,
        anchorDate: lkDateParts().dateStr,
        savedAt: new Date().toISOString(),
      };
      const { error } = await sb.from("system_settings").upsert(scheduleSettingsRows(next), { onConflict: "key" });
      if (error) throw new Error(error.message);
      const emailErr = await setBackupSecret(SCHEDULE_SECRET_KEYS.megaEmail, megaEmail.trim());
      if (emailErr) throw new Error(emailErr);
      if (megaPwInput.trim()) {
        const pwErr = await setBackupSecret(SCHEDULE_SECRET_KEYS.megaPassword, megaPwInput);
        if (pwErr) throw new Error(pwErr);
        setMegaPwSaved(true);
        setMegaPwInput("");
      }
      setSch(next);
      if (next.enabled) {
        if (!cronSecret.trim()) {
          const bytes = crypto.getRandomValues(new Uint8Array(24));
          const secret = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
          const secretError = await setBackupSecret(SCHEDULE_SECRET_KEYS.cronSecret, secret);
          if (secretError) throw new Error(secretError);
          setCronSecret(secret);
        }
        try { await repairBackupTimer(sb); }
        catch (e) { setShowCronSql(true); throw e; }
      }
      void logActivity(
        "BACKUP_SCHEDULE",
        `Scheduled auto-backup ${next.enabled ? "enabled" : "disabled"} · every ${next.intervalHours}h from save time (${nextRunLabel(next)}) · to ${[next.toSupabase ? "Supabase" : "", next.toMega ? "MEGA" : ""].filter(Boolean).join("+") || "none"}${next.encrypt ? " · 🔒 encrypted" : ""}`
      );
      if (next.enabled && next.encrypt && secrets && !secrets.encryption) {
        show("✅ Save වුණා — හැබැයි ⚠ Encryption Password එක තාම set කරලා නෑ! ඉහළ card එකෙන් set කළේ නැත්නම් ආරක්ෂාවට auto backup එක නවතී—password එක save කරන්න");
      } else {
        show(
          next.enabled
            ? `✅ Save වුණා — පළමු auto backup එක: ${nextRunLabel(next)} ට (ඊළඟ පැයෙන් පටන් ගෙන පැය ${next.intervalHours}කට වරක් · Database timer install/repair තහවුරු කළා; due run එක Live status තුළ පරීක්ෂා කරන්න)`
            : "✅ Save වුණා — Scheduled auto-backup එක off කරලා"
        );
      }
    } catch (e) {
      show(`⚠ ${(e as Error).message}`);
    }
    setSavingSch(false);
  }

  async function generateCronSecret() {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const secret = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
    const err = await setBackupSecret(SCHEDULE_SECRET_KEYS.cronSecret, secret);
    if (err) return show(`⚠ ${err}`);
    setCronSecret(secret);
    setShowCronSql(true);
    try { await repairBackupTimer(await authedClient()); show("✅ අලුත් secret එක save කර database timer repair කළා. Timer එක සෑම tick එකකම අලුත් secret එක කියවයි."); }
    catch (e) { show(`⚠ Secret save වුණා. ${(e as Error).message}`); }
  }

  async function testScheduleRun() {
    if (!cronSecret) return show("⚠ මුලින්ම Cron secret එකක් හදන්න");
    setTestingSch(true);
    try {
      const r = await fetch("/api/scheduled-backup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-backup-secret": cronSecret },
        body: JSON.stringify({ force: true }),
      });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean; emailReportsSent?: number; emailReportPending?: boolean; emailReportError?: string; file?: string; destinations?: string[]; reason?: string; detail?: string; warnings?: string[]; encrypted?: boolean;
      } | null;
      if (j?.ok) {
        show(`✅ Backup හරි · ${j.emailReportPending ? `⚠ email PENDING: ${j.emailReportError || "SMTP retry queued"}` : `SMTP accepted: ${j.emailReportsSent ?? 0}`} · ${j.file ?? ""}${j.encrypted ? " 🔒" : ""} → ${(j.destinations ?? []).join(" + ")}${j.warnings?.length ? ` · ⚠ ${j.warnings.join("; ")}` : ""}`);
        await loadBackupHistory();
      } else {
        show(`⚠ Test එක අසාර්ථකයි: ${j?.detail || j?.reason || `HTTP ${r.status}`}`);
      }
    } catch (e) {
      show(`⚠ ${(e as Error).message}`);
    }
    setTestingSch(false);
  }

  useEffect(() => {
    (async () => {
      const sb = await authedClient();
      const { data: u } = await sb.auth.getUser();
      if (!u?.user) { setRole("guest"); return; }
      const { data: prof } = await sb.from("profiles").select("role").eq("id", u.user.id).maybeSingle();
      setRole(prof?.role ?? "member");
      if (prof?.role === "superadmin") {
        const s = await getBackupSecrets();
        setSecrets(s);
        if (s?.encryption) setEncPw(s.encryption);
        // Backup History + අවසාන backup දිනය (history නැත්නම් පරණ activity log එක fallback)
        const entries = await loadBackupHistory();
        const latestDownload = entries.find((e) => e.action === "download" || e.action === "safety_download");
        if (latestDownload) {
          setLastBackup(latestDownload.created_at);
        } else {
          const { data: lb } = await sb
            .from("admin_activity_logs")
            .select("created_at")
            .eq("action", "BACKUP_DOWNLOAD")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (lb?.created_at) setLastBackup(lb.created_at as string);
        }
        const { data: ivRow } = await sb
          .from("system_settings")
          .select("value")
          .eq("key", "backup_interval_days")
          .maybeSingle();
        const iv = parseInt(ivRow?.value ?? "", 10);
        if (iv > 0) setIntervalDays(iv);
        // 📅 Scheduled auto-backup settings + රහස් තත්ත්වය
        const { data: schRows } = await sb
          .from("system_settings")
          .select("key,value")
          .in("key", Object.values(SCHEDULE_SETTING_KEYS));
        const schMap = new Map(((schRows ?? []) as { key: string; value: string }[]).map((r) => [r.key, r.value]));
        setSch(parseScheduleSettings((k) => schMap.get(k)));
        const { data: secRows } = await sb
          .from("backup_secrets")
          .select("key,value")
          .in("key", Object.values(SCHEDULE_SECRET_KEYS));
        const secMap = new Map(((secRows ?? []) as { key: string; value: string }[]).map((r) => [r.key, r.value]));
        setMegaEmail(secMap.get(SCHEDULE_SECRET_KEYS.megaEmail) ?? "");
        setMegaPwSaved(Boolean((secMap.get(SCHEDULE_SECRET_KEYS.megaPassword) ?? "").trim()));
        setCronSecret(secMap.get(SCHEDULE_SECRET_KEYS.cronSecret) ?? "");
      }
    })();
  }, [settingsRevision]);

  /**
   * 📋 LIVE Coverage check — හැම table එකේම row ගණන + storage images + public assets +
   * site-source count කරලා "site එකේ හැම දෙයක්ම backup එකට එනවා" කියා තහවුරු කරයි.
   * (backup එකක් හදන්නේ නැතුව — වේගවත් `head: true` count query 29ක් විතරයි)
   */
  // 📧 වාර්තා email ලිපින (Admin → Emails → Auto Backup Reports)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await getRouteEmails("backup");
        if (alive) setReportEmails(list);
      } catch {
        /* ignore */
      }
    })();
    return () => { alive = false; };
  }, []);

  /** Test report එකක් දැන්ම යවයි — email එක එනවද කියා බලාගන්න */
  async function sendTestReport() {
    if (reportBusy) return;
    setReportBusy(true);
    try {
      const list = await getRouteEmails("backup");
      setReportEmails(list);
      if (!list.length) {
        show("⚠ ලිපිනයක් දාලා නෑ — Admin → Emails → “Auto Backup Reports” එකේ email එකක් add කරලා Save කරන්න");
        return;
      }
      const { subject, body } = buildBackupReportEmail({
        status: "success",
        source: "auto",
        fileName: `mpcs-full-backup-${new Date().toISOString().slice(0, 10)}_TEST.zip`,
        fileSize: 1884417,
        durationMs: 134_000,
        destinations: ["Supabase (TEST)"],
        rows: 53210,
        tables: 29,
        images: 24,
        encrypted: false,
        schedule: `Every ${sch.intervalHours}h from save time (next: ${nextRunLabel(sch)}) — TEST`,
      });
      // 📮 server route — SMTP only
      const sb = await authedClient();
      const { data: sess } = await sb.auth.getSession();
      const token = sess?.session?.access_token ?? "";
      const res = await fetch("/api/mail/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ route: "backup", to: list, subject, text: body }),
      });
      const j = (await res.json().catch(() => ({}))) as { sent?: number; method?: string; failed?: { error?: string }[] };
      const sent = Number(j?.sent ?? 0);
      show(sent > 0
        ? `✅ Test report එක ${sent} ලිපිනයකට යැවුණා (SMTP) — inbox/spam බලන්න`
        : `⚠ Email යැවීම අසාර්ථක — ${j.failed?.[0]?.error ?? "Admin → Emails එකේ SMTP configure කරන්න"}`);
    } finally {
      setReportBusy(false);
    }
  }

  async function loadCoverage() {
    if (coverageBusy) return;
    setCoverageBusy(true);
    try {
      const sb = await authedClient();
      const tables = BACKUP_COVERAGE.flatMap((g) => g.items.filter((i) => i.kind === "table").map((i) => i.key));
      const counts: Record<string, number> = {};
      for (let i = 0; i < tables.length; i += 6) {
        const batch = tables.slice(i, i + 6);
        const res = await Promise.all(
          batch.map((t) => sb.from(t).select("*", { count: "exact", head: true }))
        );
        batch.forEach((t, idx) => {
          const c = res[idx]?.count;
          // ⚠ count එක ගන්න බැරි වුණොත් key එක **දාන්නේ නෑ** → card එකේ "unknown" විදිහට පෙනේ
          //   (0 කියා පෙන්නුවොත් ඇත්තටම දත්ත නැති බවට වැරදි අදහසක් එනවා)
          if (typeof c === "number") counts[t] = c;
        });
      }
      // Passwords are not recoverable from profile backups.
      const loginCount = 0;

      // storage images + public assets + source files (backup ZIP එකට යන ගාණම)
      let meta: { images?: number; siteAssets?: number; siteSource?: number } | null = null;
      try {
        const { data: sess } = await sb.auth.getSession();
        const token = sess?.session?.access_token ?? "";
        const res = await fetch("/api/backup/coverage-check", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: "no-store",
        });
        if (res.ok) meta = await res.json();
      } catch { /* coverage meta නැතත් table counts පෙන්වයි */ }

      setCoverage(
        buildCoverageReport({
          tables: counts,
          images: typeof meta?.images === "number" ? meta.images : undefined,
          siteAssets: typeof meta?.siteAssets === "number" ? meta.siteAssets : undefined,
          siteSource: typeof meta?.siteSource === "number" ? meta.siteSource : undefined,
          loginAccounts: typeof loginCount === "number" ? loginCount : undefined,
          memberRows: counts["member_rows"],
          voterRows: counts["voter_rows"],
        })
      );
      setCoverageAt(new Date().toISOString());
    } catch (e) {
      show(`⚠ Coverage check: ${(e as Error).message}`);
    }
    setCoverageBusy(false);
  }

  async function downloadBackup() {
    if (!secrets) return show("⚠ backup_secrets table එක නෑ — පහත SQL block එක run කරන්න");
    if (dlPw !== secrets.download) return show("⚠ Download password එක වැරදියි ❌");
    setBusy(true);
    setAnim({ pct: 0, msg: "Preparing backup…", done: false });
    await startStatusRun("download",`mpcs-full-backup-${new Date().toISOString().slice(0,10)}.zip`);
    await logActivity("BACKUP_DOWNLOAD_STARTED","",{status:"started"});
    try {
      // ✅ සම්පූර්ණ ZIP: schema.sql + database.sql(+logins) + registers + manifest + RECOVERY
      // Encrypt කරනවා නම් වෙනම save කර ඇති Encryption password එක භාවිතා වේ;
      // එය set කර නැති පරණ setup එකකදී විතරක් Download password එක fallback වේ.
      const encryptionPassword = secrets.encryption || dlPw;
      const blob = await generateBackupZip(
        (msg, pct) => setAnim({ pct, msg, done: false }),
        {encryptPassword:encryptDl?encryptionPassword:undefined,
         onInventory:(paths,mediaPaths,originalFiles,evidence)=>setFileItems(attachFileEvidence(buildBackupFileInventory(paths,mediaPaths,originalFileNames(originalFiles)),evidence))}
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `mpcs-full-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      setStatusBackupName(a.download);setFilePhase("exported");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setLastBackup(new Date().toISOString());
      const historyEntry = await recordBackupHistory({
        action: "download",
        fileName: a.download,
        fileSize: blob.size,
        encrypted: encryptDl,
        detail: encryptDl ? "Encrypted full ZIP backup (v3 · site design package සහිතයි)" : "Full ZIP backup (v3 · site design package සහිතයි)",
      });
      if (historyEntry) setHistory((xs) => [historyEntry, ...xs].slice(0, BACKUP_HISTORY_KEEP));
      const auditSaved=await logActivity("BACKUP_DOWNLOAD","",{status:"success",files:1});
      if(!auditSaved)window.dispatchEvent(new Event("admin-audit-unavailable"));
      setAnim({ pct: 100, msg: "Backup downloaded ✅", done: true });
      setTimeout(() => setAnim(null), 1800);
    } catch (e) {
      await logActivity("BACKUP_DOWNLOAD_FAILED","",{status:"failed"});
      setFilePhase("failed");
      setAnim(null);
      show(`⚠ ${(e as Error).message}`);
    }
    setBusy(false);
  }

  // ① file එක කියවා Preview එක හදනවා (restore වෙන්නේ නෑ තාම) — verify + decrypt + summary
  async function prepareImport(file: File) {
    if (!secrets) return show("⚠ backup_secrets table එක නෑ — පහත SQL block එක run කරන්න");
    if (imPw !== secrets.importPw) return show("⚠ Import password එක වැරදියි ❌");
    if (!/\.(sql|zip)$/i.test(file.name)) return show("⚠ .sql හෝ .zip backup file එකක් තෝරන්න");
    setBusy(true);
    setAnim({ pct: 0, msg: "Reading backup file…", done: false });
    setPreview(null);setSelected({});
    await startStatusRun('preview',file.name);
    try {
      let archivePaths:string[]=[file.name];
      let rawSql: string;
      let manifest: BackupManifest | null = null;
      // Format v3 site update package (site-assets + site-source) — පරණ backup වල නෑ
      const siteAssets: { path: string; bytes: Uint8Array }[] = [];
      const mediaFiles: { path: string; bytes: Uint8Array }[] = [];
      let encryptedMedia = "";
      let authPackets: AuthPacket[] = [];
      let siteSourceCount = 0;
      let siteHashState: "verified" | "mismatch" | "unchecked" | "none" = "none";
      if (/\.zip$/i.test(file.name)) {
        setAnim({ pct: 2, msg: "Opening ZIP…", done: false });
        const JSZip = (await import("jszip")).default;
        const zip = await openBackupArchive(file, encPw);
        // Check original paths/known expansion sizes before inflating even the manifest.
        await verifyBackupArchive(zip);
        const entry = zip.file("database.sql") ?? zip.file(/database\.sql$/i)[0];
        if (!entry) throw new Error("ZIP එකේ database.sql නෑ");
        const mediaEntry = zip.file(ENCRYPTED_MEDIA_PATH);
        const manEntry = zip.file("manifest.json") ?? zip.file(/manifest\.json$/i)[0];
        if (manEntry) {
          try { manifest = JSON.parse(await manEntry.async("string")) as BackupManifest; } catch { throw new Error("manifest.json is corrupt — import stopped"); }
        }
        manifest = await verifyBackupArchive(zip, manEntry ? manifest : undefined);
        archivePaths=Object.values(zip.files).filter(f=>!f.dir).map(f=>f.name);
        authPackets = await readAuthPackets(zip);
        rawSql = await entry.async("string");
        if (mediaEntry) encryptedMedia = await mediaEntry.async("string");
        // 🌐 Format v3: site design/update files ටිකත් ගෙන manifest hash වලින් verify කරයි.
        // public assets (icons/images) restore එකට තියා ගනී; source files (CSS/cursor)
        // hash එකෙන් තහවුරු කර ගාණ විතරක් තියා ගනී (code එක apply වෙන්නේ deploy එකෙන්).
        const siteEntries = Object.values(zip.files).filter(
          (f) => !f.dir && (f.name.startsWith("site-assets/public/") || f.name.startsWith("site-source/") || f.name.startsWith("media/"))
        );
        let hashChecked = 0;
        let hashMismatch = false;
        for (const f of siteEntries) {
          const bytes = await f.async("uint8array");
          if (f.name.startsWith("site-assets/public/")) siteAssets.push({ path: f.name, bytes });
          else if (f.name.startsWith("media/")) mediaFiles.push({ path: f.name.slice("media/".length), bytes });
          else siteSourceCount++;
          const expectedHash = manifest?.files?.[f.name]?.sha256 ?? "";
          if (expectedHash) {
            hashChecked++;
            if ((await sha256Hex(bytes)) !== expectedHash) hashMismatch = true;
          }
        }
        siteHashState = siteEntries.length === 0 ? "none" : hashMismatch ? "mismatch" : hashChecked > 0 ? "verified" : "unchecked";
      } else {
        rawSql = await file.text();
      }

      // manifest hash verify (file එක corrupt/වෙනස් වෙලාද?)
      let manifestMsg = "";
      if (manifest) {
        const expected = manifest.files?.["database.sql"]?.sha256 ?? "";
        const actual = await sha256Hex(rawSql);
        manifestMsg = expected && expected === actual
          ? `✅ Manifest verify හරි — ${manifest.generatedAt?.slice(0, 10) ?? "?"} backup එකක් (format v${manifest.formatVersion}, tables ${Object.keys(manifest.tableCounts ?? {}).length}, rows ${manifest.totalRows ?? "?"})`
          : "⚠ Manifest hash එක ගැළපෙන්නේ නෑ — file එක වෙනස් වී/corrupt වී තියෙන්න පුළුවන්! පරිස්සමින්.";
        if ((manifest.formatVersion ?? 1) > BACKUP_FORMAT_VERSION)
          manifestMsg += ` · (⚠ මේක අලුත් format v${manifest.formatVersion} එකක් — site එක update කරලා නම් වඩා හොඳයි)`;
        if (siteHashState === "mismatch")
          manifestMsg += " · ⚠ site design files වල hash ගැළපෙන්නේ නෑ — ඒ files වෙනස් වී තියෙන්න පුළුවන්!";
      } else {
        manifestMsg = "ℹ️ manifest.json නෑ — පරණ (format v1) backup එකක් විය හැක. Import කළ හැක, නමුත් hash verify කරන්න බෑ.";
      }

      manifestMsg += authPackets.length
        ? ` · 🔐 Encrypted Auth recovery: ${authPackets.reduce((n,packet)=>n+packet.ids.length,0)} IDs; root-superadmin missing-only restore, existing passwords preserved`
        : " · No Auth hash packets: this plain/legacy backup cannot recreate missing login passwords";
      if (manifest?.uninstalledFeatures?.length) manifestMsg += ` · Not installed at backup time: ${manifest.uninstalledFeatures.join(", ")} (no feature data claimed)`;
      if (manifest?.loginRecovery) {
        manifestMsg += ` · Login recovery: ${manifest.loginRecovery.recoverable}/${manifest.loginRecovery.profiles} profiles (credentials නැති ${manifest.loginRecovery.missingCredentials}; Auth packets තිබේ නම් missing-only server restore; existing passwords රැකේ)`;
      }
      // encrypted නම් decrypt
      const encrypted = isEncryptedBackupText(rawSql);
      let sql = rawSql;
      if (encrypted) {
        if (!encPw) throw new Error("මේ backup එක encrypt වී ඇත 🔒 — Encryption password එක ඇතුළත් කර නැවත file එක තෝරන්න");
        setAnim({ pct: 5, msg: "Decrypting backup…", done: false });
        sql = await decryptBackupText(rawSql, encPw);
        if (manifest?.databasePlainSha256) {
          const okHash = (await sha256Hex(sql)) === manifest.databasePlainSha256;
          if (!okHash) throw new Error("Decrypted SQL integrity check failed — import stopped");
          manifestMsg += " · 🔓 decrypt + hash හරි";
        }
      }

      const inserts = parseBackupSql(sql);
      const inspected = await inspectBackupMedia(inserts, PUBLIC_ASSET_FILES);
      if (encryptedMedia) {
        const pack = await decryptMediaPackage(encryptedMedia, encPw);
        await verifyMediaPackageMatchesSql(pack, inspected);
        manifestMsg += " · ✅ වෙනම encrypted image payload + SQL bytes/references match";
      }
      if (!inserts.length) throw new Error("backup file එකේ INSERT rows නෑ");
      // Format v3: SQL එක ඇතුළේම තියෙන site public-assets (icons) rows ගාණ
      let sitePublicSqlCount = 0;
      for (const ins of inserts) {
        if (ins.table !== "site_images_backup") continue;
        const pi = ins.cols.indexOf("path");
        if (pi >= 0 && String(ins.values[pi] ?? "").startsWith("site-public/")) sitePublicSqlCount++;
      }
      const { tables: rawTables, totalRows } = summarizeInserts(inserts);
      const tableCounts = { ...readBackupTableCounts(sql), ...(manifest?.tableCounts ?? {}) };
      // Empty gallery/news/etc. must be restored as EMPTY, not left unchanged.
      for (const [name, rows] of Object.entries(tableCounts)) if (rows === 0 && !rawTables.some((t) => t.name === name)) rawTables.push({ name, rows: 0 });
      const knownOrder = BACKUP_TABLES.map((t) => t.name);
      const tables = rawTables
        .map((t) => ({ ...t, known: knownOrder.includes(t.name) }))
        .sort((a, b) => {
          const ia = knownOrder.indexOf(a.name); const ib = knownOrder.indexOf(b.name);
          return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.name.localeCompare(b.name);
        });
      const sel: Record<string, boolean> = {};
      for (const t of tables) sel[t.name] = t.known;
      const evidence=await describeBackupMedia([...inspected.media,...siteAssets.map(f=>({path:'site-public/'+f.path.slice('site-assets/public/'.length),bytes:f.bytes})),...mediaFiles]);
      setFileItems(attachFileEvidence(buildBackupFileInventory(archivePaths,evidence.map(f=>f.path),originalNamesFromInserts(inserts)),evidence));setFilePhase('ready');
      setSelected(sel);
      setConfirmText("");
      setPreview({ fileName: file.name, authPackets, fileSize: file.size, inserts, tables, totalRows, manifest, manifestMsg, encrypted, siteAssets, mediaFiles, tableCounts, inspectedMedia: inspected.media, mediaAudit: inspected.audit, siteSourceCount, sitePublicSqlCount, siteHashState });
      setAnim(null);
      const siteNote = siteAssets.length || siteSourceCount || sitePublicSqlCount
        ? ` · 🌐 site update files ${siteAssets.length + siteSourceCount}ක් (CSS/cursor/icons${siteHashState === "verified" ? " · hash හරි ✅" : ""})`
        : "";
      show(`📋 Preview ලෑස්තියි — ${file.name}: tables ${tables.length}, rows ${totalRows}${siteNote}. පරීක්ෂා කර RESTORE කරන්න.`);
    } catch (e) {
      setFilePhase("failed");setFileItems([]);
      setAnim(null);
      show(`⚠ ${(e as Error).message}`);
    }
    setBusy(false);
  }

  // ② Preview එක තහවුරු කළාම — safety backup (විකල්පය අනුව) → restore
  async function confirmImport() {
    if (!preview || !secrets) return;
    if (imPw !== secrets.importPw) return show("⚠ Import password එක වැරදියි ❌");
    if (confirmText !== "RESTORE") return show("⚠ තහවුරු කරන්න RESTORE කියා ලියන්න");
    const chosen = preview.tables.filter((t) => t.known && selected[t.name]).map((t) => t.name);
    if (!chosen.length) return show("⚠ restore කරන්න එක table එකක්වත් තෝරන්න");
    setBusy(true);
    const importingFiles=beginFileRestore(fileItems);
    await startStatusRun("import",preview.fileName);
    setFileItems(importingFiles);setFilePhase("restoring");
    await logActivity("BACKUP_IMPORT_STARTED","",{status:"started",tables:chosen.length});
    try {
      // 🛡 මුලින්ම දැන් තියන site එකේ safety backup එකක් auto-download
      if (safetyFirst) {
        setAnim({ pct: 0, msg: "🛡 Safety backup ගන්නවා (import එකට කලින්)…", done: false });
        try {
          const safetyPassword = secrets?.encryption || encPw;
          if (!safetyPassword) throw new Error("Set an encryption password before creating the pre-restore safety backup");
          const blob = await generateBackupZip((msg, pct) => setAnim({ pct: Math.round(pct * 0.5), msg: "🛡 Safety: " + msg, done: false }), { encryptPassword: safetyPassword });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `mpcs-SAFETY-backup-${new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "")}.zip`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          setLastBackup(new Date().toISOString());
          const safetyEntry = await recordBackupHistory({
            action: "safety_download",
            fileName: a.download,
            fileSize: blob.size,
            encrypted: true,
            detail: `Safety backup before importing ${preview.fileName}`,
          });
          if (safetyEntry) setHistory((xs) => [safetyEntry, ...xs].slice(0, BACKUP_HISTORY_KEEP));
          await logActivity("BACKUP_SAFETY_DOWNLOAD","",{files:1});
        } catch (e) {
          await logActivity("BACKUP_SAFETY_FAILED","",{status:"failed"});
          if (!confirm(adminText(`⚠ Safety backup එක ගන්න බැරි වුණා (${(e as Error).message}). Safety backup එකක් නැතිව restore කරන්නද?`))) {
            await logActivity("BACKUP_IMPORT_CANCELLED","",{status:"cancelled"});setFilePhase("cancelled");
            setAnim(null);
            setBusy(false);
            return;
          }
        }
      }
      if (chosen.includes("profiles") && preview.authPackets.length) {
        const profileIds = preview.inserts.filter(row => row.table === "profiles").map(row => String(row.values[row.cols.indexOf("id")]));
        if (!confirm(adminText("Restore missing Auth accounts with the backed-up password hashes? Existing accounts/passwords will NOT be overwritten. / නැති Auth accounts පමණක් පරණ password සමඟ restore කරන්නද?"))) { await logActivity("BACKUP_IMPORT_CANCELLED","",{status:"cancelled"});setFilePhase("cancelled");setBusy(false); setAnim(null); return; }
        const recovered = await restoreAuthPackets(preview.authPackets, encPw, profileIds, msg => setAnim({ pct: 48, msg, done: false }));
        show(`Auth recovery: ${recovered.created} created, ${recovered.preserved} existing accounts/passwords preserved`);
      }
      setAnim({ pct: 50, msg: "Restoring…", done: false });
      const partial = chosen.length < preview.tables.filter((t) => t.known).length;
      const { restored, errors, siteAssets: restoredSiteAssets } = await restoreBackup(
        preview.inserts,
        (msg, pct) => setAnim({ pct: 50 + Math.round(pct * 0.5), msg, done: false }),
        // 🌐 Format v3: ZIP එකේ site-assets (icons/images) ටිකත් restore එකට යවයි
        { onlyTables: chosen, siteAssets: preview.siteAssets, mediaFiles: preview.mediaFiles, tableCounts: preview.tableCounts,verifyFiles:true,onFile:event=>setFileItems(items=>applyRestoreFileEvent(items,event)) }
      );
      // Reload restored credentials/settings; do not keep the pre-import form values.
      setMegaPwInput("");
      setSettingsRevision(v => v + 1);
      const total = Object.values(restored).reduce((a, b) => a + b, 0);
      // 🔎 Import verify — backup එකේ ගාණ vs දැන් DB එකේ ඇත්ත ගාණ
      let verifyMsg = "";
      let verifyFailed = false;
      try {
        const expectedCounts: Record<string, number> = {};
        for (const t of preview.tables) if (!chosen || chosen.includes(t.name)) expectedCounts[t.name] = t.rows;
        const check = await verifyRestore(expectedCounts);
        const bad = check.filter((c) => !c.ok);
        verifyFailed = bad.length > 0;
        verifyMsg = bad.length
          ? ` · ⚠ verify: ${bad.map((b) => `${b.table} ${b.actual}/${b.expected}`).join(", ")}`
          : ` · ✅ verify හරි (${check.length} tables)`;
      } catch (e) {
        verifyFailed = true;
        verifyMsg = ` · (verify කරන්න බැරි වුණා: ${(e as Error).message})`;
      }
      if (verifyFailed) errors.push(`Restore verification incomplete${verifyMsg}`);
      const completeDatabase=chosen.length===preview.tables.length;
      setFilePhase(errors.length?"partial":"success");
      setFileItems(items=>finishFileRestore(items,errors.length||!completeDatabase?"partial":"success",chosen.length>0));
      const auditSaved=await logActivity("BACKUP_IMPORT","",{status:errors.length?"partial":"success",tables:Object.keys(restored).length,rows:total,issues:errors.length,files:restoredSiteAssets??0});
      if(!auditSaved)window.dispatchEvent(new Event("admin-audit-unavailable"));
      const importEntry = await recordBackupHistory({
        action: "import",
        fileName: preview.fileName,
        fileSize: preview.fileSize,
        encrypted: preview.encrypted,
        tablesCount: Object.keys(restored).length,
        rowsCount: total,
        status: errors.length ? "partial" : "success",
        detail: `${partial ? "Partial restore" : "Full restore"}${restoredSiteAssets ? ` · site files ${restoredSiteAssets}` : ""}${errors.length ? ` · ${errors.length} issue(s)` : ""}${verifyMsg}`,
      });
      if (importEntry) setHistory((xs) => [importEntry, ...xs].slice(0, BACKUP_HISTORY_KEEP));
      setPreview(null);
      setAnim({ pct: 100, msg: `Restored ${total} rows ${errors.length ? "⚠" : "✅"}`, done: true });
      setTimeout(() => setAnim(null), 2200);
      show(errors.length
        ? `⚠ Restored with ${errors.length} issue(s): ${errors[0]}`
        : `✅ සියල්ල restore කළා — ${Object.keys(restored).length} tables, ${total} rows${restoredSiteAssets ? `, 🌐 site icons/images ${restoredSiteAssets}ක්` : ""}${verifyMsg}`);
    } catch (e) {
      await logActivity("BACKUP_IMPORT_FAILED","",{status:"failed",tables:chosen.length});
      setFilePhase("failed");setFileItems(items=>finishFileRestore(items,"failed",true));
      setAnim(null);
      show(`⚠ ${(e as Error).message}`);
    }
    setBusy(false);
  }

  const daysAgo = lastBackup ? Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86400000) : null;

  if (role && role !== "superadmin") {
    return (
      <div>
        <AdminTopbar title={adminText("Backup & Restore")} sub={adminText("Full site data export / import")} />
        <div className="card p-12 text-center">
          <ShieldCheck size={48} className="mx-auto text-rose-500" />
          <h2 className="mt-4 text-xl font-extrabold text-slate-900"><AdminText source={"Superadmin Access Only"} /></h2>
          <p className="text-slate-500 text-sm mt-2"><AdminText source={"මෙම පහසුකම භාවිතා කළ හැක්කේ superadmin ගිණුමට පමණයි."} /></p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <AdminTopbar title={adminText("Backup & Restore")} sub={adminText("මුලු site එකම එක් ZIP එකක් ලෙස (data + schema + images + login passwords) හෝ backup එකකින් restore කරන්න")} />
      {node}
      <div className="card p-4 mb-6 text-sm text-slate-700">
        <b><AdminText source={"Site එක නැති විට recovery:"} /></b> <AdminText source={"ZIP එකට අමතරව offline recovery tool එකත් වෙනම තබාගන්න."} /><a className="ml-2 underline font-semibold" href="/recovery/recover-backup.mjs" download="recover-backup.mjs"><AdminText source={"Offline recovery tool download"} /></a>
        <p className="mt-2 text-xs"><AdminText source={"Node.js 20+ මත පැරණි site/API/npm නොමැතිව decrypt/verify කර source project එක ගොඩනගයි. SQL/code auto-run නොවේ. Hosting/env/root setup තවම owner විසින් අවශ්‍යයි."} /></p>
      </div>

      {/* LAST BACKUP REMINDER */}
      {role === "superadmin" && (
        <div className={`card p-4 mb-6 border-l-4 ${daysAgo === null || daysAgo > intervalDays ? "border-rose-500" : "border-emerald-500"} flex flex-wrap items-center gap-3`}>
          <div className="flex-1 min-w-[240px] text-[12.5px] text-slate-700">
            {daysAgo === null ? (
              <>🔴 <b><AdminText source={"Backup එකක් download කර ඇති බවට සටහනක් නෑ!"} /></b> <AdminText source={"අදම backup එකක් ගන්න."} /></>
            ) : daysAgo > intervalDays ? (
              <>🔴 <b><AdminText source={"අවසාන backup එක දින"} />{daysAgo}<AdminText source={"කට පෙර"} /></b> ({lastBackup?.slice(0, 10)}<AdminText source={") — අලුත් backup එකක් ගන්න වෙලාව!"} /></>
            ) : (
              <>🟢 <b><AdminText source={"අවසාන backup: දින"} />{daysAgo}<AdminText source={"කට පෙර"} /></b> ({lastBackup?.slice(0, 10)}) ✅</>
            )}
          </div>
          <label className="flex items-center gap-2 text-[11.5px] text-slate-500">
            <AdminText source={"මතක් කිරීමේ පරතරය:"} /><select
              className="field !w-auto !py-1 !text-[12px]"
              value={intervalDays}
              onChange={async (e) => {
                const v = parseInt(e.target.value, 10);
                setIntervalDays(v);
                const sb = await authedClient();
                await sb.from("system_settings").upsert({ key: "backup_interval_days", value: String(v) }, { onConflict: "key" });
              }}
            >
              {[3, 7, 14, 30].map((d) => (
                <option key={d} value={d}><AdminText source={"දින"} />{d}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {!secrets && role === "superadmin" && (
        <div className="card p-5 mb-6 border-l-4 border-amber-500 text-[12.5px] text-slate-700">
          ⚠ <b><AdminText source={"backup_secrets table එක නෑ."} /></b> <AdminText source={"Supabase SQL Editor එකේ මේ block එක run කරන්න:"} /><pre className="mt-2 rounded-xl bg-slate-900 text-emerald-300 p-3 text-[10.5px] overflow-x-auto">{`create table if not exists public.backup_secrets (key text primary key, value text not null default '');
create table if not exists public.site_images_backup (path text primary key, data_base64 text default '', content_type text default '');
create table if not exists public.backup_history (id uuid primary key default gen_random_uuid(), action text not null default 'download', actor_id uuid, actor_name text default '', actor_email text default '', actor_role text default '', file_name text default '', file_size bigint, encrypted boolean not null default false, tables_count int, rows_count bigint, status text not null default 'success', detail text default '', created_at timestamptz default now());
alter table public.backup_secrets enable row level security;
alter table public.site_images_backup enable row level security;
alter table public.backup_history enable row level security;
drop policy if exists backup_secrets_super on public.backup_secrets;
create policy backup_secrets_super on public.backup_secrets for all using (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin')) with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin'));
drop policy if exists site_images_backup_super on public.site_images_backup;
create policy site_images_backup_super on public.site_images_backup for all using (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin')) with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin'));
drop policy if exists backup_history_super on public.backup_history;
create policy backup_history_super on public.backup_history for all using (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin')) with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin'));
insert into public.backup_secrets (key, value) values ('backup_download_password','<ඔබේ DOWNLOAD PASSWORD>'),('backup_import_password','<ඔබේ IMPORT PASSWORD>'),('backup_encryption_password','<ඔබේ ENCRYPTION PASSWORD>') on conflict (key) do nothing;`}</pre>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {/* DOWNLOAD */}
        <div className="card p-6">
          <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
            <Download size={19} className="text-indigo-700" /> <AdminText source={"Download Backup (.zip)"} /></h3>
          <p className="text-slate-500 text-[12px] mt-1.5">
            <AdminText source={"සාමාජික දත්ත, settings, emails, ව්‍යාපාර තොරතුරු, පුවත්, gallery, සියලු images/photos (bot photo ඇතුළුව), ඉන්ධන මිල, live chat දත්ත සහ login passwords ඇතුළු මුලු site එකම එක් ZIP ගොනුවක් ලෙස බාගන්න (database.sql + schema.sql + registers)."} /></p>
          <label className="field-label mt-4"><AdminText source={"Download Password"} /></label>
          <div className="flex gap-2">
            <input type={showPw ? "text" : "password"} autoComplete="current-password" className="field" value={dlPw} onChange={(e) => setDlPw(e.target.value)} placeholder={adminText("Download password එක ඇතුළත් කරන්න")} />
            <button className="btn btn-outline !px-3" onClick={() => setShowPw(!showPw)}>{showPw ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </div>
          <label className="mt-3 flex cursor-pointer items-start gap-2 text-[11.5px] text-slate-600">
            <input type="checkbox" className="mt-0.5" checked={encryptDl} onChange={(e) => setEncryptDl(e.target.checked)} />
            <span>
              <AdminText source={"🔒 මුළු ZIP එකම"} /><b><AdminText source={"Encryption password"} /></b> <AdminText source={"එකෙන් encrypt කරන්න — ආරක්ෂාව වැඩියි"} /><span className="block text-[11px] text-amber-700"><AdminText source={"සියලු දත්ත, images, Excel/CSV, SQL/source, manifest සහ Auth password hashes encrypt වේ. Root superadmin + නව Auth backup SQL setup අවශ්‍යයි. Auth password recovery Encryption ON backups සඳහා පමණයි. Password එක වෙනම ආරක්ෂිතව තබාගන්න."} /></span>
              {secrets?.encryption
                ? adminText(" (password එක යට Backup Passwords අංශයේ වෙනම පේනවා; Import කරද්දී එයම අවශ්‍යයි)")
                : adminText(" (Encryption password එක තවම set කර නැත්නම් දැනට Download password එකම භාවිතා වේ)")}
            </span>
          </label>
          <button className="btn btn-primary w-full mt-4 disabled:opacity-60" disabled={busy} onClick={downloadBackup}>
            <DatabaseBackup size={16} className="hidden" /><Download size={16} /> <AdminText source={"Generate & Download Backup"} /></button>
          <div className="mt-3 text-[11px] text-slate-400">
            <AdminText source={"Password එක හරි නම් පමණයි ගොනුව බාගැනේ. ZIP එකේ login passwords ඇති නිසා ගොනුව රහසිගතව තබා ගන්න. අලුත් Supabase එකකට යනවා නම් ZIP එකේ schema.sql → database.sql පිළිවෙළට run කරන්න (විස්තර README.txt එකේ)."} /></div>
        </div>

        {/* IMPORT */}
        <div className="card p-6">
          <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
            <UploadCloud size={19} className="text-emerald-700" /> <AdminText source={"Import Backup (Restore)"} /></h3>
          <p className="text-slate-500 text-[12px] mt-1.5">
            <AdminText source={"Download කළ ZIP එකම (හෝ database.sql එක) තෝරන්න — මුලින්ම"} /><b><AdminText source={"Preview"} /></b> <AdminText source={"එකක් පෙන්වනවා (tables/rows ගණන + manifest verify). තහවුරු කළාට පස්සේ විතරයි restore වෙන්නේ."} /></p>
          <label className="field-label mt-4"><AdminText source={"Import Password"} /></label>
          <input type="password" autoComplete="current-password" className="field" value={imPw} onChange={(e) => setImPw(e.target.value)} placeholder={adminText("Import password එක ඇතුළත් කරන්න")} />
          <label className="field-label mt-3"><AdminText source={"Encryption Password"} /><span className="normal-case text-slate-400"><AdminText source={"(encrypted backup එකක් නම් විතරයි — save කර ඇති එක ඉබේම පිරේ)"} /></span></label>
          <input type="password" autoComplete="current-password" className="field" value={encPw} onChange={(e) => setEncPw(e.target.value)} placeholder={adminText("🔒 backup එක encrypt කළ password එක")} />
          <label className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-5 cursor-pointer hover:border-emerald-400 mt-4">
            <input type="file" accept=".sql,.zip" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) prepareImport(f); }} />
            <span className="btn btn-outline !py-2 !px-4 !text-[12px]"><AdminText source={"Choose Backup File (.zip / .sql)"} /></span>
            <span className="text-slate-500 text-[12.5px]"><AdminText source={"backup file එක තෝරන්න…"} /></span>
          </label>
          <div className="mt-3 text-[11px] text-slate-400">
            <AdminText source={"⚠ File එක තේරුවම යටින් Preview එකක් එනවා — එහිදී tables තෝරලා (partial restore ද පුළුවන්), RESTORE කියා ලියා තහවුරු කළ යුතුයි. Import එකට කලින් safety backup එකකුත් (විකල්පය) ඉබේම download වේ."} /></div>
        </div>
      </div>

      <section className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-extrabold text-slate-900"><AdminText source={"🕐 Live Auto-Backup / Confirmation Email Check"} /></h3>
          <button type="button" className="btn btn-outline !text-xs" disabled={repairingTimer || savingSch} onClick={repairTimer}>{repairingTimer ? adminText("Repairing…") : adminText("Install / Repair database timer")}</button>
          <button type="button" className="btn btn-outline !text-xs" disabled={diagnosticsBusy} onClick={checkBackupDiagnostics}>{diagnosticsBusy ? adminText("Checking…") : adminText("Live status පරීක්ෂා කරන්න")}</button>
        </div>
        <p className="mt-2 text-xs text-slate-500"><AdminText source={"මෙය read-only check එකකි. Backup එකක් run කරන්නේ හෝ sample email එකක් යවන්නේ නැහැ. සැබෑ run සඳහා Scheduled card එකේ Test Run භාවිත කරන්න."} /></p>
        {diagnosticsError && <p className="mt-2 text-xs text-rose-700">⚠ {adminText(diagnosticsError)}</p>}
        {diagnostics && <div className="mt-3 space-y-2 text-xs text-slate-700">
          <p><AdminText source={"Schedule:"} /><b>{diagnostics.enabled ? adminText(`Enabled · every ${diagnostics.intervalHours}h`) : adminText("Disabled")}</b> <AdminText source={"· Next:"} />{diagnostics.nextRun} <AdminText source={"· Encryption:"} />{diagnostics.encrypted ? adminText("ON (images SQL තුළයි)") : adminText("OFF")}</p>
          <p><AdminText source={"Database timer:"} /><b>{!diagnostics.timer?.available ? adminText("SQL installer අවශ්‍යයි / status unavailable ⚠") : !diagnostics.timer.installed || !diagnostics.timer.job?.active ? adminText("NOT active ⚠") : adminText("Installed and active ✓")}</b> <AdminText source={"· Last HTTP:"} />{diagnostics.timer?.lastResponse?.statusCode ?? adminText("Not observed")}{diagnostics.timer?.lastResponse?.timedOut ? adminText(" · TIMEOUT") : ""}{diagnostics.timer?.lastResponse?.transportError ? adminText(" · Transport error") : ""}</p>
          <p><AdminText source={"Cron heartbeat:"} /><b>{diagnostics.cronObservedRecently ? adminText("Observed recently ✓") : adminText("NOT confirmed ⚠")}</b> · {diagnostics.cron?.at ?? adminText("No observation yet")} · {diagnostics.cron?.phase ?? adminText("unknown")}</p>
          <p><AdminText source={"Last successful backup:"} />{diagnostics.lastSuccess ?? adminText("Unknown")} <AdminText source={"· Consecutive scheduled runs:"} /><b>{diagnostics.recurringRunsObserved ? adminText("Observed ✓") : adminText("Not proven yet ⚠")}</b> <AdminText source={"· Observed gaps:"} />{diagnostics.intervalsMinutes.join(", ") || "—"} <AdminText source={"min"} /></p>
          <p><AdminText source={"Email: SMTP-accepted reports"} />{diagnostics.smtpAcceptedReports} <AdminText source={"· Pending"} />{diagnostics.pendingReports}. <b><AdminText source={"SMTP acceptance ≠ inbox receipt; inbox receipt තහවුරු කර නැහැ."} /></b></p>
          {diagnostics.recentRuns.map((r) => <p key={r.file + r.at} className="break-all rounded-lg bg-slate-50 p-2">{r.at} · {adminText(r.status)} · {r.manualTest ? adminText("MANUAL TEST") : adminText("SCHEDULED")} <AdminText source={"· email"} />{r.email} · {r.file}</p>)}
          {diagnostics.warnings.map((w) => <p key={adminText(w)} className="rounded-lg bg-amber-50 p-2 text-amber-900">⚠ {adminText(w)}</p>)}
        </div>}
      </section>

      <section className="card mt-6 p-5">
        <h3 className="font-extrabold"><AdminText source={"🔒 Encrypted images පමණක් පරීක්ෂා කරන්න"} /></h3>
        <p className="mt-2 text-xs text-slate-600"><AdminText source={"අලුත් encrypted ZIP එකේ encrypted-media/ALL-IMAGES.enc තුළ Board, bot, template සහ අනෙකුත් captured files සැබෑ bytes ලෙස encrypt කර තිබේ. එම .enc ගොනුව තෝරා ඉහළ Encryption password එකෙන් මෙතැන බලන්න. SQL import/restore කිරීමක් නැහැ. මුළු ZIP එක Preview කළ විටත් image payload එක SQL එක සමඟ ගැළපෙන බව පරීක්ෂා කරයි."} /></p>
        <label className={`btn btn-outline mt-3 !text-xs ${mediaOnlyBusy ? "pointer-events-none opacity-50" : ""}`}>
          <input type="file" accept=".enc" disabled={mediaOnlyBusy} className="hidden" onChange={e => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) void inspectEncryptedImages(f); }} />
          {mediaOnlyBusy ? adminText("Decrypting / verifying…") : adminText("Choose ALL-IMAGES.enc — images only")}
        </label>
        {mediaOnlyPreview && <BackupMediaPreview media={mediaOnlyPreview.media} audit={mediaOnlyPreview.audit} />}
      </section>
      {/* IMPORT PREVIEW */}
      {preview && (
        <div className="card mt-6 border-l-4 border-emerald-500 p-6">
          <h3 className="text-lg font-extrabold text-slate-900"><AdminText source={"📋 Import Preview —"} />{preview.fileName}</h3>
          <div className="mt-2 text-[12px] text-slate-600">{adminText(preview.manifestMsg)}</div>
          <div className="mt-1 text-[12px] text-slate-500">
            <AdminText source={"Tables"} />{preview.tables.length} <AdminText source={"· Rows"} />{preview.totalRows} <AdminText source={"· File"} />{formatFileSize(preview.fileSize)}
            {preview.encrypted ? adminText(" · 🔒 Encrypted backup") : ""}
            {preview.manifest ? adminText(` · Backup දිනය: ${preview.manifest.generatedAt?.slice(0, 10)}`) : ""}
          </div>
          {(preview.siteAssets.length || preview.siteSourceCount || preview.sitePublicSqlCount) ? (
            <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-[12px] text-indigo-900">
              🌐 <b><AdminText source={"Site update package තියෙනවා"} /></b> <AdminText source={"— public files"} />{Math.max(preview.siteAssets.length, preview.sitePublicSqlCount)}<AdminText source={"ක් (අලුත් icons/images) · design/source files"} />{preview.siteSourceCount}<AdminText source={"ක් (සියලු CSS · mouse-cursor · mega-menu · hotline cards)"} />{preview.siteHashState === "verified" ? adminText(" · ✅ hash verify හරි") : preview.siteHashState === "mismatch" ? adminText(" · ⚠ hash ගැළපෙන්නේ නෑ!") : preview.siteHashState === "unchecked" ? adminText(" · ℹ️ hash නෑ") : ""}
              <div className="mt-0.5 text-[11px] text-indigo-700/80">
                <AdminText source={"Import එක දත්ත/settings/PDFs/images restore කරයි. CSS, Gazette glass design, News language fix, WhatsApp icon සහ signup area dropdown වැනි code ZIP එකේ site-source/ තුළ ඇත; Import එකෙන් code/SQL deploy නොවේ. අලුත් site එකකට source නැවත deploy කර schema.sql මුලින් run කරන්න. දැනට deploy වූ design එක Import එකෙන් වෙනස් නොවේ."} /></div>
            </div>
          ) : (
            <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
              <AdminText source={"ℹ️ මේ backup එකේ"} /><b><AdminText source={"site update package"} /></b> <AdminText source={"එකක් (CSS/mouse-cursor/icons) නෑ — පරණ backup එකක් විය හැක. දත්ත + settings + storage images විතරක් restore වේ; අලුත් design එක ඕන නම් අලුත්ම backup එකක් ගන්න."} /></div>
          )}

          <BackupMediaPreview media={preview.inspectedMedia} audit={preview.mediaAudit} />
          <div className="mt-4 flex gap-2">
            <button className="btn btn-outline !px-3 !py-1 !text-[11px]" onClick={() => setSelected(Object.fromEntries(preview.tables.map((t) => [t.name, t.known])))}>
              <AdminText source={"සියල්ල තෝරන්න"} /></button>
            <button className="btn btn-outline !px-3 !py-1 !text-[11px]" onClick={() => setSelected(Object.fromEntries(preview.tables.map((t) => [t.name, false])))}>
              <AdminText source={"සියල්ල අයින් කරන්න"} /></button>
          </div>

          <div className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {preview.tables.map((t) => (
              <label key={t.name} className={`flex items-center gap-2.5 px-3 py-1.5 text-[12px] ${t.known ? "cursor-pointer hover:bg-slate-50" : "opacity-50"}`}>
                <input
                  type="checkbox"
                  disabled={!t.known}
                  checked={!!selected[t.name]}
                  onChange={(e) => setSelected((s) => ({ ...s, [t.name]: e.target.checked }))}
                />
                <span className="flex-1 font-mono text-slate-800">{t.name}</span>
                <span className="tabular-nums text-slate-500">{t.rows} <AdminText source={"rows"} /></span>
                {!t.known && <span className="text-[10.5px] font-bold text-rose-500"><AdminText source={"නොදන්නා table — skip වේ"} /></span>}
              </label>
            ))}
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2 text-[12px] text-slate-600">
            <input type="checkbox" className="mt-0.5" checked={safetyFirst} onChange={(e) => setSafetyFirst(e.target.checked)} />
            <span>🛡 <b><AdminText source={"Import එකට කලින්"} /></b> <AdminText source={"දැන් තියන site එකේ safety backup එකක් auto-download කරන්න"} /><span className="font-bold text-emerald-600"><AdminText source={"(නිර්දේශිතයි)"} /></span> <AdminText source={"— වැරදුණොත් ආපහු යන්න පුළුවන්"} /></span>
          </label>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input autoComplete="off" className="field !w-52 !py-2 !text-[12px]" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={adminText("තහවුරු කරන්න: RESTORE")} />
            <button className="btn btn-primary !px-4 !py-2 !text-[12.5px] disabled:opacity-50" disabled={busy || confirmText !== "RESTORE"} onClick={confirmImport}>
              <AdminText source={"✅ Restore කරන්න"} /></button>
            <button className="btn btn-outline !px-4 !py-2 !text-[12.5px]" disabled={busy} onClick={() => setPreview(null)}>
              <AdminText source={"අවලංගු කරන්න"} /></button>
          </div>
          <div className="mt-2 text-[11px] text-slate-400"><AdminText source={"⚠ තෝරගත් tables වල දැන් තියන දත්ත සම්පූර්ණයෙන් replace වේ. Login ගිණුම් (auth.users) වලට මෙයින් බලපෑමක් නෑ."} /></div>
        </div>
      )}

      {/* PASSWORDS */}
      <div className="card p-6 mt-6">
        <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
          <KeyRound size={19} className="text-amber-600" /> <AdminText source={"Backup Passwords (superadmin පමණි)"} /></h3>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 mt-4">
          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold text-slate-500"><AdminText source={"DOWNLOAD PASSWORD"} /></div>
            <div className="text-[15px] font-extrabold text-slate-900 mt-1 tabular-nums">
              {secrets ? (showPw ? secrets.download : "••••••••••••") : "—"}
            </div>
            <div className="flex gap-2 mt-3">
              <input autoComplete="new-password" className="field !py-1.5 !text-[12px]" placeholder={adminText("අලුත් password")} value={newDl} onChange={(e) => setNewDl(e.target.value)} />
              <button
                className="btn btn-primary !py-1.5 !px-3 !text-[12px]"
                onClick={async () => {
                  if (!newDl.trim()) return show("⚠ අලුත් password එකක් දෙන්න");
                  const err = await setBackupSecret("backup_download_password", newDl.trim());
                  if (err) return show(`⚠ ${err}`);
                  void logActivity("PASSWORD_CHANGE", "Backup DOWNLOAD password changed");
                  setSecrets((s) => (s ? { ...s, download: newDl.trim() } : s));
                  setNewDl("");
                  show("✅ Download password එක වෙනස් කළා");
                }}
              >
                <Save size={13} /> <AdminText source={"Change"} /></button>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold text-slate-500"><AdminText source={"IMPORT PASSWORD"} /></div>
            <div className="text-[15px] font-extrabold text-slate-900 mt-1 tabular-nums">
              {secrets ? (showPw ? secrets.importPw : "••••••••••••") : "—"}
            </div>
            <div className="flex gap-2 mt-3">
              <input autoComplete="new-password" className="field !py-1.5 !text-[12px]" placeholder={adminText("අලුත් password")} value={newIm} onChange={(e) => setNewIm(e.target.value)} />
              <button
                className="btn btn-primary !py-1.5 !px-3 !text-[12px]"
                onClick={async () => {
                  if (!newIm.trim()) return show("⚠ අලුත් password එකක් දෙන්න");
                  const err = await setBackupSecret("backup_import_password", newIm.trim());
                  if (err) return show(`⚠ ${err}`);
                  void logActivity("PASSWORD_CHANGE", "Backup IMPORT password changed");
                  setSecrets((s) => (s ? { ...s, importPw: newIm.trim() } : s));
                  setNewIm("");
                  show("✅ Import password එක වෙනස් කළා");
                }}
              >
                <Save size={13} /> <AdminText source={"Change"} /></button>
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
            <div className="text-[11px] font-bold text-slate-500"><AdminText source={"🔒 ENCRYPTION PASSWORD"} /></div>
            <div className="text-[15px] font-extrabold text-slate-900 mt-1 tabular-nums break-all">
              {secrets ? (showPw ? (secrets.encryption || adminText("(තවම set කර නැත)")) : "••••••••••••") : "—"}
            </div>
            <div className="text-[10.5px] text-slate-400 mt-1">
              <AdminText source={"අලුත් encrypted backups වලට මෙයයි යොදන්නේ. වෙනස් කළාට පරණ backups වල පරණ password එකමයි ඕනේ."} /></div>
            <div className="flex gap-2 mt-3">
              <input autoComplete="new-password" className="field !py-1.5 !text-[12px]" placeholder={adminText("අලුත් password")} value={newEnc} onChange={(e) => setNewEnc(e.target.value)} />
              <button
                className="btn btn-primary !py-1.5 !px-3 !text-[12px]"
                onClick={async () => {
                  if (!newEnc.trim()) return show("⚠ අලුත් password එකක් දෙන්න");
                  const value = newEnc.trim();
                  const err = await setBackupSecret("backup_encryption_password", value);
                  if (err) return show(`⚠ ${err}`);
                  void logActivity("PASSWORD_CHANGE", "Backup ENCRYPTION password changed");
                  setSecrets((s) => (s ? { ...s, encryption: value } : s));
                  setEncPw(value);
                  setNewEnc("");
                  show("✅ Encryption password එක වෙනස් කළා");
                }}
              >
                <Save size={13} /> <AdminText source={"Change"} /></button>
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button className="btn btn-outline !py-1.5 !px-3 !text-[11.5px]" onClick={() => setShowPw(!showPw)}>
            {showPw ? <EyeOff size={13} /> : <Eye size={13} />} {showPw ? adminText("සඟවන්න") : adminText("passwords පෙන්වන්න")}
          </button>
          <span className="text-[11px] text-slate-400"><AdminText source={"මේ passwords තුනම පෙන්වන්නේ superadmin ගිණුමට පමණයි — Download, Import සහ Encryption වෙන වෙනම මෙතනින් වෙනස් කරන්න පුළුවන්."} /></span>
        </div>
      </div>

      {/* BACKUP HISTORY — කවුද / කවදාද / වෙලාව කීයද */}
      <div className="card p-6 mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
              <History size={19} className="text-indigo-700" /> <AdminText source={"Backup History"} /></h3>
            <p className="text-slate-500 text-[12px] mt-1">
              <AdminText source={"අලුත්ම history සටහන්"} />{BACKUP_HISTORY_KEEP}<AdminText source={"ක් විතරක් තබා ගනී — පරණ සටහන් auto-delete වේ. Delete එකෙන් මැකෙන්නේ history සටහන විතරයි; MEGA/Supabase ZIP file එක මැකෙන්නේ නෑ (superadmin පමණි)."} /></p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn btn-outline !py-1.5 !px-3 !text-[11.5px] !text-rose-600"
              onClick={() => void pruneHistoryNow()}
              disabled={historyLoading || pruningHistory}
            >
              <Trash2 size={13} /> {pruningHistory ? adminText("Deleting...") : adminText(`Delete old (keep ${BACKUP_HISTORY_KEEP})`)}
            </button>
            <button
              className="btn btn-outline !py-1.5 !px-3 !text-[11.5px]"
              onClick={() => void loadBackupHistory()}
              disabled={historyLoading}
            >
              <RefreshCw size={13} className={historyLoading ? "animate-spin" : ""} /> <AdminText source={"Refresh"} /></button>
          </div>
        </div>

        {historyError ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-800">
            <AdminText source={"⚠ Backup history එක තවම load කරන්න බෑ. අලුත් FINAL SQL එක Supabase එකේ run කළාම"} /><span className="font-mono"> <AdminText source={"backup_history"} /></span>
            <AdminText source={"table එක හැදිලා ඉතිහාසය save වෙන්න පටන් ගනී."} /></div>
        ) : history.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-[12px] text-slate-400">
            {historyLoading ? adminText("History එක load වෙනවා…") : adminText("තවම backup history සටහන් නෑ — ඊළඟ download/import එකෙන් පටන් save වේ.")}
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
            {history.map((h) => {
              const meta =
                h.action === "import"
                  ? { label: "⬆ Import / Upload", tone: "bg-indigo-100 text-indigo-700" }
                  : h.action === "safety_download"
                    ? { label: "🛡 Safety Download", tone: "bg-amber-100 text-amber-700" }
                    : h.action === "scheduled"
                      ? { label: "📅 Scheduled", tone: "bg-sky-100 text-sky-700" }
                      : { label: "⬇ Download", tone: "bg-emerald-100 text-emerald-700" };
              return (
                <div key={h.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50">
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${meta.tone}`}>{adminText(meta.label)}</span>
                  <div className="min-w-[190px] flex-1">
                    <div className="truncate text-[12.5px] font-extrabold text-slate-900" title={h.file_name}>{h.file_name || "—"}</div>
                    <div className="text-[11px] text-slate-500">
                      {h.actor_name || h.actor_email || adminText("Superadmin")}
                      {h.actor_role ? adminText(` · ${h.actor_role}`) : ""}
                      {h.detail ? adminText(` · ${h.detail}`) : ""}
                    </div>
                  </div>
                  <div className="text-right text-[11px] leading-relaxed text-slate-500">
                    <div className="font-bold text-slate-700">{formatHistoryTime(h.created_at)}</div>
                    <div>
                      {formatFileSize(h.file_size)}
                      {h.tables_count != null ? adminText(` · ${h.tables_count} tables`) : ""}
                      {h.rows_count != null ? adminText(` · ${Number(h.rows_count).toLocaleString()} rows`) : ""}
                      {h.encrypted ? adminText(" · 🔒 Encrypted") : ""}
                      {h.status && h.status !== "success" ? adminText(` · ${h.status}`) : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    title={adminText("Delete this history record (ZIP file is not deleted)")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-black text-rose-600 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={deletingHistoryId === h.id}
                    onClick={() => void deleteHistoryEntry(h)}
                  >
                    <Trash2 size={13} /> {deletingHistoryId === h.id ? "..." : adminText("Delete")}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 📋 BACKUP COVERAGE — site එකේ හැම දෙයක්ම backup එකට එනවද? */}
      <div className="card p-6 mt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldCheck size={19} className="text-emerald-600" /> <AdminText source={"Backup Coverage — සියල්ල ඇතුළත්ද?"} /></h3>
          <button
            onClick={() => void loadCoverage()}
            disabled={coverageBusy}
            className="btn btn-outline !py-2 !px-3.5 !text-[11.5px]"
          >
            <RefreshCw size={13} className={coverageBusy ? "animate-spin" : ""} /> {coverageBusy ? adminText("පරීක්ෂා කරමින්…") : adminText("දැන් පරීක්ෂා කරන්න")}
          </button>
        </div>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
          <AdminText source={"User විස්තර · Admin විස්තර · Login accounts (password සහිතව) · Images · Excel (Members/Voters) · Settings · Chat · Logs —"} /><b><AdminText source={"site එකේ තියෙන හැම දෙයක්ම"} /></b> <AdminText source={"backup ZIP එකට එනවද කියා මෙතනින් බලන්න. සංඛ්‍යා පෙන්වන්නේ"} /><b><AdminText source={"දැන් site එකේ තියෙන ඇත්ත ගාණ"} /></b> <AdminText source={"— backup එකට යන්නේත් ඒවාමයි."} /></p>

        {!coverage && (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-[12px] text-slate-500">
            <AdminText source={"තාම පරීක්ෂා කරලා නෑ — උඩ තියෙන"} /><b><AdminText source={"“දැන් පරීක්ෂා කරන්න”"} /></b> <AdminText source={"ඔබන්න."} /></div>
        )}

        {coverage && (
          <>
            <div className={`mt-3 rounded-2xl border p-4 text-[12px] font-bold ${coverage.complete ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
              {coverage.complete
                ? adminText(`✅ Backup inventory ගණන් ලබාගත්තා (file download සාර්ථකත්වය export වෙලාවේ පරීක්ෂා වේ) — ${coverage.total} විතරයි බලලා තහවුරු කළා (${coverage.ok}ක දත්ත තියෙනවා${coverage.empty ? ` · ${coverage.empty}ක දත්ත තාම නෑ` : ""})`)
                : adminText(`⚠ කොටස් ${coverage.unknown}ක ගාණ ගන්න බැරි වුණා — ආයේ උත්සාහ කරන්න`)}
              {coverageAt && <span className="ml-2 font-normal text-[10.5px] opacity-70">({formatHistoryTime(coverageAt)})</span>}
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {coverage.groups.map((g) => (
                <div key={adminText(g.title)} className="rounded-2xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <div className="text-[12.5px] font-extrabold text-slate-800">{g.icon} {adminText(g.title)}</div>
                    <span className="text-[10px] font-black text-slate-400">{g.ok}/{g.rows.length}</span>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {g.rows.map((r: CoverageRow) => (
                      <li key={r.key} className="flex items-start gap-1.5 text-[11.5px] leading-snug">
                        <span className={r.status === "ok" ? "text-emerald-600" : r.status === "empty" ? "text-slate-400" : "text-amber-500"}>
                          {r.status === "ok" ? "✓" : r.status === "empty" ? "•" : "?"}
                        </span>
                        <span className="flex-1 text-slate-600">{adminText(r.label)}</span>
                        <span className="tabular-nums font-bold text-slate-500">
                          {r.count == null ? "—" : r.count.toLocaleString("en-US")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 📅 SCHEDULED AUTO-BACKUP — දවස් ගාණ + වෙලාව + Supabase/MEGA */}
      <div className="card p-6 mt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <CalendarClock size={19} className="text-indigo-600" /> <AdminText source={"Scheduled Auto-Backup"} /></h3>
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${sch.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
            {sch.enabled ? adminText("AUTO ON") : adminText("AUTO OFF")}
          </span>
        </div>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
          <b><AdminText source={"දවසට පැය කීයකට වරක්ද"} /></b> <AdminText source={"කියා තෝරලා Save කරන්න — **Save කරපු වේලාවෙන් ඊළඟ පැයෙන්** පටන් ගන්නවා (රෑ 12 බලා ඉන්නේ නෑ). උදා: පැය 4කට වරක් තෝරලා රාත්‍රී 9:10ට Save කළොත් → 22:00, 02:00, 06:00 … ඒ වගේ. එතකොට backup එක ඉබේම අරගෙන තෝරපු තැනට (Supabase සහ/හෝ MEGA) upload වෙනවා. පළවෙනි backup එක"} /><b><AdminText source={"Save කරපු වේලාවෙන් ඊළඟ පැයේ මුලට"} /></b> <AdminText source={"යයි (උදා: රාත්‍රී 9:10ට Save කළොත් අද 22:00ට, ඊට පස්සේ පැය 4කට වරක් නම් 02:00, 06:00 …). මේක"} /><b><AdminText source={"manual Download එකට සම්පූර්ණයෙන්ම සමාන FULL ZIP එකමයි"} /></b> <AdminText source={"— schema + logins (password සහිතව) + images + registers ඔක්කොම එක්ක. කැමති නම් පහළින්"} /><b><AdminText source={"Encryption Password එකෙන් encrypt"} /></b> <AdminText source={"කරන්නත් පුළුවන් — එතකොට Import කරද්දී ඒ password එකම ඉල්ලනවා."} /></p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={sch.enabled} onChange={(e) => setSch({ ...sch, enabled: e.target.checked })} />
            <span><b><AdminText source={"Auto-backup on කරන්න"} /></b><br /><span className="text-slate-500"><AdminText source={"Save කරපු වේලාවෙන් ඊළඟ පැයෙන් පටන් ගෙන පැය"} />{sch.intervalHours}<AdminText source={"කට වරක් ඉබේම ගනී"} /></span></span>
          </label>
          <div>
            <label className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400"><AdminText source={"දවසට පැය කීයකට වරක්ද?"} /></label>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {SCHEDULE_HOUR_OPTIONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setSch({ ...sch, intervalHours: h })}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-extrabold ${sch.intervalHours === h ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                >
                  {adminText(h)}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={24}
                value={sch.intervalHours}
                onChange={(e) => setSch({ ...sch, intervalHours: normalizeScheduleHours(e.target.value) })}
                className="w-16 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-[12px] outline-none focus:border-indigo-400 focus:bg-white"
              />
              <span className="text-[11px] text-slate-500"><AdminText source={"පැය"} /></span>
            </div>
            <div className="mt-1 text-[10px] text-slate-400"><AdminText source={"24න් බෙදෙන ගාණක් තෝරන්න (1, 2, 3, 4, 6, 8, 12, 24)"} /></div>
          </div>
          <div>
            <label className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400"><AdminText source={"ඊළඟට යන වෙලාවන්"} /></label>
            <div className="mt-1 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-[11.5px] font-bold leading-relaxed text-indigo-700">
              {(sch.savedAt ? upcomingRunTimes(sch) : upcomingRunTimes({ ...sch, savedAt: new Date().toISOString() })).join(" · ")}
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              <AdminText source={"දවසට"} />{Math.round(24 / sch.intervalHours)} <AdminText source={"වරක් · ශ්‍රී ලංකා වේලාවෙන් · පටන් ගැන්ම save කරපු වේලාවෙන්"} /></div>
          </div>
          <div>
            <label className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400"><AdminText source={"තබා ගන්නා copies"} /></label>
            <input
              type="number"
              min={MIN_KEEP_COPIES}
              max={MAX_KEEP_COPIES}
              value={sch.keepCount}
              onChange={(e) => setSch({ ...sch, keepCount: Math.min(MAX_KEEP_COPIES, Math.max(MIN_KEEP_COPIES, parseInt(e.target.value, 10) || 8)) })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[12.5px] outline-none focus:border-indigo-400 focus:bg-white"
            />
            <div className="mt-0.5 text-[10px] text-slate-400">
              <AdminText source={"ඊට වඩා පරණ auto-backup ඉබේම මැකේ ·"} />{MIN_KEEP_COPIES}–{MAX_KEEP_COPIES} <AdminText source={"අතර"} /></div>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={sch.toSupabase} onChange={(e) => setSch({ ...sch, toSupabase: e.target.checked })} />
            <span><b><AdminText source={"Supabase එකටත් දාන්න"} /></b><br /><span className="text-slate-500"><AdminText source={"private “backups” bucket එකට (site එක ඇතුළේම copy එකක්)"} /></span></span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={sch.toMega} onChange={(e) => setSch({ ...sch, toMega: e.target.checked })} />
            <span><b><AdminText source={"MEGA එකටත් දාන්න"} /></b><br /><span className="text-slate-500"><AdminText source={"ඔයාගේ MEGA ගිණුමේ folder එකකට auto upload වෙනවා"} /></span></span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={sch.encrypt} onChange={(e) => setSch({ ...sch, encrypt: e.target.checked })} />
            <span>
              <b><AdminText source={"🔒 Encryption Password එකෙන් encrypt කරන්න"} /></b><br /><span><AdminText source={"Auth password recovery ඇතුළත් වන්නේ Encryption ON නම් පමණයි. නව Auth SQL setup අවශ්‍යයි."} /></span><br />
              <span className="text-slate-500"><AdminText source={"ඉහළ දාපු Encryption Password එකමයි — Import කරද්දී ඒකම දෙද්දී විතරයි ඇරෙන්නේ"} /></span>
              {sch.encrypt && secrets && !secrets.encryption && (
                <span className="mt-1 block font-bold text-rose-600"><AdminText source={"⚠ Encryption Password එක තාම set කරලා නෑ — ඉහළින් set කරන්න. Password එක save කරන තුරු auto backup එක නවතී; plaintext backup යවන්නේ නැහැ."} /></span>
              )}
              {sch.encrypt && secrets?.encryption && (
                <span className="mt-1 block font-bold text-emerald-600"><AdminText source={"✓ Encryption Password එක set කරලා තියෙනවා"} /></span>
              )}
            </span>
          </label>
        </div>

        {sch.toMega && (
          <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
            <div className="text-[12px] font-extrabold text-slate-800"><AdminText source={"🔴 MEGA ගිණුම"} /></div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              <AdminText source={"Backup වලටම"} /><b><AdminText source={"වෙන්ම හදපු MEGA ගිණුමක්"} /></b> <AdminText source={"පාවිච්චි කරන්න. එහි"} /><b><AdminText source={"2FA දාලා තියෙන්න බෑ"} /></b> <AdminText source={"(auto login හිරවෙනවා). Password එක superadmin ලට විතරක් පෙනෙන රහස් තැනක save වෙනවා; ආයෙත් සම්පූර්ණයෙන් පෙන්වන්නේ නෑ."} /></p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <input
                type="email"
                value={megaEmail}
                onChange={(e) => setMegaEmail(e.target.value)}
                placeholder={adminText("MEGA email එක")}
                autoComplete="off"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[12.5px] outline-none focus:border-indigo-400"
              />
              <input
                type="password"
                value={megaPwInput}
                onChange={(e) => setMegaPwInput(e.target.value)}
                placeholder={megaPwSaved ? adminText("Password එක save වෙලා ✓ (අලුත් එකක් දාන්න නම් ලියන්න)") : adminText("MEGA password එක")}
                autoComplete="new-password"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[12.5px] outline-none focus:border-indigo-400"
              />
              <input
                type="text"
                value={sch.megaFolder}
                onChange={(e) => setSch({ ...sch, megaFolder: e.target.value })}
                placeholder={adminText("Folder නම (උදා: MPCS Backups)")}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[12.5px] outline-none focus:border-indigo-400"
              />
            </div>
          </div>
        )}

        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[11.5px] leading-relaxed text-amber-800">
          <b><AdminText source={"⏰ Timer එක:"} /></b> <AdminText source={"පහත එක් SQL installer එක මුලින් Supabase SQL Editor එකේ run කරන්න. ඉන්පසු Schedule Save / Repair timer මගින් timer install/repair ස්වයංක්‍රීයව සිදුවේ. SQL එකට passwords/secrets paste කරන්න එපා."} />{cronSecret ? adminText("Cron secret එක තියෙනවා ✓") : adminText("Schedule Save කරන විට secret එක සෑදේ")} <AdminText source={"— පහත SQL එක copy කරලා"} /><b><AdminText source={"Supabase → SQL Editor"} /></b> <AdminText source={"එකේ"} /><b><AdminText source={"එක වරක්"} /></b> <AdminText source={"run කරන්න. ඊට පස්සේ දවස්/වෙලාව වෙනස් කරන හැම එකම මෙතැනින් විතරයි."} /><div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void generateCronSecret()} className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-amber-700">
              <KeyRound size={12} className="mr-1 inline" /> {cronSecret ? adminText("අලුත් secret එකක් හදන්න") : adminText("Cron secret එක හදන්න")}
            </button>
            {(
              <button
                type="button"
                onClick={() => {
                  const sql = buildCronSql(window.location.origin, cronSecret);
                  void (navigator.clipboard ? navigator.clipboard.writeText(sql) : Promise.reject(new Error("clipboard unavailable"))).then(
                    () => show("✅ SQL එක copy වුණා — Supabase SQL Editor එකේ paste කරලා Run කරන්න"),
                    () => setShowCronSql(true)
                  );
                }}
                className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-extrabold text-amber-700 ring-1 ring-amber-300 hover:bg-amber-100"
              >
                <Copy size={12} className="mr-1 inline" /> <AdminText source={"SQL එක copy කරන්න"} /></button>
            )}
            {(
              <button type="button" onClick={() => setShowCronSql((v) => !v)} className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-extrabold text-amber-700 ring-1 ring-amber-300 hover:bg-amber-100">
                {showCronSql ? adminText("SQL එක හංගන්න") : adminText("SQL එක බලන්න")}
              </button>
            )}
          </div>
          {showCronSql && (
            <textarea
              readOnly
              value={buildCronSql(typeof window !== "undefined" ? window.location.origin : "", cronSecret)}
              className="mt-2 h-44 w-full rounded-xl border border-amber-200 bg-white p-3 font-mono text-[10.5px] text-slate-700 outline-none"
              onFocus={(e) => e.target.select()}
            />
          )}
        </div>

        {/* 📧 ඊමේල් වාර්තාව — හැම auto-backup එකකටම පස්සේ */}
        <div className="mt-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
          <div className="text-[12px] font-extrabold text-slate-800"><AdminText source={"📧 ඊමේල් වාර්තාව (සාර්ථක / අසාර්ථක)"} /></div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
            <AdminText source={"හැම auto-backup එකකටම පස්සේ"} /><b><AdminText source={"file නම · file වර්ගය · file ප්‍රමාණය · තත්ත්වය · ගත වූ වේලාව · දිනය/දවස"} /></b> <AdminText source={"සහිත backup upload අවසන් වූ වහාම මේ request එකෙන්ම SMTP email යැවීමට උත්සාහ කරයි. Fail වුණොත් private queue එකේ තබා ඊළඟ cron check එකේ retry කරයි; Backup History එකේ SMTP accepted / PENDING තත්ත්වය පෙන්වයි. ලිපින එකතු කරන්නේ"} />{" "}
            <a href="/admin/emails" className="font-extrabold text-indigo-700 underline"><AdminText source={"Admin → Emails → “Auto Backup Reports”"} /></a> <AdminText source={"එකෙන්."} /></p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
              {reportEmails.length ? adminText(`📮 ${reportEmails.join(" · ")}`) : adminText("⚠ තාම ලිපිනයක් දාලා නෑ")}
            </span>
            <button
              type="button"
              onClick={() => void sendTestReport()}
              disabled={reportBusy}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {reportBusy ? adminText("යවමින්…") : adminText("Test report එකක් යවන්න")}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button onClick={() => void saveSchedule()} disabled={savingSch} className="btn btn-primary !py-2.5 !px-4 !text-[12px]">
            <Save size={13} /> {savingSch ? adminText("Saving…") : adminText("Save schedule")}
          </button>
          <button onClick={() => void testScheduleRun()} disabled={testingSch || savingSch} className="btn btn-outline !py-2.5 !px-4 !text-[12px]">
            <Play size={13} /> {testingSch ? adminText("Backup කරනවා…") : adminText("දැන්ම Test එකක් දුවවන්න")}
          </button>
          <span className="text-[11px] text-slate-500">
            {(() => {
              const last = history.find((h) => h.action === "scheduled");
              return sch.enabled
                ? `ඊළඟ auto backup: ${nextRunLabel(sch)} (LK)${last ? ` · අන්තිම එක: ${formatHistoryTime(last.created_at)} (${last.status})` : " · තාම එකක්වත් ගිහින් නෑ"}`
                : last
                  ? `අන්තිම scheduled එක: ${formatHistoryTime(last.created_at)} (${last.status})`
                  : "Scheduled එක off කරලා තියෙන්නේ";
            })()}
          </span>
        </div>
      </div>

      {/* EXTRA SAFETY — scheduled + cloud */}
      <div className="card p-6 mt-6">
        <h3 className="text-lg font-extrabold text-slate-900"><AdminText source={"🛡️ අමතර ආරක්ෂාව"} /></h3>
        <div className="grid gap-4 sm:grid-cols-2 mt-3 text-[12px] text-slate-600">
          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="font-extrabold text-slate-800"><AdminText source={"📅 Scheduled auto-backup"} /></div>
            <p className="mt-1">
              <AdminText source={"උඩ තියෙන"} /><b><AdminText source={"Scheduled Auto-Backup"} /></b> <AdminText source={"card එකෙන් දවස් ගාණයි වෙලාවයි තෝරලා Save කරන්න — backup එක ඉබේම Supabase එකට සහ/හෝ MEGA එකට යනවා. සියල්ල Backup History එකේ “Scheduled” කියා සටහන් වෙනවා."} /></p>
          </div>
          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="font-extrabold text-slate-800"><AdminText source={"☁️ Supabase Pro — දෛනික backups"} /></div>
            <p className="mt-1">
              <AdminText source={"Pro plan එක ($25/මාසෙට) ගත්තා නම් Supabase එකෙන්ම හැමදාම auto-backup + point-in-time recovery ලැබෙනවා. මේ ZIP backup එකට අමතර දෙවෙනි ආරක්ෂාවක් විදිහට නිර්දේශ කරනවා — supabase.com → Project → Settings → Billing එකෙන් upgrade කළ හැක."} /></p>
          </div>
        </div>
      </div>

      {/* animated overlay */}
      {anim && (
        <div className="fixed inset-0 z-[100] bg-slate-900/55 backdrop-blur-sm flex items-center justify-center">
          <div className="bg-white rounded-3xl p-8 w-[340px] text-center shadow-2xl">
            {!anim.done ? (
              <>
                <div className="mx-auto w-16 h-16 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin" />
                <div className="mt-4 font-extrabold text-slate-900 text-[14px]">{adminText(anim.msg)}</div>
                <div className="mt-3 h-2 rounded-full bg-indigo-100 overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all duration-300" style={{ width: `${anim.pct}%` }} />
                </div>
                <div className="mt-2 text-[11px] text-slate-500 tabular-nums">{anim.pct}%</div>
              </>
            ) : (
              <>
                <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center">
                  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                </div>
                <div className="mt-4 font-extrabold text-emerald-700 text-[14px]">{adminText(anim.msg)}</div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
