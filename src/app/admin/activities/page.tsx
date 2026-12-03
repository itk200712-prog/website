"use client";
import { AdminText, useAdminLocale } from "@/lib/admin-locale";


// ============================================================================
// Activities — See Log: සියලුම admin ක්‍රියා සටහන් (all admins can view;
// txt download + log delete = superadmin only — original/newly-added දෙගොල්ලම)
// ============================================================================

import { useCallback,useEffect, useMemo, useState } from "react";
import {useLang} from "@/lib/i18n";
import { Download, ListOrdered, RefreshCw, Search, ShieldCheck, Trash2 } from "lucide-react";
import { AdminTopbar, useNotice } from "@/components/admin";
import { authedClient } from "@/lib/supabase/client";
import { downloadLogsTxt, logActivity, type ActivityLog } from "@/lib/activity";

const ACTION_COLORS: Record<string, string> = {
  INSERT: "bg-emerald-100 text-emerald-700",
  UPDATE: "bg-amber-100 text-amber-700",
  UPSERT: "bg-indigo-100 text-indigo-700",
  DELETE: "bg-rose-100 text-rose-700",
  LOG_DELETE: "bg-rose-100 text-rose-700",
  LOGIN: "bg-sky-100 text-sky-700",
  BACKUP_DOWNLOAD: "bg-purple-100 text-purple-700",
  BACKUP_IMPORT: "bg-purple-100 text-purple-700",
  BACKUP_IMPORT_STARTED:"bg-sky-100 text-sky-700",
  BACKUP_IMPORT_FAILED:"bg-rose-100 text-rose-700",
  BACKUP_DOWNLOAD_FAILED:"bg-rose-100 text-rose-700",
  DB_INSERT:"bg-emerald-100 text-emerald-700",
  DB_UPDATE:"bg-amber-100 text-amber-700",
  DB_DELETE:"bg-rose-100 text-rose-700",
  PASSWORD_CHANGE: "bg-orange-100 text-orange-700",
  DATA_IMPORT: "bg-teal-100 text-teal-700",
};

export default function AdminActivitiesPage() {
  const { text: adminText } = useAdminLocale();
  const {lang}=useLang();
  const [loadError,setLoadError]=useState(false);
  const [auditReady,setAuditReady]=useState(false);
  const { show, node } = useNotice();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [q, setQ] = useState("");
  const [role, setRole] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState("");
  const [clearing, setClearing] = useState(false);
  // Log මකන්න පුළුවන් superadmin ලාට විතරයි (original + අලුතින් එකතු වූ) — සාමාන්‍ය admin ලාට බෑ
  const canDeleteLogs = role === "superadmin";

  const load=useCallback(async()=>{
   try{
    const sb = await authedClient();
    const { data: u } = await sb.auth.getUser();
    if (u?.user) {
      const { data: prof } = await sb.from("profiles").select("role").eq("id", u.user.id).maybeSingle();
      setRole(prof?.role ?? "member");
    }
    const { data,error } = await sb
      .from("admin_activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if(error)throw Error('load');
    setLogs((data as ActivityLog[]) ?? []);setLoadError(false);
    const {data:status,error:statusError}=await sb.rpc('admin_activity_audit_status');setAuditReady(!statusError&&status?.version===1&&status.statementTriggers>0);
   }catch{setLoadError(true);}
  },[]);

  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==='visible')void load();};refresh();const timer=setInterval(refresh,10000);
    window.addEventListener('admin-activity-changed',refresh);document.addEventListener('visibilitychange',refresh);
    return()=>{clearInterval(timer);window.removeEventListener('admin-activity-changed',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[load]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(s) ||
        l.actor.toLowerCase().includes(s) ||
        (l.detail ?? "").toLowerCase().includes(s)
    );
  }, [q, logs]);

  async function deleteLog(l: ActivityLog) {
    if (!canDeleteLogs) {
      show("⚠ Log මකන්න පුළුවන් superadmin ලාට විතරයි");
      return;
    }
    if (!confirm(adminText(`මේ log entry එක (${l.action} — ${l.actor || "—"}) මකන්නද?`))) return;
    setDeletingId(l.id);
    try {
      const sb = await authedClient();
      const { data, error } = await sb.from("admin_activity_logs").delete().eq("id", l.id).select("id");
      if (error || !data?.length) {
        show(error ? `⚠ ${error.message}` : "⚠ මකන්න බැරි වුණා — අවසර නැති වෙන්න පුළුවන් (schema.sql එක අලුත්ද බලන්න)");
        return;
      }
      setLogs((xs) => xs.filter((x) => x.id !== l.id));
      void logActivity("LOG_DELETE", "1 activity log entry deleted");
      show("✅ Log entry එක මැකුණා");
    } catch {
      show("⚠ මකන්න බැරි වුණා — network එක බලලා ආයෙත් උත්සාහ කරන්න");
    } finally {
      setDeletingId("");
    }
  }

  async function deleteShown() {
    if (!canDeleteLogs || filtered.length === 0) return;
    if (!confirm(adminText(`දැනට පෙන්වමින් තියෙන log entries ${filtered.length}ම මකන්නද? මේක ආපසු ගන්න බෑ.`))) return;
    setClearing(true);
    try {
      const sb = await authedClient();
      const ids = filtered.map((l) => l.id);
      const gone = new Set<string>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await sb
          .from("admin_activity_logs")
          .delete()
          .in("id", ids.slice(i, i + 100))
          .select("id");
        if (error) {
          show(`⚠ ${error.message}`);
          break;
        }
        for (const r of (data ?? []) as { id: string }[]) gone.add(String(r.id));
      }
      if (gone.size > 0) {
        setLogs((xs) => xs.filter((x) => !gone.has(x.id)));
        void logActivity("LOG_DELETE", `${gone.size} activity log entries deleted`);
        show(`✅ Log entries ${gone.size}ක් මැකුණා`);
      } else {
        show("⚠ මකන්න බැරි වුණා — අවසර නැති වෙන්න පුළුවන් (schema.sql එක අලුත්ද බලන්න)");
      }
    } catch {
      show("⚠ මකන්න බැරි වුණා — network එක බලලා ආයෙත් උත්සාහ කරන්න");
    } finally {
      setClearing(false);
    }
  }

  return (
    <div>
      <AdminTopbar title={adminText("Activities")} sub={adminText("See Log — every action performed by site administrators, with date & time")} />
      {node}
      <div role="status" className={`mb-4 rounded-xl border p-3 text-xs ${loadError||!auditReady?'border-amber-200 bg-amber-50 text-amber-900':'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
        {loadError?(lang==='si'?'Activities පූරණය කළ නොහැක. අවසර සහ connection පරීක්ෂා කරන්න.':'Activities could not load. Check access and connection.'):!auditReady?(lang==='si'?'සම්පූර්ණ database audit setup එක තහවුරු වී නැහැ. Canonical ADMIN CHANGE AUDIT SQL යොදන්න.':'Database audit coverage is not confirmed. Install canonical ADMIN CHANGE AUDIT SQL.'):(lang==='si'?'Database audit සක්‍රීයයි. අලුත්ම records 500 පෙන්වයි; තත්පර 10කට වරක් refresh වේ.':'Database audit active. Showing latest 500 records; refreshes every 10 seconds.')}
      </div>

      <div className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
            <ListOrdered size={19} className="text-indigo-700" /> <AdminText source={"See Log"} /><span className="badge-blue rounded-full px-2.5 py-0.5 text-[10.5px] font-bold">{logs.length} <AdminText source={"entries"} /></span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className="field !pl-9 !w-auto min-w-[220px]" placeholder={adminText("Search actions / admins…")} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button className="btn btn-outline !py-2 !px-3.5 !text-[12px]" onClick={load}>
              <RefreshCw size={13} /> <AdminText source={"Refresh"} /></button>
            {canDeleteLogs ? (
              <>
                <button className="btn btn-primary !py-2 !px-3.5 !text-[12px]" onClick={() => downloadLogsTxt(filtered)}>
                  <Download size={13} /> <AdminText source={"Download Log (.txt)"} /></button>
                <button
                  className="btn !py-2 !px-3.5 !text-[12px] !bg-rose-600 !text-white hover:!bg-rose-700 disabled:opacity-50"
                  onClick={deleteShown}
                  disabled={clearing || filtered.length === 0}
                  title={adminText("දැනට පෙන්වන entries මකනවා")}
                >
                  <Trash2 size={13} /> {clearing ? adminText("Deleting…") : adminText(`Delete shown (${filtered.length})`)}
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 font-semibold">
                <ShieldCheck size={13} /> <AdminText source={".txt download + log delete — superadmin පමණි"} /></span>
            )}
          </div>
        </div>

        <div className="mt-5 space-y-2 max-h-[640px] overflow-y-auto pr-1">
          {filtered.length === 0 && (
            <div className="text-center py-10">
              <ListOrdered size={34} className="mx-auto text-slate-300" />
              <div className="text-slate-500 font-semibold text-[13px] mt-2"><AdminText source={"Log entries නෑ"} /></div>
              <div className="text-slate-400 text-[11.5px]"><AdminText source={"admins ලා දේවල් කරන විට මෙතන සටහන් වේ"} /></div>
            </div>
          )}
          {filtered.map((l) => (
            <div key={l.id} className="flex flex-wrap items-start gap-3 rounded-2xl border border-slate-100 px-4 py-3 hover:bg-slate-50/60 transition">
              <div className="text-[11px] text-slate-400 tabular-nums w-[135px] shrink-0 pt-0.5">
                {new Date(l.created_at).toLocaleString()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold ${ACTION_COLORS[l.action] ?? "bg-slate-100 text-slate-600"}`}>
                    {l.action}
                  </span>
                  <span className="font-extrabold text-slate-900 text-[12.5px]">{l.actor || "—"}</span>
                  {l.actor_role && (
                    <span className="rounded-full bg-slate-900 text-white px-2 py-0.5 text-[8.5px] font-bold uppercase">
                      {adminText(l.actor_role)}
                    </span>
                  )}
                </div>
                {l.detail && <div className="text-slate-600 text-[12px] mt-1 break-words">{l.detail}</div>}
              </div>
              {canDeleteLogs && (
                <button
                  type="button"
                  onClick={() => deleteLog(l)}
                  disabled={deletingId === l.id || clearing}
                  title={adminText("මේ entry එක මකන්න (superadmin only)")}
                  className="w-8 h-8 shrink-0 rounded-lg border border-slate-200 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:border-rose-200 disabled:opacity-50"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
