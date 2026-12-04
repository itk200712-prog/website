"use client";
import { AdminText, useAdminLocale } from "@/lib/admin-locale";


// Admin shell — sidebar + content
// ✅ Role guard: admin / superadmin නොවන අයට /admin pages වැරදීමවත් ලැබෙන්නේ නෑ
//    (මේක නිසා "new row violates row-level security policy" වගේ දෝෂ නැති වේ)

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import {useLang} from "@/lib/i18n";
import { Menu, X } from "lucide-react";
import { AdminSidebar } from "@/components/admin";
import {BackupStatusSession} from "@/components/backup-status-session";
import { AdminChatFab } from "@/components/admin-chat-fab";
import { authedClient } from "@/lib/supabase/client";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { text: adminText } = useAdminLocale();
  const {lang}=useLang();
  const [auditWarning,setAuditWarning]=useState(false);
  useEffect(()=>{const warn=()=>setAuditWarning(true);window.addEventListener("admin-audit-unavailable",warn);return()=>window.removeEventListener("admin-audit-unavailable",warn);},[]);
  const r = useRouter();
  const path = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [path]);
  const [state, setState] = useState<"checking" | "ok" | "denied">("checking");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = await authedClient();
        const { data: u } = await sb.auth.getUser();
        if (!u?.user) {
          r.replace("/signin?next=/admin");
          return;
        }
        const { data: prof } = await sb.from("profiles").select("role").eq("id", u.user.id).maybeSingle();
        const role = (prof as { role?: string } | null)?.role;
        if (!alive) return;
        if (role === "admin" || role === "superadmin") {
          setState("ok");
        } else {
          setState("denied");
          r.replace("/dashboard");
        }
      } catch {
        if (alive) setState("denied");
      }
    })();
    return () => {
      alive = false;
    };
  }, [r]);

  if (state === "checking") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin" />
          <div className="mt-4 text-slate-500 text-[13px] font-semibold"><AdminText source={"Verifying administrator access…"} /></div>
        </div>
      </div>
    );
  }
  if (state === "denied") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6">
        <div className="card p-8 max-w-md text-center">
          <div className="text-3xl">🔒</div>
          <div className="mt-3 font-extrabold text-slate-900"><AdminText source={"Administrator access only"} /></div>
          <p className="mt-1.5 text-slate-500 text-[12.5px]"><AdminText source={"මේ පිටුව බලන්න admin / superadmin ගිණුමකින් පිවිසෙන්න."} /></p>
          <a href="/signin" className="btn btn-primary mt-5 inline-flex"><AdminText source={"Sign In"} /></a>
        </div>
      </div>
    );
  }
  return (
    <BackupStatusSession><div className="admin-workspace flex min-h-screen bg-slate-50">
      {menuOpen && <button aria-label={adminText("Close admin navigation")} className="fixed inset-0 z-[70] bg-slate-950/50 md:hidden" onClick={() => setMenuOpen(false)} />}
      <div className={menuOpen ? "fixed inset-y-0 left-0 z-[71] overflow-y-auto md:relative md:inset-auto md:z-auto md:block md:overflow-visible" : "hidden md:block"}>
        <AdminSidebar />
        {menuOpen && <button aria-label={adminText("Close menu")} onClick={() => setMenuOpen(false)} className="fixed left-[180px] top-2 z-[72] rounded-lg bg-slate-800 p-2 text-white md:hidden"><X size={16} /></button>}
      </div>
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-9 py-6"><button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="mb-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 md:hidden"><Menu size={17} /> <AdminText source={"Admin menu"} /></button>{auditWarning&&<div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{lang==='si'?'ක්‍රියාවක activity record එක තහවුරු කළ නොහැක. Activities හි audit setup සහ connection පරීක්ෂා කරන්න.':'An activity record could not be confirmed. Check audit setup and connection in Activities.'}</div>}{children}</main>
      <AdminChatFab />
    </div></BackupStatusSession>
  );
}
