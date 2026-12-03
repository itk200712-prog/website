// ============================================================================
// Admin Activities — safe workflow logger + txt export
// ============================================================================

import {safeActivity,type ActivityMeta} from "@/lib/activity-safe";
import { authedClient } from "@/lib/supabase/client";

export type ActivityLog = {
  id: string;
  actor: string;
  actor_role: string;
  action: string;
  detail: string;
  created_at: string;
};

/** Legacy details are intentionally not sent: they can contain passwords/private values.
 * Table writes have transactional database audit coverage; this RPC records workflow events.
 * Returns false on failure so important operations can show an explicit audit warning.
 */
export async function logActivity(action:string,_legacyDetail="",meta:ActivityMeta={}):Promise<boolean>{
 try{
  const sb=await authedClient();const event=safeActivity(action,meta);
  const {error,data}=await sb.rpc('record_admin_activity',{p_action:event.action,p_metadata:event.metadata});
  if(error||data!==true){if(typeof window!=="undefined")window.dispatchEvent(new Event('admin-audit-unavailable'));return false;}
  if(typeof window!=="undefined")window.dispatchEvent(new Event('admin-activity-changed'));return true;
 }catch{if(typeof window!=="undefined")window.dispatchEvent(new Event('admin-audit-unavailable'));return false;}
}

/** log එක txt file එකක් විදියට download කරයි */
export function downloadLogsTxt(logs: ActivityLog[]) {
  const lines = [
    "Panduwasnuwara New MPCS — Admin Activity Log",
    `Generated: ${new Date().toLocaleString()}`,
    `Total entries: ${logs.length}`,
    "=".repeat(72),
    ...logs.map((l) => {
      const when = new Date(l.created_at).toLocaleString();
      return `[${when}] ${(l.actor || "unknown").toUpperCase()} (${l.actor_role || "-"}) — ${l.action} — ${l.detail || ""}`;
    }),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `activity-log-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  URL.revokeObjectURL(a.href);
}
