"use client";
import { AdminText, useAdminLocale } from "@/lib/admin-locale";


// ============================================================================
// Data & Live Metrics — REAL Excel/CSV import + per-file PDF/CSV download
// Format: Member Number, NIC, FULL NAME, ADDRESS, POSTAL ADDRESS, GENDER
// ============================================================================

import { useEffect, useMemo, useState } from "react";
import {
  Database, Download, FileSpreadsheet, Printer, Trash2, UploadCloud, UsersRound, Vote,
} from "lucide-react";
import { AdminTopbar, dbInsert, useNotice } from "@/components/admin";
import { logActivity } from "@/lib/activity";
import { authedClient } from "@/lib/supabase/client";
import { MEMBER_FILES, SETTINGS, VOTER_FILES } from "@/lib/seed";
import {registerOriginalSetupMissing,extractRegisterOriginalSetup} from "@/lib/register-originals-setup";
import {useLang} from "@/lib/i18n";
import { RegisterOriginalStorageError, preserveRegisterOriginal, validateRegisterOriginalFile } from "@/lib/register-originals";
import { isCompleteRegisterRow } from "@/lib/register-rows";
import { PdfProgressOverlay, type PdfProgressState } from "@/components/pdf-progress";
import type { RegisterPdfProgress } from "@/lib/pdf-register";
import { AdminSpecialAccessPanel } from "@/components/admin-special-access";

const MODES = [
  { key: "append", label: "Append to existing list" },
  { key: "replace-file", label: "Replace matching file(s) only" },
  { key: "replace-all", label: "Replace entire existing list" },
];

const BATCH = 500;

function stripExt(name: string) {
  return name.replace(/\.(xlsx|xls|xlsm|csv)$/i, "");
}

type ParsedRow = {
  member_no: string;
  nic: string;
  full_name: string;
  address: string;
  postal_address: string;
  gender: string;
};

const HINTS: Record<keyof ParsedRow, string[]> = {
  member_no: ["membernumber", "memberno", "no", "number", "serial", "serialno", "සාමාජිකඅංකය", "අංකය", "අංක"],
  nic: ["nic", "nicno", "nicnumber", "nationalidentitycard", "identitycard", "හැඳුනුම්පත", "ජාතිකහැඳුනුම්පත", "ජාහැ"],
  full_name: ["fullname", "name", "membername", "සම්පූර්ණනම", "නම"],
  address: ["address", "homeaddress", "ලිපිනය", "ගම", "නිවාසලිපිනය"],
  postal_address: ["postaladdress", "postal", "mailingaddress", "තැපැල්ලිපිනය"],
  gender: ["gender", "sex", "ස්ත්‍රීපුරුෂ", "ස්ත්‍රිපුරුෂ", "භේදය"],
};
const NIC_LIKE = /^(\d{9}[vVxX]|\d{12}|\d{10}|0+)$/;

// ✅ ඔයාගේ excel වල title/notes පේළි (උදා: "කාරක සභා 41 සාමාජික ලේඛනය") ඉවත් —
//    ඇත්ත member පේළියක් වෙන්න නම් තීරු 6ම (අංකය · NIC · නම · ලිපිනය · තැපැල් · ස්ත්‍රී/පුරුෂ)
//    පිරී තිබිය යුතුයි. එක තීරුවක් හිස් නම් ඒ පේළිය කියවන්නේ නෑ.
function isRealMemberRow(r: ParsedRow): boolean {
  const no = r.member_no.trim();
  const name = r.full_name.trim();
  if (no.length > 25 || name.length > 100) return false; // title/note පේළි
  return isCompleteRegisterRow(r);
}

function parseRows(grid: unknown[][]): ParsedRow[] {
  const rowsIn = grid.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? "").trim() !== ""));
  if (!rowsIn.length) return [];
  const norm = (x: unknown) => String(x ?? "").toLowerCase().replace(/[^a-z0-9\u0d80-\u0dff]/g, "");
  const hit = (c: string, keys: string[]) => keys.some((k) => c === k || (k.length > 1 && c.includes(k)));

  // ✅ NIC තියෙන files (ලියාපදිංචි ලේඛන) වල header නෑ — මුලින්ම මේක බලන්න
  const probe = rowsIn.slice(0, 6);
  const col1Nic = probe.filter((r) => NIC_LIKE.test(String(r[1] ?? "").trim())).length;
  const col2Nic = probe.filter((r) => NIC_LIKE.test(String(r[2] ?? "").trim())).length;
  const looksData = col1Nic >= 1 || col2Nic >= 1;

  // header detection: දැන් වැඩ කරන්නේ data-file නොවන විට පමණයි
  const row0 = rowsIn[0].map(norm);
  const matches = row0.filter((c) => Object.values(HINTS).flat().some((k) => hit(c, [k]))).length;
  const hasHeader = !looksData && matches >= 2;

  if (hasHeader) {
    const idxOf = (keys: string[]) => row0.findIndex((c) => hit(c, keys));
    const map = {
      member_no: idxOf(HINTS.member_no),
      nic: idxOf(HINTS.nic),
      full_name: idxOf(HINTS.full_name),
      address: idxOf(HINTS.address),
      postal_address: idxOf(HINTS.postal_address),
      gender: idxOf(HINTS.gender),
    };
    return rowsIn
      .slice(1)
      .map((r) => {
        const g = (i: number) => (i >= 0 ? String(r[i] ?? "").trim() : "");
        return {
          member_no: g(map.member_no),
          nic: g(map.nic),
          full_name: g(map.full_name),
          address: g(map.address),
          postal_address: g(map.postal_address),
          gender: g(map.gender),
        };
      })
      .filter((r) => isRealMemberRow(r));
  }

  // ✅ header නැති ඔයාගේ excel format එක — කොලම අනුව: අංකය, NIC, නම, ලිපිනය, තැපැල්, ස්ත්‍රී/පුරුෂ
  return rowsIn
    .map((r) => {
      const c = r.map((x) => String(x ?? "").trim());
      if (col2Nic > col1Nic) {
        // [අංකය, නම, NIC, ලිපිනය, තැපැල්, ස්ත්‍රී/පුරුෂ]
        return { member_no: c[0] ?? "", full_name: c[1] ?? "", nic: c[2] ?? "", address: c[3] ?? "", postal_address: c[4] ?? "", gender: c[5] ?? "" };
      }
      // [අංකය, NIC, නම, ලිපිනය, තැපැල්, ස්ත්‍රී/පුරුෂ] ← ඔයාගේ format එක
      return { member_no: c[0] ?? "", nic: c[1] ?? "", full_name: c[2] ?? "", address: c[3] ?? "", postal_address: c[4] ?? "", gender: c[5] ?? "" };
    })
    .filter((r) => isRealMemberRow(r));
}

async function parseSpreadsheet(file: File): Promise<ParsedRow[]> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  // ✅ raw: true — member numbers "33/02" වගේ text විදිහටම තියෙන්න ඕනේ (date විදිහට නොවෙන)
  const wb = XLSX.read(buf, { type: "array", raw: true });
  // ✅ සියලු sheets පරීක්ෂා කරයි — මුල් sheet එක හිස්/cover නම් ඊළඟ එකෙන් data ගනී
  const out: ParsedRow[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
    out.push(...parseRows(grid as unknown[][]));
    if (out.length) break;
  }
  return out;
}

/* ------------------------------------------------------------------ PDF -- */
async function buildPdf(label: string, kind: "member" | "voter", rows: ParsedRow[], onProgress: (info: RegisterPdfProgress) => void) {
  const { buildRegisterPdf } = await import("@/lib/pdf-register");
  await buildRegisterPdf({ kind, label, rows, onProgress });
}

function downloadCsv(label: string, rows: ParsedRow[]) {
  const head = ["Member Number", "NIC", "FULL NAME", "ADDRESS", "POSTAL ADDRESS", "GENDER"];
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const body = rows.map((r) => [r.member_no, r.nic, r.full_name, r.address, r.postal_address, r.gender].map(esc).join(","));
  const blob = new Blob(["\uFEFF" + [head.join(","), ...body].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${label}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ------------------------------------------------------------- panels ---- */
function ImportPanel({ kind, title }: { kind: "member" | "voter"; title: string }) {
  const { text: adminText } = useAdminLocale();
  const { show, node } = useNotice();
  const {lang}=useLang();
  const [originalSetupRequired,setOriginalSetupRequired]=useState(false);
  const [setupBusy,setSetupBusy]=useState(false);
  async function downloadOriginalSetup(){
    setSetupBusy(true);
    try{
      const sb=await authedClient();const {data}=await sb.auth.getSession();
      const response=await fetch('/api/backup/schema',{headers:{Authorization:'Bearer '+(data.session?.access_token??'')},cache:'no-store'});
      if(!response.ok)throw new Error(lang==='si'?'Setup SQL බාගැනීමට active superadmin ලෙස පිවිසෙන්න.':'Sign in as an active superadmin to download setup SQL.');
      const sql=extractRegisterOriginalSetup(await response.text());
      const url=URL.createObjectURL(new Blob([sql],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='register-originals-setup.sql';a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
    }catch(e){show(`⚠ ${(e as Error).message}`);}finally{setSetupBusy(false);}
  }
  const [mode, setMode] = useState("append");
  const [chosen, setChosen] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState("");
  const [prog, setProg] = useState("");
  const [files, setFiles] = useState<{ file_name: string; rows: number }[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [fileOpen, setFileOpen] = useState(false);
  const [anim, setAnim] = useState<PdfProgressState | null>(null);

  const table = kind === "member" ? "member_rows" : "voter_rows";
  const total = useMemo(() => files.reduce((a, b) => a + b.rows, 0), [files]);

  async function loadFiles() {
    const sb = await authedClient();
    const { data } = await sb.from("data_files").select("file_name, rows").eq("kind", kind).order("rows", { ascending: false });
    const real = ((data as { file_name: string; rows: number }[]) ?? []).map((f) => ({ file_name: f.file_name, rows: Number(f.rows) }));
    setFiles(real); // demo files නෑ — real uploads පමණයි
    setSelected((prev) =>
      real.some((f) => stripExt(f.file_name) === prev) ? prev : real[0] ? stripExt(real[0].file_name) : ""
    );
  }

  async function syncCounters(sb: Awaited<ReturnType<typeof authedClient>>) {
    const [{ data: all, error: countErr }, counts, tableCount] = await Promise.all([
      sb.from("data_files").select("rows").eq("kind", kind),
      // 🎯 ඇත්ත ගණන — තීරු 6ම පිරුණු, duplicate රහිත rows (register_counts)
      sb.rpc("register_counts"),
      sb.from(table).select("id", { count: "exact", head: true }),
    ]);
    if (countErr) throw new Error(countErr.message);
    const list = ((all as { rows: number }[]) ?? []);
    const fileRows = list.reduce((a, b) => a + Number(b.rows), 0);
    const count = list.length;
    const real = (counts.data ?? null) as { members?: number; voters?: number } | null;
    const realCount =
      !counts.error && typeof (kind === "member" ? real?.members : real?.voters) === "number"
        ? Number(kind === "member" ? real?.members : real?.voters)
        : typeof tableCount.count === "number"
          ? tableCount.count
          : fileRows;
    // settings වල ලියවෙන්නේ ඇත්ත DB ගණනයි (Excel row sum එක නොවේ)
    const sum = realCount;
    const settings =
      kind === "member"
        ? [
            { key: "members_total", value: String(sum) },
            { key: "members_files_count", value: String(count) },
          ]
        : [
            { key: "voters_total", value: String(sum) },
            { key: "voters_files_count", value: String(count) },
          ];
    const { error } = await sb.from("system_settings").upsert(settings, { onConflict: "key" });
    if (error) throw new Error(error.message);
    return { sum, count };
  }

  useEffect(() => {
    loadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function upload() {
    if (!chosen.length) return show("⚠ කරුණාකර file එකක් තෝරන්න");
    // 🛡 MANUAL ONLY — file එක තේරුවම කිසිම දෙයක් auto upload වෙන්නේ නෑ.
    //    මේ button එක එබූ විට විතරයි. Destructive modes වලට අතින් තහවුරු කිරීමක් ඕනේ.
    if (mode !== "append") {
      const msg =
        mode === "replace-all"
          ? `⚠ මුළු ${kind === "member" ? "සාමාජික" : "ඡන්ද දායක"} ලැයිස්තුවම මකා අලුත් file එකෙන් පුරවන්නද?`
          : "⚠ එකම නම තියෙන file(s) මකා අලුත් ඒවා දාන්නද?";
      if (typeof window !== "undefined" && !window.confirm(adminText(msg))) return;
    }
    setBusy(true);
    try {
      const sb = await authedClient();
      await logActivity("REGISTER_UPLOAD_STARTED","",{status:"started",files:chosen.length});
      const names = chosen.map((f) => stripExt(f.name));

      // Validate schema, parse ALL files and preserve original bytes BEFORE any
      // destructive replace. Old uploads without bytes cannot be reconstructed.
      const readiness = await sb.from("data_files").select("original_file_url,original_file_name,original_file_size,original_sha256").limit(0);
      if (readiness.error) {
        const missing=registerOriginalSetupMissing(readiness.error);setOriginalSetupRequired(missing);
        throw new Error(missing
          ?(lang==='si'?'Original Excel storage SQL setup අවශ්‍යයි. පහත Setup SQL download කර database owner මගින් run කර නැවත Upload කරන්න. පවතින rows වෙනස් කර නැහැ.':'Original Excel storage setup is missing. Download Setup SQL below, run it as database owner, then retry Upload. Existing rows have not changed.')
          :(lang==='si'?'Upload අවසර/connection තහවුරු කළ නොහැක. නැවත sign in කර උත්සාහ කරන්න. පවතින rows වෙනස් කර නැහැ.':'Upload access/connection could not be verified. Sign in again and retry. Existing rows have not changed.'));
      }
      setOriginalSetupRequired(false);
      const prepared = [];
      for (const file of chosen) {
        validateRegisterOriginalFile(file);
        setProg(`Validating and preserving ${file.name}…`);
        const rows = await parseSpreadsheet(file);
        if (!rows.length) throw new Error(`${file.name} — හිස් හෝ අවශ්‍ය columns නැහැ; දත්ත වෙනස් කර නැහැ.`);
        const original = await preserveRegisterOriginal(sb, file, kind);
        prepared.push({ file, rows, original });
      }

      if (mode === "replace-all") {
        setProg("Clearing existing list…");
        const cleared = await sb.from(table).delete().neq("id", "00000000-0000-0000-0000-000000000000");
        if (cleared.error) throw new Error(cleared.error.message);
        const clearedFiles = await sb.from("data_files").delete().eq("kind", kind);
        if (clearedFiles.error) throw new Error(clearedFiles.error.message);
      } else if (mode === "replace-file") {
        setProg("Replacing matching files…");
        for (const n of names) {
          const cleared = await sb.from(table).delete().eq("file_name", n);
          if (cleared.error) throw new Error(cleared.error.message);
          const clearedFiles = await sb.from("data_files").delete().eq("kind", kind).eq("file_name", n);
          if (clearedFiles.error) throw new Error(clearedFiles.error.message);
        }
      }

      for (let fi = 0; fi < chosen.length; fi++) {
        const { file, rows, original } = prepared[fi];
        const label = stripExt(file.name);
        for (let i = 0; i < rows.length; i += BATCH) {
          // ✅ voter_rows එකේ voter_no column — member_no නොවෙන විදිහට map වෙනවා
          const batch = rows.slice(i, i + BATCH).map((r) => {
            const base = { nic: r.nic, full_name: r.full_name, address: r.address, postal_address: r.postal_address, gender: r.gender, file_name: label };
            return kind === "member" ? { ...base, member_no: r.member_no } : { ...base, voter_no: r.member_no };
          });
          const { error } = await sb.from(table).insert(batch);
          if (error) throw new Error(error.message);
          setProg(`Uploading ${label} — ${Math.min(i + BATCH, rows.length).toLocaleString()} / ${rows.length.toLocaleString()} rows`);
        }
        const removedMetadata = await sb.from("data_files").delete().eq("kind", kind).eq("file_name", label);
        if (removedMetadata.error) throw new Error(removedMetadata.error.message);
        const metadataWrite = await sb.from("data_files").insert({ kind, file_name: label, rows: rows.length, ...original });
        if (metadataWrite.error) throw new Error(metadataWrite.error.message);
      }

      // live totals -> main site counters
      const { sum } = await syncCounters(sb);
      await dbInsert("data_imports", { kind, mode, files: names.join(",") });
      await logActivity("REGISTER_UPLOAD","",{status:"success",files:prepared.length,rows:prepared.reduce((n,f)=>n+f.rows.length,0)});
      show(`✅ ${chosen.length} file(s) processed — ${sum.toLocaleString()} ${kind === "member" ? "members" : "voters"} total`);
      setChosen([]);
      await loadFiles();
    } catch (e) {
      if(e instanceof RegisterOriginalStorageError&&e.setupRequired)setOriginalSetupRequired(true);
      await logActivity("REGISTER_UPLOAD_FAILED","",{status:"failed",files:chosen.length});
      show(`⚠ ${(e as Error).message}`);
    }
    setProg("");
    setBusy(false);
  }

  async function deleteSheet(f: { file_name: string; rows: number }) {
    const label = stripExt(f.file_name);
    const listName = kind === "member" ? adminText("Members") : adminText("Eligible Voters");
    if (!confirm(adminText(`"${label}" sheet එක මකන්නද?\nඑහි rows ${f.rows.toLocaleString()}ම ${listName} live ලැයිස්තුවෙන් අයින් වෙනවා. මේක ආපසු ගන්න බෑ.`))) return;
    setDeleting(label);
    setProg(`Deleting ${label}…`);
    try {
      const sb = await authedClient();
      const { error: rowErr } = await sb.from(table).delete().eq("file_name", label);
      if (rowErr) throw new Error(rowErr.message);
      const { error: fileErr } = await sb.from("data_files").delete().eq("kind", kind).eq("file_name", f.file_name);
      if (fileErr) throw new Error(fileErr.message);
      const { sum } = await syncCounters(sb);
      await dbInsert("data_imports", { kind, mode: "delete-file", files: label });
      void logActivity("DATA_DELETE", `${listName} sheet "${label}" deleted (${f.rows.toLocaleString()} rows)`);
      await loadFiles();
      show(`✅ "${label}" sheet එක මැකුණා — ඉතිරි ${listName}: ${sum.toLocaleString()}`);
    } catch (e) {
      show(`⚠ ${(e as Error).message}`);
    }
    setProg("");
    setDeleting("");
  }

  async function deleteAllSheets() {
    if (!files.length) return;
    const listName = kind === "member" ? adminText("Members") : adminText("Eligible Voters");
    if (!confirm(adminText(`${listName} එකට upload කරපු sheets ${files.length}ම මකන්නද?\nRows ${total.toLocaleString()}ම live ලැයිස්තුවෙන් අයින් වෙනවා. මේක ආපසු ගන්න බෑ.`))) return;
    setDeleting("__all__");
    setProg(`Deleting all ${listName} sheets…`);
    try {
      const sb = await authedClient();
      const { error: rowErr } = await sb.from(table).delete().not("id", "is", null);
      if (rowErr) throw new Error(rowErr.message);
      const { error: fileErr } = await sb.from("data_files").delete().eq("kind", kind);
      if (fileErr) throw new Error(fileErr.message);
      await syncCounters(sb);
      const names = files.map((f) => stripExt(f.file_name));
      await dbInsert("data_imports", { kind, mode: "delete-all", files: names.join(",") });
      void logActivity("DATA_DELETE", `All ${listName} sheets deleted (${files.length} files, ${total.toLocaleString()} rows)`);
      setSelected("");
      await loadFiles();
      show(`✅ ${listName} uploaded sheets සියල්ල මැකුණා`);
    } catch (e) {
      show(`⚠ ${(e as Error).message}`);
    }
    setProg("");
    setDeleting("");
  }

  async function downloadPdf() {
    const label = selected || stripExt(files[0]?.file_name ?? "register");
    // ⏱ "ඉතිරි වෙලාව" (ETA) සහිත animated overlay
    setAnim({ label, pct: 0, page: 0, totalPages: 0, elapsedMs: 0, etaMs: null, done: false });
    try {
      const sb = await authedClient();
      let rows: ParsedRow[] = [];
      const { data } = await sb.from(table).select("*").eq("file_name", label).limit(20000);
      rows = (data as ParsedRow[]) ?? [];
      if (!rows.length) {
        show("⚠ මේ file එකට data නෑ — මුලින් Excel upload කරන්න");
        setAnim(null);
        return;
      }
      await buildPdf(label, kind, rows, (info) => setAnim({ label, ...info, done: false }));
      setAnim((prev) => (prev ? { ...prev, pct: 100, done: true } : null));
      setTimeout(() => setAnim(null), 2600);
    } catch (e) {
      setAnim(null);
      show(`⚠ ${(e as Error).message}`);
    }
  }

  // Excel sheet එකේ හැම cell එකකටම Iskoola Pota ෆොන්ට් දානවා
  function applyBookFont(ws: Record<string, unknown>) {
    try {
      const range = (ws["!ref"] as string) || "";
      if (!range) return;
      const dec = range.split(":").map((c) => c.replace(/\D/g, ""));
      const maxCol = Number(dec[1] ?? dec[0] ?? 20);
      const maxRow = Number(range.split(":")[1]?.replace(/\D/g, "") ?? 200);
      for (let r = 0; r <= maxRow; r++) {
        for (let c = 0; c <= maxCol; c++) {
          const addr = String.fromCharCode(65 + (c % 26)) + (c >= 26 ? String(Math.floor(c / 26)) : "") + (r + 1);
          const cell = ws[addr] as { s?: Record<string, unknown> } | undefined;
          if (!cell) continue;
          cell.s = { ...(cell.s ?? {}), font: { name: "Iskoola Pota", sz: 11 } };
        }
      }
    } catch {
      /* style නොදැම්මත් export එක වැඩ කරයි */
    }
  }

  function downloadSample(xlsx: boolean) {
    const head = ["Member Number", "NIC", "FULL NAME", "ADDRESS", "POSTAL ADDRESS", "GENDER"];
    const sample = [{ member_no: "001", nic: "123456789012", full_name: "මදුරංග", address: "හෙට්ටිපොල", postal_address: "හෙට්ටිපොල", gender: "Male" }];
    if (xlsx) {
      (async () => {
        const XLSX = await import("xlsx");
        const ws = XLSX.utils.json_to_sheet(sample, { header: head });
        const wb = XLSX.utils.book_new();
        // ✅ "ඉස්කෝල පොත" ෆොන්ට් — Excel cell font (Iskoola Pota)
        applyBookFont(ws);
        XLSX.utils.book_append_sheet(wb, ws, "Members");
        XLSX.writeFile(wb, `member-template.xlsx`);
      })();
    } else downloadCsv("member-template", sample);
  }

  return (
    <div className="card p-6">
      {node}
      {originalSetupRequired&&<div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 mb-4 text-sm text-amber-950">
        <b>{lang==='si'?'Original Excel upload setup අවශ්‍යයි':'Original Excel upload setup required'}</b>
        <p className="mt-2">{lang==='si'?'Database එකේ original workbook columns/private bucket setup එක සම්පූර්ණ නැහැ. Superadmin විසින් පහත SQL එක බාගෙන SQL Editor එකේ database owner ලෙස run කරන්න. ඊට පසු නැවත Upload කරන්න. මෙය පවතින register rows මකන්නේ නැහැ.':'Original workbook columns/private bucket setup is incomplete. A superadmin should download this SQL and run it in SQL Editor as database owner, then retry Upload. This does not delete existing register rows.'}</p>
        <button type="button" disabled={setupBusy||busy} onClick={downloadOriginalSetup} className="btn btn-outline mt-3">{setupBusy?'…':lang==='si'?'Setup SQL බාගන්න':'Download Setup SQL'}</button>
      </div>}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
          <Database size={19} className="text-indigo-700" /> {title}
        </h3>
        <span className="badge-blue rounded-full px-3 py-1 text-[11px] font-bold tabular-nums">
          {total.toLocaleString()} {kind === "member" ? adminText("Members") : adminText("Voters")}
        </span>
      </div>
      <p className="text-slate-500 text-[12px] mt-1.5">
        {kind === "member"
          ? adminText("Upload member spreadsheet files (.xlsx / .xls / .csv) — rows are parsed and counted automatically (කාරක සභා 52).")
          : adminText("Upload verified voter records from the electoral register file to update the live eligible voters count.")}
      </p>

      <div className="mt-5">
        <label className="field-label">
          <AdminText source={"Select"} />{kind === "member" ? adminText("Member Register") : adminText("Electoral Register")} <AdminText source={"File(s) (Excel .xlsx, .xls or CSV):"} /></label>
        <label className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-5 cursor-pointer hover:border-indigo-400">
          <input
            type="file"
            multiple
            accept=".csv,.xlsx,.xls,.xlsm"
            className="hidden"
            onChange={(e) => setChosen(Array.from(e.target.files ?? []))}
          />
          <span className="btn btn-outline !py-2 !px-4 !text-[12px]"><AdminText source={"Choose Files"} /></span>
          <span className="text-slate-500 text-[12.5px]">
            {chosen.length ? chosen.map((f) => f.name).join(", ") : adminText("No file chosen")}
          </span>
        </label>
        <div className="mt-2.5 rounded-xl bg-indigo-50 border border-indigo-100 px-4 py-2.5 text-[11px] text-indigo-900 leading-relaxed">
          <AdminText source={"💡 Tip: To ensure Sinhala text renders without question marks (??), upload Excel (.xlsx) directly or save as \"CSV UTF-8\"."} /></div>
      </div>

      <div className="mt-4 flex flex-wrap gap-4">
        {MODES.map((m) => (
          <label key={m.key} className="flex items-center gap-2 text-[12.5px] text-slate-700 font-semibold cursor-pointer">
            <input type="radio" name={`mode-${kind}`} checked={mode === m.key} onChange={() => setMode(m.key)} className="accent-indigo-700" />
            {adminText(m.label)}
          </label>
        ))}
      </div>

      <button className="btn btn-primary w-full mt-4 disabled:opacity-60" disabled={busy || !!deleting} onClick={upload}>
        <UploadCloud size={16} /> {busy || deleting ? (prog || adminText("Processing…")) : adminText("Upload & Process File")}
      </button>
      {(busy || deleting) && (
        <div className="mt-2.5 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
          <div className="h-full rounded-full bg-indigo-600 transition-all duration-500" style={{ width: "100%", animation: "pulse 1s infinite" }} />
        </div>
      )}

      {/* uploaded sheets — එකින් එක හෝ සියල්ලම මකන්න (live rows ත් අයින් වේ) */}
      <div className="border-t border-slate-100 mt-6 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="field-label !mb-1"><AdminText source={"Uploaded sheets ("} />{files.length})</div>
            <p className="text-[11px] text-slate-400">
              <AdminText source={"Sheet එකක් මැකුවම එහි rows සියල්ලම live"} />{kind === "member" ? adminText("Members") : adminText("Eligible Voters")} <AdminText source={"ලැයිස්තුවෙන් සහ counters වලින් අයින් වේ."} /></p>
          </div>
          <button
            className="btn btn-outline !py-1.5 !px-3 !text-[11px] !border-rose-200 !text-rose-600 hover:!bg-rose-50 disabled:opacity-50"
            onClick={() => void deleteAllSheets()}
            disabled={!files.length || busy || !!deleting}
            title={adminText("Upload කරපු sheets සියල්ල මකන්න")}
          >
            <Trash2 size={13} /> {deleting === "__all__" ? adminText("Deleting…") : adminText("Delete all sheets")}
          </button>
        </div>
        {files.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-4 text-center text-[11.5px] text-slate-400">
            <AdminText source={"Upload කරපු sheets නෑ"} /></div>
        ) : (
          <div className="mt-3 max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {files.map((f) => {
              const label = stripExt(f.file_name);
              return (
                <div key={`${f.file_name}-${f.rows}`} className="flex items-center gap-2.5 px-3 py-2">
                  <FileSpreadsheet size={14} className="shrink-0 text-emerald-600" />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-slate-800">{adminText(label)}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{f.rows.toLocaleString()} <AdminText source={"rows"} /></span>
                  <button
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                    onClick={() => void deleteSheet(f)}
                    disabled={busy || !!deleting}
                    title={adminText(`"${label}" sheet එක මකන්න`)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* download */}
      <div className="border-t border-slate-100 mt-6 pt-5">
        <div className="field-label">
          <AdminText source={"Download"} />{kind === "member" ? adminText("Registered") : adminText("Elective")} <AdminText source={"Members by File:"} /></div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <button className="field !w-auto min-w-[200px] flex items-center justify-between gap-3 font-semibold" onClick={() => setFileOpen(!fileOpen)}>
              <span className="flex items-center gap-2">
                <FileSpreadsheet size={15} className="text-slate-400" />
                {selected || adminText(`All Files (${total.toLocaleString()})`)}
              </span>
              <span className="text-slate-400">⌄</span>
            </button>
            {fileOpen && (
              <div className="absolute z-40 mt-2 w-64 card p-2 shadow-xl max-h-72 overflow-y-auto">
                {files.map((f) => (
                  <button
                    key={f.file_name}
                    className="w-full px-3 py-2 rounded-lg hover:bg-indigo-50 text-[12px] flex justify-between"
                    onClick={() => {
                      setSelected(stripExt(f.file_name));
                      setFileOpen(false);
                    }}
                  >
                    <span className="font-semibold text-slate-800">{stripExt(f.file_name)}</span>
                    <span className="text-slate-400 tabular-nums">{f.rows.toLocaleString()}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="btn btn-amber !py-2 !px-4 !text-[12px]" onClick={downloadPdf}>
            <Printer size={14} /> <AdminText source={"Download (PDF)"} /></button>
          <button
            className="btn btn-primary !py-2 !px-4 !text-[12px]"
            onClick={async () => {
              const label = selected || stripExt(files[0]?.file_name ?? "register");
              const sb = await authedClient();
              const { data } = await sb.from(table).select("*").eq("file_name", label).limit(20000);
              let rows = (data as ParsedRow[]) ?? [];
              if (!rows.length) {
                show("⚠ මේ file එකට data නෑ — මුලින් Excel upload කරන්න");
                return;
              }
              downloadCsv(label, rows);
            }}
          >
            <Download size={14} /> <AdminText source={"Download (CSV)"} /></button>
        </div>
      </div>

      <div className="border-t border-slate-100 mt-5 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[12px] font-bold text-slate-700"><AdminText source={"Expected Columns Format:"} /></div>
          <div className="flex gap-2">
            <button className="btn btn-outline !py-1.5 !px-3 !text-[11px]" onClick={() => downloadSample(true)}>
              <AdminText source={"📋 Sample (.xlsx)"} /></button>
            <button className="btn btn-outline !py-1.5 !px-3 !text-[11px]" onClick={() => downloadSample(false)}>
              <AdminText source={"⬇ Sample CSV"} /></button>
          </div>
        </div>
        <code className="mt-2 block rounded-xl bg-slate-900 text-emerald-300 px-4 py-2.5 text-[11.5px]">
          <AdminText source={"Member Number, NIC, FULL NAME, ADDRESS, POSTAL ADDRESS, GENDER"} /></code>
        <p className="text-slate-400 text-[10.5px] mt-2">
          <AdminText source={"RFC-4180 standard CSV supported. Quotes around commas are handled automatically."} />{kind === "voter" && adminText(" Verified voters count automatically syncs.")}
        </p>
      </div>

      {/* animated PDF overlay — ඉතිරි වෙලාව (ETA) සහිත */}
      {anim && <PdfProgressOverlay state={anim} kind={kind} lang="en" />}
    </div>
  );
}

export default function AdminDataPage() {
  const { text: adminText } = useAdminLocale();
  return (
    <div>
      <AdminTopbar title={adminText("Data & Live Metrics")} sub={adminText("Manage operational data registries — member spreadsheets & electoral register files")} />

      <div className="card p-5 mb-6 border-l-4 border-indigo-600 text-[12.5px] text-slate-600 leading-relaxed">
        <b className="text-slate-900"><AdminText source={"කාරක සභා 52 · සාමාජිකයන්"} />{SETTINGS.members_total.toLocaleString()} <AdminText source={"· චන්ද හිමියන්"} />{SETTINGS.voters_total.toLocaleString()}</b>
        <br />
        <AdminText source={"එක් එක් කාරක සභාවේ සාමාජික ලැයිස්තුව Excel ගොනුවක් ලෙස උඩුගත කරන්න. එය Member Number, NIC, FULL NAME, ADDRESS, POSTAL ADDRESS, GENDER යන කොලම වලින් සමන්විත විය යුතුයි. උඩුගත කළ පසු සැබෑ සාමාජික ගණන ස්වයංක්‍රීයව ගණනය වී ප්‍රධාන වෙබ් අඩවියේ පෙන්වයි. Download වලින් එක් එක් ගොනුවේ සාමාජිකයන්ගේ දත්ත සහිත PDF එකක් ලබා ගත හැක."} /></div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ImportPanel kind="member" title={adminText("Members Directory Registry (කාරක සභා 52)")} />
        <ImportPanel kind="voter" title={adminText("Electoral Register / චන්ද හිමි ලැයිස්තුව")} />
      </div>

      {/* 🔐 Download With Special — අවසර දෙන පැනලය (F28 වගේ) */}
      <AdminSpecialAccessPanel />
    </div>
  );
}
