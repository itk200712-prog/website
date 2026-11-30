"use client";
import { AdminText, useAdminLocale } from "@/lib/admin-locale";


// ============================================================================
// Admin Dashboard — core metrics + latest applications + latest messages
// ============================================================================

import Link from "next/link";
import { useOnlineCounts } from "@/components/online-presence";
import { useEffect, useState } from "react";
import {
  Activity, Clock3, Database, FileText, Fuel, Mail, RefreshCw, UsersRound, Vote, Wifi,
} from "lucide-react";
import { AdminStatCard, AdminTopbar } from "@/components/admin";
import { authedClient } from "@/lib/supabase/client";
import { NEWS, SETTINGS } from "@/lib/seed";

type Row = Record<string, unknown>;

export default function AdminDashboard() {
  const { text: adminText } = useAdminLocale();
  // ✅ Live guests — Supabase Realtime presence (sign in නොවී site එකේ ඉන්න අය)
  const online = useOnlineCounts();
  const [updated, setUpdated] = useState(new Date().toLocaleTimeString("en-US", { hour12: true }));
  const [stats, setStats] = useState({
    users: 0,
    members: SETTINGS.members_total,
    voters: SETTINGS.voters_total,
    pending: 0,
    totalApps: 0,
    unread: 0,
  });
  const [apps, setApps] = useState<Row[]>([]);
  const [msgs, setMsgs] = useState<Row[]>([]);

  async function load() {
    const sb = await authedClient();
    const [profiles, applications, messages, settings, files] = await Promise.all([
      sb.from("profiles").select("id", { count: "exact", head: true }),
      sb.from("membership_applications").select("*").order("created_at", { ascending: false }),
      sb.from("messages").select("*").order("created_at", { ascending: false }),
      sb.from("system_settings").select("*"),
      sb.from("data_files").select("kind, rows"),
    ]);
    const appRows = (applications.data as Row[]) ?? [];
    const msgRows = (messages.data as Row[]) ?? [];
    const map = new Map(((settings.data as Row[]) ?? []).map((r) => [String(r.key), String(r.value)]));
    const fileRows = (files.data as Row[]) ?? [];
    const memberFileSum = fileRows.filter((f) => f.kind === "member").reduce((a, b) => a + Number(b.rows ?? 0), 0);
    const voterFileSum = fileRows.filter((f) => f.kind === "voter").reduce((a, b) => a + Number(b.rows ?? 0), 0);
    setStats({
      users: profiles.count ?? 0,
      members: memberFileSum || Number(map.get("members_total") ?? SETTINGS.members_total),
      voters: voterFileSum || Number(map.get("voters_total") ?? SETTINGS.voters_total),
      pending: appRows.filter((a) => a.status === "pending").length,
      totalApps: appRows.length,
      unread: msgRows.filter((m) => m.status === "unread").length,
    });
    setApps(appRows.slice(0, 5));
    setMsgs(msgRows.slice(0, 3));
    setUpdated(new Date().toLocaleTimeString("en-US", { hour12: true }));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <AdminTopbar title={adminText("Dashboard Overview")} sub={adminText("Real-time monitoring of website activity, members, applications, and customer inquiries")} />

      {/* status bar */}
      <div className="card p-5 mb-6 border-l-4 border-emerald-500">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-700 text-[12px] font-bold">
              <Wifi size={15} /> <AdminText source={"Live Dashboard"} /><span className="text-slate-400 font-normal"><AdminText source={"Updated:"} />{updated}</span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 mt-1.5"><AdminText source={"Panduwasnuwara MPCS Executive Overview"} /></h2>
            <p className="text-slate-500 text-[12.5px] mt-0.5">
              <AdminText source={"Real-time overview of active visitors, member registry, submitted applications, and customer inquiries."} /></p>
          </div>
          <button className="btn btn-outline" onClick={load}>
            <RefreshCw size={15} /> <AdminText source={"Refresh"} /></button>
        </div>
      </div>

      {/* metrics */}
      <div className="flex items-center justify-between mb-4">
        <div className="section-badge"><AdminText source={"Core Metrics & Live Counts"} /></div>
        <div className="text-[11px] text-slate-400 font-semibold"><AdminText source={"7 Metrics Active"} /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatCard
          tag={adminText("Live Activity")}
          value={String(online.guests)}
          label={adminText("Users Online Now (Guests)")}
          sub={online.ready ? adminText(`${adminText("Real-time visitors")} · ${online.total} ${adminText("online total")}`) : adminText("Connecting…")}
          icon={<Activity size={18} />}
          tone="green"
        />
        <AdminStatCard tag={adminText("Accounts")} value={String(stats.users)} label={adminText("Registered Website Users")} sub={adminText("Total registered accounts on website")} icon={<UsersRound size={18} />} />
        <AdminStatCard tag={adminText("CSV / Excel")} value={stats.members.toLocaleString()} label={adminText("Members (Excel / CSV)")} sub={adminText("Total cooperative members loaded from dataset")} icon={<Database size={18} />} />
        <AdminStatCard tag={adminText("Electoral")} value={stats.voters.toLocaleString()} label={adminText("Eligible Voters")} sub={adminText("Members with verified voting eligibility")} icon={<Vote size={18} />} />
        <AdminStatCard tag={adminText("Pending")} value={String(stats.pending)} label={adminText("Pending Applications")} sub={adminText("Applications not yet approved or declined")} icon={<Clock3 size={18} />} tone="amber" />
        <AdminStatCard tag={adminText("Registry")} value={String(stats.totalApps)} label={adminText("Total Applications")} sub={adminText("Overall count of all submitted applications")} icon={<FileText size={18} />} tone="slate" />
        <AdminStatCard tag={adminText("New Inquiries")} value={String(stats.unread)} label={adminText("Unread Messages")} sub={adminText("Inquiries received via business contact forms")} icon={<Mail size={18} />} tone="red" />
        <AdminStatCard tag={adminText("Future Integration")} value="—" label={adminText("Live Chat Threads")} sub={adminText("Customer live assistance channel — will be configured upon request")} icon={<Wifi size={18} />} tone="slate" />
      </div>

      {/* bottom widgets */}
      <div className="grid gap-5 lg:grid-cols-2 mt-7">
        <div className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2 font-extrabold text-slate-900">
                <FileText size={18} className="text-indigo-700" /> <AdminText source={"Latest Applications"} /></div>
              <div className="text-slate-400 text-[11.5px] mt-0.5"><AdminText source={"Most recently submitted or updated application records"} /></div>
            </div>
            <Link href="/admin/applications" className="btn btn-outline !py-1.5 !px-3.5 !text-[11.5px]"><AdminText source={"View All →"} /></Link>
          </div>
          {apps.length === 0 ? (
            <div className="mt-8 mb-4 text-center">
              <FileText size={34} className="mx-auto text-slate-300" />
              <div className="text-slate-500 font-semibold text-[13px] mt-2"><AdminText source={"No applications submitted yet"} /></div>
              <div className="text-slate-400 text-[11.5px]"><AdminText source={"New membership applications will show up here"} /></div>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {apps.map((a) => (
                <div key={String(a.id)} className="rounded-2xl border border-slate-100 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-slate-900 text-[13px]">{String(a.name_en || a.name_si || "—")}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${a.status === "approved" ? "badge-green" : a.status === "rejected" ? "badge-red" : "badge-amber"}`}>
                        {adminText(String(a.status))}
                      </span>
                    </div>
                    <div className="text-slate-500 text-[11.5px]">{String(a.app_no)} · {String(a.nic || "—")}</div>
                  </div>
                  <Link href="/admin/applications" className="text-indigo-700 text-[11.5px] font-bold"><AdminText source={"Review →"} /></Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2 font-extrabold text-slate-900">
                <Mail size={18} className="text-rose-600" /> <AdminText source={"Latest Messages"} /></div>
              <div className="text-slate-400 text-[11.5px] mt-0.5"><AdminText source={"Most recently submitted inquiries across all business divisions"} /></div>
            </div>
            <Link href="/admin/messages" className="btn btn-outline !py-1.5 !px-3.5 !text-[11.5px]"><AdminText source={"View All →"} /></Link>
          </div>
          {msgs.length === 0 ? (
            <div className="mt-8 mb-4 text-center">
              <Mail size={34} className="mx-auto text-slate-300" />
              <div className="text-slate-500 font-semibold text-[13px] mt-2"><AdminText source={"No messages yet"} /></div>
              <div className="text-slate-400 text-[11.5px]"><AdminText source={"Contact form inquiries will show up here"} /></div>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {msgs.map((m) => (
                <div key={String(m.id)} className="rounded-2xl border border-slate-100 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900 text-[13.5px]">{String(m.name || "—")}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${m.status === "unread" ? "badge-red" : m.status === "replied" ? "badge-green" : "badge-amber"}`}>
                          {adminText(String(m.status))}
                        </span>
                      </div>
                      <div className="text-slate-600 text-[12.5px] mt-1">{String(m.subject || m.message || "").slice(0, 80)}</div>
                      <div className="text-slate-400 text-[11.5px]">{String(m.department || "")}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-slate-400 text-[10.5px]">{new Date(String(m.created_at ?? Date.now())).toLocaleDateString()}</div>
                      <Link href="/admin/messages" className="text-indigo-700 text-[11.5px] font-bold"><AdminText source={"Reply →"} /></Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 text-[11px] text-slate-400 flex items-center gap-1.5">
            <Fuel size={12} /> <AdminText source={"Fuel prices & site settings live under Businesses / System Settings"} /></div>
        </div>
      </div>

      <div className="mt-6 text-[11px] text-slate-400">
        <AdminText source={"News published:"} />{NEWS.filter((n) => n.published).length} <AdminText source={"· Last news date:"} />{NEWS[0]?.date}
      </div>
    </div>
  );
}
