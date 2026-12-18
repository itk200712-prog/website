"use client";

// ============================================================================
// Member / Voter directory table — REAL uploaded registry data
//  Members: # | MEMBER NO | FULL NAME | NIC | ADDRESS | POSTAL ADDRESS | GENDER
//  Voters:  # | VOTER NO  | FULL NAME | NIC | ADDRESS | POSTAL ADDRESS | GENDER
// ============================================================================

import { useEffect, useMemo, useState } from "react";
import { rowMatchKind } from "@/lib/search";
import { Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, Eye, FileSpreadsheet, Layers, Printer, Search, Users, X } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { createAnonClient } from "@/lib/supabase/anon";
import { RegisterNotice } from "@/components/register-notice";
import { PdfProgressOverlay, type PdfProgressState } from "@/components/pdf-progress";
import {
  SPECIAL_ACCESS_TABLE, SPECIAL_ACCESS_LABEL, accessStateFromRow, canUseSpecialDownload, specialFileLabel,
  type SpecialAccessState,
} from "@/lib/special-access";
import { authedClient } from "@/lib/supabase/client";
import { displayRegisterRows, filterCompleteRegisterRows, isCompleteRegisterRow } from "@/lib/register-rows";
import type { DataFile, MemberRow, RegisterNoticeSetting, VoterRow } from "@/lib/types";

type AnyRow = (MemberRow | VoterRow) & { member_no?: string; voter_no?: string; postal_address?: string; file_name?: string };

/* ✅ member number ස්වාභාවික අනුපිළිවෙළ (1/01, 1/02 … 33/02 … 41/01) */
function natKey(s: string): (string | number)[] {
  return String(s || "")
    .split(/(\d+)/)
    .filter(Boolean)
    .map((p) => (/^\d+$/.test(p) ? Number(p) : p.toLowerCase()));
}
function cmpNat(a: string, b: string): number {
  const ka = natKey(a);
  const kb = natKey(b);
  for (let i = 0; i < Math.max(ka.length, kb.length); i++) {
    const x = ka[i];
    const y = kb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (typeof x === "number" && typeof y === "number") {
      if (x !== y) return x - y;
    } else {
      const sx = String(x);
      const sy = String(y);
      if (sx !== sy) return sx < sy ? -1 : 1;
    }
  }
  return 0;
}

async function fetchAllRows(table: "member_rows" | "voter_rows"): Promise<AnyRow[]> {
  const sb = createAnonClient();
  const out: AnyRow[] = [];
  const BATCH = 1000;
  for (let from = 0; from < 60000; from += BATCH) {
    const { data, error } = await sb.from(table).select("*").range(from, from + BATCH - 1);
    if (error) break;
    const got = (data ?? []) as unknown as AnyRow[];
    out.push(...displayRegisterRows(got));
    if (got.length < BATCH) break;
  }
  return out;
}

// 🔎 සෙවුම් කරන තීරු — address සහ postal_address දෙකම (ලිපිනයෙන් සොයන නිසා)
const SEARCH_FIELDS = ["full_name", "nic", "address", "postal_address", "member_no", "voter_no", "file_name"];

// ✅ ස්ත්‍රී පුරුෂ භාවය — දෙකම එකම නිල් පාටින්
function genderTone(_g: string): string {
  return "indigo";
}

export function DirectoryTable({
  kind,
  totalRows,
  totalFiles,
  notice,
}: {
  kind: "member" | "voter";
  rows?: AnyRow[];
  files?: DataFile[];
  totalRows: number;
  totalFiles: number;
  title?: string;
  sub?: string;
  /** Admin → Settings එකෙන් පාලනය වන "යාවත්කාලීන වෙමින්" notice එක */
  notice?: RegisterNoticeSetting | null;
}) {
  const { t, lang } = useLang();
  const [q, setQ] = useState("");
  const [file, setFile] = useState("all");
  const [fileOpen, setFileOpen] = useState(false);
  const [fileQ, setFileQ] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AnyRow | null>(null);
  const [pdfAnim, setPdfAnim] = useState<PdfProgressState | null>(null);
  // 🔐 "Download With Special" — sign in + admin අවසර තියෙන අයට විතරයි button එක පේන්නේ
  const [special, setSpecial] = useState<SpecialAccessState>("unknown");
  const perPage = 25;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = await authedClient();
        const { data: u } = await sb.auth.getUser();
        if (!u?.user) {
          if (alive) setSpecial("none");
          return;
        }
        const { data, error } = await sb
          .from(SPECIAL_ACCESS_TABLE)
          .select("status")
          .eq("user_id", u.user.id)
          .maybeSingle();
        if (!alive) return;
        setSpecial(error ? "error" : accessStateFromRow(data as { status?: string } | null));
      } catch {
        if (alive) setSpecial("none");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // ✅ professional PDF — තෝරා ඇති file/සොයුම අනුව සියලු member details, සියලු පිටු වලට
  async function downloadPdf(specialMode = false) {
    if (!filtered.length) {
      alert(lang === "si" ? "PDF කිරීමට දත්ත නැත" : "No data to export");
      return;
    }
    const base = file === "all" ? (kind === "member" ? "All-Files-Members" : "All-Files-Voters") : file;
    // ✅ Download With Special → දැන් සර්ච් කරලා ඉන්න result ටික විතරයි, සෙවුමේ නමත් PDF එකේ ලියවෙනවා
    const label = specialMode ? specialFileLabel(base, q) : base;
    // ⏱ "ඉතිරි වෙලාව" (ETA) සහිත animated overlay
    setPdfAnim({ label, pct: 0, page: 0, totalPages: 0, elapsedMs: 0, etaMs: null, done: false });
    try {
      const { buildRegisterPdf } = await import("@/lib/pdf-register");
      await buildRegisterPdf({
        kind,
        label,
        rows: filtered.map((r) => ({ ...r })),
        onProgress: (info) => setPdfAnim({ label, ...info, done: false }),
      });
      setPdfAnim((prev) => (prev ? { ...prev, pct: 100, done: true } : null));
      setTimeout(() => setPdfAnim(null), 2600);
    } catch {
      setPdfAnim(null);
    }
  }

  const [allRows, setAllRows] = useState<AnyRow[]>([]);
  const [files, setFiles] = useState<DataFile[]>([]);
  const [loading, setLoading] = useState(true);

  // ✅ REAL uploaded data පමණයි — demo rows නෑ. member_no අනුව ස්වාභාවික අනුපිළිවෙළ (1/01 සිට).
  //    ලොකු data (50,000+ පේළි) සඳහා progressive load — පළමු batch එකෙන් පස්සේ ම පෙන්වනවා.
  useEffect(() => {
    let alive = true;
    (async () => {
      const table = kind === "member" ? "member_rows" : "voter_rows";
      const sb = createAnonClient();
      // 1) file list මුලින් — ගණන ක්ෂණිකව පෙන්වන්න
      const { data: fl } = await sb.from("data_files").select("file_name, rows").eq("kind", kind);
      if (!alive) return;
      setFiles(((fl as unknown as DataFile[]) ?? []).map((f) => ({ ...f, rows: Number(f.rows) })));

      // 2) rows batches වශයෙන් — එන තැන පෙන්වනවා
      const acc: AnyRow[] = [];
      const BATCH = 1000;
      const cmp = (a: AnyRow, b: AnyRow) =>
        cmpNat((a.member_no ?? a.voter_no ?? "") as string, (b.member_no ?? b.voter_no ?? "") as string) ||
        String(a.file_name || "").localeCompare(String(b.file_name || ""));
      for (let from = 0; from < 60000; from += BATCH) {
        // ⚠️ order("id") නැතුව range() පාවිච්චි කළොත් පිටු දෙකක එකම පේළිය දෙපාරක් එන්න/පේළි
        //    මගහැරෙන්න පුළුවන් (Postgres එකේ පිළිවෙළ ස්ථිර නෑ) → 53,000 පේළි වලදී ගණන් අඩු වේ.
        const { data, error } = await sb
          .from(table)
          .select("*")
          .order("id", { ascending: true })
          .range(from, from + BATCH - 1);
        if (error || !alive) break;
        const got = (data ?? []) as unknown as AnyRow[];
        // ✅ Excel එකේ තීරු 6ම පිරුණු පේළි පමණයි — හිස්/අඩවගු පේළි පෙන්වන්නේ නෑ
        acc.push(...got.filter(isCompleteRegisterRow));
        acc.sort(cmp);
        setAllRows([...acc]);
        if (acc.length) setLoading(false); // ✅ පළමු පේළි ආපු ගමන් ම පෙන්වනවා
        if (got.length < BATCH) break;
      }
      if (!alive) return;
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [kind]);

  // 🔎 exact (අකුරු හරියටම) + loose (සිංහල අකුරු වෙනස්කම් නොසලකා) ගණන්
  const searchStats = useMemo(() => {
    const scope = file === "all" ? allRows : allRows.filter((r) => r.file_name === file);
    if (!q.trim()) return { rows: scope, exact: scope.length, loose: 0 };
    const rows: AnyRow[] = [];
    let exact = 0;
    let loose = 0;
    for (const r of scope) {
      const k = rowMatchKind(r as unknown as Record<string, unknown>, q, SEARCH_FIELDS);
      if (k === "exact") {
        exact += 1;
        rows.push(r);
      } else if (k === "loose") {
        loose += 1;
        rows.push(r);
      }
    }
    return { rows, exact, loose };
  }, [q, file, allRows]);
  // ✅ තෝරාගත් file එකේ / සෙවුමේ ප්‍රතිඵල — හැම විටම එකම (stable) පිළිවෙළ
  const filtered = searchStats.rows;

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const view = filtered.slice((page - 1) * perPage, page * perPage);
  const isMember = kind === "member";
  const noLabel = isMember ? "Member No" : "Voter No";

  const title = isMember
    ? (lang === "si" ? "සාමාජික විස්තර (සියලු සාමාජිකයින්)" : "Member Details (All Members)")
    : (lang === "si" ? t.memberPage.votersTitle : "Eligible Voters");
  const sub = "";
  const searchPlaceholder = isMember
    ? (lang === "si" ? t.memberPage.search : "Search by Name, NIC, Member No, or File...")
    : (lang === "si" ? t.memberPage.search : "Search by Name, NIC, Voter No, or File...");
  const genderLabel = (g: string) =>
    isMember ? (g === "පිරිමි" ? "පිරිමින්" : g === "කාන්තා" ? "කාන්තාවන්" : g) : g;

  const from = filtered.length === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, filtered.length);
  const filesTotal = files.reduce((a, b) => a + Number(b.rows || 0), 0);
  // ✅ මුළු ගණන = DB/settings එකේ සැබෑ ගණන (load වෙන ගමන් වැඩි වන ගණන නෙමෙයි)
  // ✅ REAL total — rows load වුණාට පස්සේ ඇත්තටම පෙන්වන (තීරු 6 පිරුණු, duplicate රහිත) ගණන
  const displayTotal = allRows.length > 0 ? allRows.length : totalRows || filesTotal;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      {/* ═══════════════ register update notice (Admin → Settings) ═══════════════ */}
      <RegisterNotice notice={notice} kind={kind} />

      {/* ═══════════════ premium header ═══════════════ */}
      <div className="relative rounded-[26px] bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 shadow-[0_24px_60px_-24px_rgba(49,46,129,0.55)]">
        {/* ✅ decorative glows විතරක් clip වෙනවා — dropdown එකට බාධාවක් නෑ */}
        <div className="absolute inset-0 overflow-hidden rounded-[26px] pointer-events-none">
          <div className="absolute inset-0 opacity-[0.16]" style={{ backgroundImage: "radial-gradient(circle at 82% 18%, rgba(255,255,255,0.55) 0%, transparent 46%), radial-gradient(circle at 12% 88%, rgba(16,185,129,0.5) 0%, transparent 42%)" }} />
          <div className="absolute top-0 right-0 w-80 h-80 -translate-y-40 translate-x-40 rounded-full bg-emerald-400/15 blur-3xl" />
        </div>
        <div className="relative p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="flex items-start gap-4">
              <div>
                <h1 className="text-[22px] sm:text-2xl font-extrabold text-white flex flex-wrap items-center gap-3 leading-tight">
                  {title}
                  <span className="rounded-full px-3.5 py-1 text-[12px] font-bold tabular-nums bg-emerald-400/15 text-emerald-300 border border-emerald-300/25">
                    {displayTotal.toLocaleString()} {isMember ? "Members" : "Voters"}
                  </span>
                </h1>
                {sub && <p className="text-indigo-100/80 text-[13px] mt-1.5">{sub}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => void downloadPdf(false)}
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 active:scale-[0.97] text-slate-900 font-extrabold text-[13px] px-5 py-3 shadow-lg shadow-amber-500/25 transition-all"
              >
                <Printer size={16} /> {t.memberPage.downloadPdf}
              </button>

              {/* 🔐 Download With Special — sign in + admin අවසර ලැබූ අයට විතරයි.
                  දැන් සර්ච් කරලා ඉන්න result ටික එකම PDF ආකෘතියෙන් බාගත කරයි. */}
              {canUseSpecialDownload(special) && (
                <button
                  onClick={() => void downloadPdf(true)}
                  className="special-dl group relative inline-flex items-center gap-2 overflow-hidden rounded-2xl px-5 py-3 text-[13px] font-extrabold text-white shadow-[0_10px_30px_-10px_rgba(16,185,129,0.9)] transition-all hover:-translate-y-0.5 active:scale-[0.97]"
                  title={
                    lang === "si"
                      ? "දැනට පෙන්වන සෙවුම් ප්‍රතිඵල පමණක් PDF ලෙස බාගන්න"
                      : "Download only the current search results as a PDF"
                  }
                >
                  <span className="special-dl-glow pointer-events-none absolute inset-0" />
                  <Download size={16} className="relative" />
                  <span className="relative">
                    {SPECIAL_ACCESS_LABEL}
                    <span aria-hidden="true" className="ml-1 rounded-full bg-white/25 px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                      {filtered.length.toLocaleString()}
                    </span>
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* ═══════════════ toolbar ═══════════════ */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-indigo-200/80" />
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-2xl bg-white/10 border border-white/20 text-white placeholder:text-indigo-200/70 pl-11 pr-4 py-3 text-[13.5px] font-medium outline-none focus:border-emerald-300/60 focus:bg-white/15 transition-colors"
                placeholder={searchPlaceholder}
              />
            </div>
            <div className="relative">
              <button
                onClick={() => setFileOpen(!fileOpen)}
                className="flex items-center gap-2.5 rounded-2xl bg-white/10 border border-white/20 text-white min-w-[220px] px-4 py-3 text-[13px] font-semibold hover:bg-white/15 transition-colors"
              >
                <FileSpreadsheet size={16} className="text-indigo-200/80" />
                <span className="truncate">{file === "all" ? `${t.memberPage.allFiles} (${displayTotal.toLocaleString()})` : file}</span>
                <span className="ml-auto text-indigo-200/70 text-[10px]">{fileOpen ? "▲" : "▼"}</span>
              </button>
              {fileOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setFileOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white border border-slate-200 p-2 z-[60] shadow-[0_24px_50px_-12px_rgba(15,23,42,0.35)]">
                    <div className="relative">
                      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        value={fileQ}
                        onChange={(e) => setFileQ(e.target.value)}
                        className="field !pl-8 !py-2 !text-[12px]"
                        placeholder={
                          lang === "si"
                            ? `ගොනු ${files.length} අතර සොයන්න...`
                            : `Search across ${files.length} ${files.length === 1 ? "file" : "files"}...`
                        }
                      />
                    </div>
                    <div className="max-h-72 overflow-y-auto mt-1">
                      <button
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[12.5px] font-semibold ${file === "all" ? "bg-indigo-50 text-indigo-700" : "hover:bg-slate-50 text-slate-700"}`}
                        onClick={() => {
                          setFile("all");
                          setFileOpen(false);
                          setPage(1);
                        }}
                      >
                        <span className="flex items-center gap-2">
                          <Layers size={13} /> {t.memberPage.allFiles}
                        </span>
                        <span className="flex items-center gap-2 text-slate-500">
                          <span className="tabular-nums">{displayTotal.toLocaleString()}</span>
                          {file === "all" && <Check size={13} className="text-indigo-600" />}
                        </span>
                      </button>
                      {files
                        .filter((f) => !fileQ.trim() || f.file_name.toLowerCase().includes(fileQ.trim().toLowerCase()))
                        .map((f) => (
                          <button
                            key={f.file_name}
                            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[12px] font-semibold ${file === f.file_name ? "bg-indigo-50 text-indigo-700" : "hover:bg-slate-50 text-slate-700"}`}
                            onClick={() => {
                              setFile(f.file_name);
                              setFileOpen(false);
                              setPage(1);
                            }}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <FileSpreadsheet size={12} className="text-slate-400 shrink-0" />
                              <span className="truncate">{f.file_name}</span>
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              <span className="rounded-md bg-slate-100 text-slate-500 px-1.5 py-0.5 text-[10px] tabular-nums">
                                {f.rows.toLocaleString()} rows
                              </span>
                              {file === f.file_name && <Check size={12} className="text-indigo-600" />}
                            </span>
                          </button>
                        ))}
                    </div>
                    <div className="flex items-center justify-between px-3 pt-2 mt-1 border-t border-slate-100 text-[11px] text-slate-500">
                      <span>
                        {t.memberPage.totalFiles}: <strong className="text-slate-700">{files.length || totalFiles}</strong>
                      </span>
                      <span>
                        {t.memberPage.totalRows}: <strong className="text-slate-700">{displayTotal.toLocaleString()}</strong>
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* meta line */}
          <div className="mt-3 flex items-center gap-2 text-[11.5px] text-indigo-100/70 font-medium">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1">
              {loading
                ? (lang === "si" ? "දත්ත ලැබෙමින්…" : "Loading data…")
                : (lang === "si"
                    ? `පෙන්වන්නේ ${from.toLocaleString()}–${to.toLocaleString()} / ${(q.trim() ? filtered.length : displayTotal).toLocaleString()} පේළි`
                    : `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${(q.trim() ? filtered.length : displayTotal).toLocaleString()} entries`)}
            </span>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 border ${allRows.length < filesTotal && filesTotal > 0 ? "bg-amber-400/15 border-amber-300/30 text-amber-200" : "bg-white/10 border-white/15 text-indigo-100/70"}`}>
              {allRows.length < filesTotal && filesTotal > 0
                ? `⏳ ${allRows.length.toLocaleString()} / ${filesTotal.toLocaleString()}`
                : `✓ ${displayTotal.toLocaleString()}`}
            </span>
            {file !== "all" && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 border border-emerald-300/25 text-emerald-200 px-3 py-1">
                <FileSpreadsheet size={11} /> {file}
                <button onClick={() => setFile("all")} className="hover:text-white ml-0.5"><X size={11} /></button>
              </span>
            )}
            {q.trim() && searchStats.loose > 0 && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 px-3 py-1"
                title={lang === "si"
                  ? "සිංහල අකුරු (ා ි ී ු ෙ ේ …) වෙනස්කම් නොසලකා ගැළපුණු පේළි"
                  : "Rows matched ignoring Sinhala vowel-sign differences"}
              >
                🔎 {lang === "si"
                  ? `${searchStats.loose.toLocaleString()}ක් අකුරු වෙනස්කම් නිසා එකතු විය`
                  : `${searchStats.loose.toLocaleString()} extra with spelling tolerance`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ═══════════════ table ═══════════════ */}
      <div className="card mt-5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white">
                {isMember && <th className="w-12 px-4 py-3.5 text-left text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-200">#</th>}
                <th className="px-4 py-3.5 text-left text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-200">{isMember ? t.memberPage.memberNo : t.memberPage.voterNo}</th>
                <th className="px-4 py-3.5 text-left text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-200">{t.memberPage.fullName}</th>
                <th className="px-4 py-3.5 text-left text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-200">{t.memberPage.nic}</th>
                <th className="px-4 py-3.5 text-left text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-200">{t.memberPage.address}</th>
                <th className="px-4 py-3.5 text-left text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-200">{lang === "si" ? "තැපැල් ලිපිනය" : "Postal Address"}</th>
                <th className="px-4 py-3.5 text-left text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-200">{t.memberPage.gender}</th>
              </tr>
            </thead>
            <tbody>
              {view.length === 0 ? (
                <tr>
                  <td colSpan={isMember ? 7 : 7} className="text-center py-14">
                    {loading ? (
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-10 h-10 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin" />
                        <span className="text-slate-400 text-[13px] font-medium">{lang === "si" ? "දත්ත ලැබෙමින්…" : "Loading data…"}</span>
                      </div>
                    ) : allRows.length === 0 ? (
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center">
                          <FileSpreadsheet size={28} className="text-slate-300" />
                        </div>
                        <div className="text-slate-500 font-semibold text-[13.5px]">
                          {lang === "si" ? "තවම Excel දත්ත උඩුගත කර නොමැත" : "No uploaded data yet"}
                        </div>
                        <div className="text-slate-400 text-[12px]">
                          {lang === "si" ? "දත්ත උඩුගත කිරීම සඳහා පරිපාලකයා අමතන්න." : "Upload Excel files from /admin/data"}
                        </div>
                      </div>
                    ) : (
                      <div className="text-slate-400 text-[13px]">{lang === "si" ? "දත්ත හමු නොවීය" : "No records found"}</div>
                    )}
                  </td>
                </tr>
              ) : (
                view.map((r, i) => {
                  const tone = genderTone(r.gender);
                  return (
                    <tr
                      key={`${r.member_no ?? r.voter_no}-${i}`}
                      onClick={() => setDetail(r)}
                      className="group cursor-pointer border-b border-slate-100/90 even:bg-slate-50/50 hover:bg-indigo-50/70 transition-colors"
                      title={lang === "si" ? "සම්පූර්ණ විස්තර බලන්න" : "View full details"}
                    >
                      {isMember && (
                        <td className="px-4 py-3 text-[12px] font-bold tabular-nums text-slate-400 group-hover:text-indigo-500">
                          {(page - 1) * perPage + i + 1}
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-lg bg-indigo-50 group-hover:bg-indigo-100 text-indigo-700 px-2.5 py-1 text-[12.5px] font-extrabold tabular-nums transition-colors">
                          {r.member_no ?? r.voter_no}
                        </span>
                      </td>
                      <td className="font-book px-4 py-3 text-[13.5px] font-semibold text-slate-800">
                        <span className="inline-flex items-center gap-2">
                          {r.full_name}
                          <Eye size={13} className="text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </span>
                      </td>
                      <td className="font-book px-4 py-3 text-[13px] tabular-nums text-slate-600">{r.nic || "—"}</td>
                      <td className="font-book px-4 py-3 text-[13px] text-slate-600">{r.address || "—"}</td>
                      <td className="font-book px-4 py-3 text-[13px] text-slate-600">{r.postal_address || "—"}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-book inline-flex items-center rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-600`}
                        >
                          {genderLabel(r.gender) || "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ═══════════════ pagination ═══════════════ */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-slate-50/70 border-t border-slate-100">
          <div className="text-[12px] text-slate-500 font-medium">
            {lang === "si"
              ? `පිටුව ${page.toLocaleString()} / ${totalPages.toLocaleString()} · පෙන්වන්නේ ${from.toLocaleString()}–${to.toLocaleString()} / ${(q.trim() ? filtered.length : displayTotal).toLocaleString()}`
              : `Page ${page.toLocaleString()} / ${totalPages.toLocaleString()} · Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${(q.trim() ? filtered.length : displayTotal).toLocaleString()}`}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[12px] font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600 transition-colors"
              disabled={page <= 1}
              onClick={() => setPage(1)}
              title="First"
            >
              <ChevronsLeft size={14} />
            </button>
            <button
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[12px] font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600 transition-colors"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={14} /> {t.memberPage.prev}
            </button>
            <span className="inline-flex items-center rounded-xl bg-indigo-600 text-white px-4 py-2 text-[12px] font-extrabold tabular-nums shadow-md shadow-indigo-500/25">
              {page.toLocaleString()}
            </span>
            <button
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[12px] font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600 transition-colors"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              {t.memberPage.next} <ChevronRight size={14} />
            </button>
            <button
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[12px] font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600 transition-colors"
              disabled={page >= totalPages}
              onClick={() => setPage(totalPages)}
              title="Last"
            >
              <ChevronsRight size={14} />
            </button>
          </div>
        </div>
      </div>


      {/* ═══════════════ PDF progress overlay (ETA + animation) ═══════════════ */}
      {pdfAnim && <PdfProgressOverlay state={pdfAnim} kind={kind} lang={lang === "si" ? "si" : "en"} />}

      {/* ═══════════════ full details popup ═══════════════ */}
      {detail && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetail(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-indigo-800 to-indigo-600 px-6 py-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center">
                  <Users size={22} className="text-white" />
                </div>
                <div>
                  <div className="text-white font-extrabold text-[15px] leading-tight">{detail.full_name || "—"}</div>
                  <div className="text-indigo-100 text-[11.5px] font-semibold tabular-nums">
                    {lang === "si" ? (isMember ? "සාමාජික අංකය" : "ඡන්ද අංකය") : noLabel}: {detail.member_no ?? detail.voter_no ?? "—"}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setDetail(null)}
                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 text-white text-lg leading-none flex items-center justify-center"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-3.5">
              {[
                { label: lang === "si" ? "සම්පූර්ණ නම" : "Full Name", value: detail.full_name, book: true },
                { label: "NIC", value: detail.nic },
                { label: lang === "si" ? "ලිපිනය" : "Address", value: detail.address },
                { label: lang === "si" ? "තැපැල් ලිපිනය" : "Postal Address", value: detail.postal_address },
                { label: lang === "si" ? "ස්ත්‍රී පුරුෂ භාවය" : "Gender", value: genderLabel(detail.gender) },
                { label: lang === "si" ? "ගොනුව" : "File", value: detail.file_name },
              ].map((f) => (
                <div key={f.label} className="flex items-start justify-between gap-4 border-b border-slate-100 pb-2.5">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide shrink-0">{f.label}</span>
                  <span className={`font-book text-[13px] font-semibold text-slate-800 text-right`}>{f.value || "—"}</span>
                </div>
              ))}
            </div>
            <div className="px-6 pb-6">
              <button onClick={() => setDetail(null)} className="btn btn-primary w-full">
                {lang === "si" ? "වසන්න" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
