"use client";
import { AdminText, useAdminLocale } from "@/lib/admin-locale";


// ============================================================================
// Businesses & Services Management
//   Tab 1: Business Divisions (cards + Edit Page & Card + Add New Business)
//   Tab 2: Division Offered Services (per business + Add Service)
//   ✅ Business card "Services (N)" click → Services tab with that business pre-selected
// ============================================================================

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, Building2, CheckCircle2, ExternalLink, Image as ImageIcon, Pencil, Plus, RefreshCw, Search, Trash2,
} from "lucide-react";
import { AdminModal, AdminTopbar, dbDelete, dbInsert, dbInsertMany, dbUpdate, dbUpsert, useNotice } from "@/components/admin";
import { LocationImageIcon, PhoneImageIcon } from "@/components/site-icons";
import { uploadSiteImage } from "@/lib/supabase/storage";
import { authedClient } from "@/lib/supabase/client";
import {
  BUSINESS_BRANCH_PHOTOS_KEY,
  RURAL_BANK_BRANCHES_KEY,
  businessBranchesToRuralBranches,
  nextBranchPhotoMap,
  parseBranchPhotos,
  parseRuralBankBranches,
  ruralBranchesToBusinessBranches,
  serializeBranchPhotos,
  serializeRuralBankBranches,
  withBranchPhotos,
} from "@/lib/branch-settings";
import { BUSINESSES, RURAL_BANK_BRANCHES } from "@/lib/seed";
import type { BusinessBranch, BusinessUnit, BusinessService } from "@/lib/types";

const DEFAULT_FEATURES = "Trusted quality, Member privileges, Certified standard";
const COOP_CITY_BRANCH_LIMIT = 5;
const emptyBranch = (): BusinessBranch => ({ name: "", name_si: "", manager: "", location: "", phone: "", photo: "" });

export default function AdminBusinessesPage() {
  const { text: adminText } = useAdminLocale();
  const { show, node } = useNotice();
  const [tab, setTab] = useState<"divisions" | "services">("divisions");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState("rural-bank");
  const [editFor, setEditFor] = useState<BusinessUnit | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [svcOpen, setSvcOpen] = useState(false);
  const [editingService, setEditingService] = useState<{ slug: string; service: BusinessService } | null>(null);
  const [serviceSaving, setServiceSaving] = useState(false);
  const [serviceDeleting, setServiceDeleting] = useState("");
  const [units, setUnits] = useState<BusinessUnit[]>([...BUSINESSES]);
  const [mgrRows, setMgrRows] = useState<Array<{ role_en: string; role_si: string; name: string; location: string; phone: string }>>([]);
  const [branchRows, setBranchRows] = useState<BusinessBranch[]>([]);
  const [branchPhotos, setBranchPhotos] = useState<Record<string, string>>({});
  const [ruralSettingsLoaded, setRuralSettingsLoaded] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [branchUploading, setBranchUploading] = useState<number | null>(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [logoPreview, setLogoPreview] = useState("");
  const [addLogo, setAddLogo] = useState("");
  const logoRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);

  //✅ DB එකෙන් load — add/edit/delete refresh වලදී නැති වෙන්නෑ
  useEffect(() => {
    (async () => {
      try {
        const sb = await authedClient();
        const { data } = await sb.from("business_units").select("*").order("order");
        if (data && data.length) {
          const [svcs, contacts, branches, branchSettings] = await Promise.all([
            sb.from("business_services").select("*").order("order"),
            sb.from("business_contacts").select("*"),
            sb.from("business_branches").select("*"),
            sb.from("system_settings").select("key,value").in("key", [BUSINESS_BRANCH_PHOTOS_KEY, RURAL_BANK_BRANCHES_KEY]),
          ]);
          const settingsMap = new Map(
            ((branchSettings.data ?? []) as { key: string; value: string }[]).map((r) => [r.key, r.value])
          );
          const photos = parseBranchPhotos(settingsMap.get(BUSINESS_BRANCH_PHOTOS_KEY));
          const hasRuralSettings = settingsMap.has(RURAL_BANK_BRANCHES_KEY);
          setBranchPhotos(photos);
          setRuralSettingsLoaded(hasRuralSettings);
          const ruralRows = hasRuralSettings
            ? parseRuralBankBranches(settingsMap.get(RURAL_BANK_BRANCHES_KEY), RURAL_BANK_BRANCHES)
            : RURAL_BANK_BRANCHES;

          setUnits(data.map((b: Record<string, unknown>) => {
            const slug = (b as { slug: string }).slug;
            const dbBranches = ((branches.data ?? []) as (BusinessBranch & { business_slug: string })[])
              .filter((x) => x.business_slug === slug)
              .map(({ business_slug: _slug, ...br }) => ({ name_si: "", photo: "", ...br } as BusinessBranch));
            return {
              ...(b as unknown as BusinessUnit),
              services: (svcs.data ?? []).filter((x: { business_slug: string }) => x.business_slug === slug),
              contacts: (contacts.data ?? []).filter((x: { business_slug: string }) => x.business_slug === slug),
              branches:
                slug === "rural-bank"
                  ? hasRuralSettings || dbBranches.length === 0
                    ? ruralBranchesToBusinessBranches(ruralRows)
                    : withBranchPhotos(dbBranches, slug, photos)
                  : withBranchPhotos(dbBranches, slug, photos),
            };
          }) as BusinessUnit[]);
        }
      } catch { /* seed fallback */ }
    })();
  }, []);

  const openEdit = (b: BusinessUnit) => {
    setEditFor(b);
    setMgrRows(b.contacts.map((c) => ({ role_en: c.role_en, role_si: c.role_si, name: c.name, location: c.location, phone: c.phone })));
    let nextBranches: BusinessBranch[] = b.branches.map((br) => ({ name_si: "", photo: "", ...br }));
    // Rural Bank එකේ දැනට site එකේ පේන ශාඛා 22ම Admin එකෙන් edit/delete කරන්න පුළුවන් වෙන්න
    // settings එකක් තවම නැත්නම් seed ලැයිස්තුවෙන් editor එක පුරවයි.
    if (b.slug === "rural-bank" && nextBranches.length === 0 && !ruralSettingsLoaded) {
      nextBranches = ruralBranchesToBusinessBranches(RURAL_BANK_BRANCHES);
    }
    // Coop City එකට ශාඛා 5ක් එකතු කිරීමට ලේසි වෙන්න හිස් slot 5ක් මුලින්ම දෙයි.
    // හිස් rows Save කිරීමේදී ඉවත් වන නිසා වැරදි හිස් ශාඛා site එකේ පෙන්වන්නේ නෑ.
    if (b.slug === "coop-city") {
      while (nextBranches.length < COOP_CITY_BRANCH_LIMIT) nextBranches.push(emptyBranch());
    }
    setBranchRows(nextBranches);
    setCoverPreview(b.cover ?? "");
    setLogoPreview(b.logo ?? "");
  };

  const PRESETS: Record<string, string> = {
    "Rural Bank": "/images/businesses/rural-bank.jpg",
    "Consumer Section": "/images/businesses/consumer.jpg",
    "Maliban Biscuits": "/images/businesses/maliban-biscuits.jpg",
    "Maliban Milk": "/images/businesses/maliban-kiri.jpg",
    "Nature's Secrets": "/images/businesses/natures-secrets.jpg",
    "Hemas Agency": "/images/businesses/hemas.jpg",
    "Ristbury Tiara": "/images/businesses/ristbury-tiara.jpg",
    "Fuel Station": "/images/businesses/fuel-station.jpg",
    "Funeral Services": "/images/businesses/funeral.jpg",
    "Main Logo": "/images/sections/gold-loan.png",
  };

  // ✅ board එකේ වගේම proven pattern — button එකේම file input එක (hidden ref නෑ)
  const doUpload = async (target: "logo" | "cover", f: File) => {
    show("⏳ Image එක upload වෙමින්...");
    const res = await uploadSiteImage(f, target === "logo" ? "businesses" : "covers");
    if (res && res.url) {
      if (target === "logo") {
        if (logoRef.current) logoRef.current.value = res.url;
        setLogoPreview(res.url);
      } else {
        if (coverRef.current) coverRef.current.value = res.url;
        setCoverPreview(res.url);
      }
      show("✅ Image එක upload වුණා — Save කරන්න");
    } else {
      show(`⚠ ${res && res.error ? res.error : "Upload failed — path එකක් අතින් දාන්න"}`);
    }
  };

  const uploadBranchPhoto = async (index: number, f: File) => {
    setBranchUploading(index);
    show("⏳ Branch photo එක upload වෙමින්...");
    const res = await uploadSiteImage(f, "branches", { maxSize: 900, quality: 0.88 });
    setBranchUploading(null);
    if (res?.url) {
      setBranchRows((rs) => rs.map((r, j) => (j === index ? { ...r, photo: res.url } : r)));
      show("✅ Branch photo එක upload වුණා — Save Changes කරන්න");
    } else {
      show(`⚠ ${res?.error ?? "Branch photo upload failed"}`);
    }
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return units.filter((b) => !s || b.name_en.toLowerCase().includes(s) || b.name_si.includes(q.trim()) || b.slug.includes(s));
  }, [q, units]);

  const current = units.find((b) => b.slug === selected) ?? units[0];

  // ✅ Service edit/delete: DB row එක id එකෙන්ම අඳුරගනී.
  // (කලින් delete එක `order` එකෙන් ගියත් PostgREST වල `order` කියන්නේ sort
  //  parameter එකක් නිසා request එක fail වෙලා refresh කළාම ආයෙම ආවා.)
  const serviceKey = (s: BusinessService, i = 0) => s.id ?? `${current?.slug ?? ""}-${s.title_en}-${s.order}-${i}`;
  const serviceMatch = (slug: string, s: BusinessService): Record<string, unknown> =>
    s.id ? { id: s.id } : { business_slug: slug, title_en: s.title_en, title_si: s.title_si };
  const sameService = (a: BusinessService, b: BusinessService) =>
    a.id && b.id ? a.id === b.id : a.title_en === b.title_en && a.title_si === b.title_si && a.order === b.order;

  const openAddService = () => {
    setEditingService(null);
    setSvcOpen(true);
  };
  const openEditService = (s: BusinessService) => {
    if (!current) return;
    setEditingService({ slug: current.slug, service: s });
    setSvcOpen(true);
  };
  const deleteService = async (s: BusinessService, i: number) => {
    if (!current || serviceDeleting) return;
    const key = serviceKey(s, i);
    setServiceDeleting(key);
    const err = await dbDelete("business_services", serviceMatch(current.slug, s));
    setServiceDeleting("");
    if (err) {
      show(`⚠ Service එක delete වුණේ නෑ — ${err}`);
      return;
    }
    setUnits((xs) =>
      xs.map((b) =>
        b.slug === current.slug ? { ...b, services: b.services.filter((x) => !sameService(x, s)) } : b
      )
    );
    show("✅ Service deleted");
  };

  return (
    <div>
      <AdminTopbar title={adminText("Businesses & Services Management")} sub={adminText("Review and manage member records, moderate gallery discussions, and configure communication preferences.")} />
      {node}

      {/* header */}
      <div className="card p-6">
        <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
          <span className="badge-blue rounded-full px-2.5 py-0.5">{units.length} <AdminText source={"Divisions"} /></span>
          <span className="text-slate-400"><AdminText source={"Business Divisions & Services"} /></span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 mt-2">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900"><AdminText source={"Business Divisions Management"} /></h2>
            <p className="text-slate-500 text-[12.5px] mt-1">
              <AdminText source={"Edit, customize, or delete business division cards, logos, descriptions, managers, and offered services."} /></p>
          </div>
          <div className="flex items-center gap-2">
            <button className="w-10 h-10 rounded-xl border border-slate-200 flex items-center justify-center text-slate-500" onClick={() => show("Refreshed")}>
              <RefreshCw size={15} />
            </button>
            <button className="btn btn-primary" onClick={() => setAddOpen(true)}>
              <Plus size={16} /> <AdminText source={"Add New Business"} /></button>
          </div>
        </div>

        {/* tabs */}
        <div className="flex flex-wrap gap-2.5 mt-5">
          <button
            onClick={() => setTab("divisions")}
            className={`rounded-xl px-5 py-2.5 text-[12.5px] font-bold border inline-flex items-center gap-2 ${
              tab === "divisions" ? "bg-indigo-700 text-white border-indigo-700" : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            <Building2 size={15} /> <AdminText source={"Business Divisions (Our Businesses)"} /><span className="opacity-80">{units.length}</span>
          </button>
          <button
            onClick={() => setTab("services")}
            className={`rounded-xl px-5 py-2.5 text-[12.5px] font-bold border inline-flex items-center gap-2 ${
              tab === "services" ? "bg-indigo-700 text-white border-indigo-700" : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            <CheckCircle2 size={15} /> <AdminText source={"Division Offered Services"} /><span className="opacity-80">{units.reduce((n, b) => n + b.services.length, 0)}</span>
          </button>
        </div>

        {tab === "divisions" && (
          <div className="relative mt-5 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} className="field !pl-10" placeholder={adminText("Search business divisions...")} />
          </div>
        )}
      </div>

      {/* ============================================================ DIVISIONS */}
      {tab === "divisions" && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 mt-6">
          {filtered.map((b) => (
            <div key={b.slug} className="card p-5">
              <div className="flex items-start justify-between">
                <div className="flex gap-1.5 flex-wrap">
                  <span className="badge-blue rounded-full px-2.5 py-0.5 text-[9.5px] font-bold">{b.category_en}</span>
                  {b.is_new && <span className="badge-new"><AdminText source={"NEW"} /></span>}
                  {!b.active && <span className="badge-red rounded-full px-2.5 py-0.5 text-[9.5px] font-bold"><AdminText source={"Inactive"} /></span>}
                </div>
                <div className="text-[10px] text-slate-400 font-bold tabular-nums">
                  {String(b.order).padStart(2, "0")}
                </div>
              </div>
              <div className="flex items-start gap-3 mt-3">
                <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-black text-slate-500 shrink-0 overflow-hidden">
                  {b.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.logo} alt="" className="w-full h-full object-cover" />
                  ) : (
                    b.name_en.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-extrabold text-slate-900 text-[14.5px] leading-snug">{b.name_en}</div>
                  {b.tagline_en && <div className="text-slate-500 text-[11.5px] truncate">{b.tagline_en}</div>}
                  <div className="text-slate-400 text-[10px] mt-0.5">/{b.slug}</div>
                </div>
              </div>
              {b.desc_en && <p className="text-slate-500 text-[11.5px] leading-relaxed mt-2.5 line-clamp-2">{b.desc_en}</p>}
              {b.contacts[0] && (
                <div className="mt-3 space-y-1 text-[11.5px] text-slate-600">
                  <div className="flex items-center gap-1.5"><LocationImageIcon size={12} className="text-rose-500" /> {b.contacts[0].location}</div>
                  <div>👤 {b.contacts[0].name}</div>
                  <div className="flex items-center gap-1.5"><PhoneImageIcon size={12} className="text-indigo-600" /> {b.contacts[0].phone}</div>
                </div>
              )}
              <div className="flex items-center gap-1.5 mt-4">
                <button className="btn btn-outline !py-1.5 !px-3 !text-[11px] flex-1" onClick={() => openEdit(b)}>
                  <Pencil size={12} /> <AdminText source={"Edit Page & Card"} /></button>
                <a href={`/businesses/${b.slug}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline !py-1.5 !px-3 !text-[11px]">
                  <AdminText source={"Live Page"} /><ExternalLink size={11} />
                </a>
                <button
                  className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-400 hover:text-red-600"
                  onClick={async () => {
                    setUnits((xs) => xs.filter((x) => x.slug !== b.slug));
                    await dbDelete("business_services", { business_slug: b.slug });
                    await dbDelete("business_contacts", { business_slug: b.slug });
                    await dbDelete("business_branches", { business_slug: b.slug });
                    const err = await dbDelete("business_units", { slug: b.slug });
                    show(err ? `⚠ ${err}` : "✅ Deleted");
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              {/* ✅ requirement: Services badge → services tab with this business selected */}
              <button
                className="mt-2.5 badge-amber rounded-full px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5 hover:brightness-95"
                onClick={() => {
                  setSelected(b.slug);
                  setTab("services");
                }}
              >
                <AdminText source={"Services ("} />{b.services.length}) <ArrowRight size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ============================================================= SERVICES */}
      {tab === "services" && (
        <div className="mt-6">
          {/* business tabs (scroll) */}
          <div className="scroll-x pb-1">
            <div className="flex gap-2 min-w-max">
              {units.map((b) => (
                <button
                  key={b.slug}
                  onClick={() => setSelected(b.slug)}
                  className={`rounded-xl px-4 py-2.5 text-[11.5px] font-bold border whitespace-nowrap inline-flex items-center gap-2 ${
                    selected === b.slug ? "bg-indigo-700 text-white border-indigo-700" : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  <Building2 size={13} /> {b.name_en}
                  <span className="opacity-75">{b.services.length}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 mt-6">
            <h3 className="text-lg font-extrabold text-slate-900"><AdminText source={"Services for:"} />{current.name_en}</h3>
            <button className="btn btn-primary" onClick={openAddService}>
              <Plus size={15} /> <AdminText source={"Add Service"} /></button>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 mt-4">
            {current.services.map((s, i) => (
              <div key={serviceKey(s, i)} className="card p-5">
                <div className="flex items-start justify-between">
                  <div className="num-chip !w-9 !h-9 !text-[12px]">{String(i + 1).padStart(2, "0")}</div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold ${s.active ? "badge-green" : "badge-red"}`}>
                    {s.active ? adminText("Active") : adminText("Inactive")}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="font-extrabold text-slate-900 text-[14.5px] leading-snug">{s.title_en}</div>
                  <div className="text-slate-500 text-[11.5px]">{s.title_si}</div>
                </div>
                <p className="text-slate-500 text-[11.5px] leading-relaxed mt-2 line-clamp-2">{s.desc_en}</p>
                <ul className="mt-2.5 space-y-1">
                  {s.features_en.slice(0, 3).map((f) => (
                    <li key={f} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                      <CheckCircle2 size={12} className="text-emerald-500" /> {f}
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between mt-3.5 pt-3 border-t border-slate-100">
                  <div className="text-[10.5px] text-slate-400 font-semibold"><AdminText source={"Order:"} />{s.order}</div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      title={adminText("Edit service")}
                      aria-label={adminText(`Edit ${s.title_en}`)}
                      className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-indigo-700 hover:border-indigo-300"
                      onClick={() => openEditService(s)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title={adminText("Delete service")}
                      aria-label={adminText(`Delete ${s.title_en}`)}
                      disabled={serviceDeleting === serviceKey(s, i)}
                      className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-red-600 hover:border-red-300 disabled:opacity-50"
                      onClick={() => void deleteService(s, i)}
                    >
                      <Trash2 size={13} className={serviceDeleting === serviceKey(s, i) ? "animate-pulse" : ""} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {current.services.length === 0 && (
              <div className="card p-10 text-center text-slate-400 text-[13px] lg:col-span-3">
                <AdminText source={"මේ ඒකකය සඳහා සේවා නැත — Add Service එකෙන් එකතු කරන්න."} /></div>
            )}
          </div>
        </div>
      )}


      {/* ============================================================ MODALS */}
      {editFor && (
        <AdminModal title={adminText("Edit Business Division")} sub={adminText("Update titles, taglines, category, descriptions, and logo")} onClose={() => setEditFor(null)} wide>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (editSaving) return;
              setEditSaving(true);
              show("⏳ Saving...");
              try {
                const fd = new FormData(e.currentTarget);
                const patch = {
                  name_en: fd.get("name_en"), name_si: fd.get("name_si"),
                  category_en: fd.get("category_en"), category_si: fd.get("category_si"),
                  tagline_en: fd.get("tagline_en"), tagline_si: fd.get("tagline_si"),
                  desc_en: fd.get("desc_en"), desc_si: fd.get("desc_si"),
                  active: fd.get("active") === "on", is_new: fd.get("is_new") === "on",
                  order: Number(fd.get("order")),
                  logo: String(fd.get("logo") ?? ""),
                  cover: String(fd.get("cover") ?? "") || null,
                };
                const validContacts = mgrRows
                  .map((c) => ({
                    role_en: c.role_en.trim(),
                    role_si: c.role_si.trim(),
                    name: c.name.trim(),
                    location: c.location.trim(),
                    phone: c.phone.trim(),
                  }))
                  .filter((c) => c.role_en || c.role_si || c.name || c.location || c.phone);
                const branchNameSeen = new Map<string, number>();
                const validBranches = branchRows
                  .map((br, i) => {
                    const row: BusinessBranch = {
                      name: br.name.trim(),
                      name_si: (br.name_si ?? "").trim(),
                      manager: br.manager.trim(),
                      location: editFor.slug === "rural-bank" ? "" : br.location.trim(),
                      phone: br.phone.trim(),
                      photo: (br.photo ?? "").trim(),
                    };
                    if (!row.name && !row.name_si && !row.manager && !row.location && !row.phone) return null;
                    const baseName = row.name || row.name_si || (editFor.slug === "coop-city" ? `Coop City Branch ${i + 1}` : `Branch ${i + 1}`);
                    let name = baseName;
                    let suffix = (branchNameSeen.get(baseName.toLowerCase()) ?? 0) + 1;
                    while (branchNameSeen.has(name.toLowerCase())) {
                      name = `${baseName} – ${row.location || row.name_si || suffix}`;
                      if (branchNameSeen.has(name.toLowerCase())) name = `${name} (${suffix})`;
                      suffix++;
                    }
                    branchNameSeen.set(baseName.toLowerCase(), (branchNameSeen.get(baseName.toLowerCase()) ?? 0) + 1);
                    branchNameSeen.set(name.toLowerCase(), 1);
                    return { ...row, name };
                  })
                  .filter((br): br is BusinessBranch => Boolean(br))
                  .slice(0, editFor.slug === "coop-city" ? COOP_CITY_BRANCH_LIMIT : undefined);

                const replaceContacts = async (): Promise<string | null> => {
                  const delErr = await dbDelete("business_contacts", { business_slug: editFor.slug }, { allowEmpty: true });
                  if (delErr) return delErr;
                  return dbInsertMany(
                    "business_contacts",
                    validContacts.map((c) => ({ business_slug: editFor.slug, ...c }))
                  );
                };

                const replaceBranches = async (): Promise<string | null> => {
                  if (editFor.slug === "rural-bank") {
                    const upErr = await dbUpsert("system_settings", {
                      key: RURAL_BANK_BRANCHES_KEY,
                      value: serializeRuralBankBranches(businessBranchesToRuralBranches(validBranches)),
                    });
                    if (!upErr) setRuralSettingsLoaded(true);
                    return upErr;
                  }

                  // Replace-all save: පළමුවන වතාවට මකන්න rows නැති එක error එකක් නොවෙයි.
                  const delErr = await dbDelete("business_branches", { business_slug: editFor.slug }, { allowEmpty: true });
                  if (delErr) return delErr;
                  const insErr = await dbInsertMany(
                    "business_branches",
                    validBranches.map((br) => ({
                      business_slug: editFor.slug,
                      name: br.name,
                      manager: br.manager,
                      location: br.location,
                      phone: br.phone,
                    }))
                  );
                  if (insErr) return insErr;

                  const hadPhotos =
                    validBranches.some((br) => br.photo) ||
                    Object.keys(branchPhotos).some((k) => k.startsWith(`${editFor.slug}:`));
                  if (hadPhotos) {
                    const nextPhotos = nextBranchPhotoMap(branchPhotos, editFor.slug, validBranches);
                    const photoErr = await dbUpsert("system_settings", {
                      key: BUSINESS_BRANCH_PHOTOS_KEY,
                      value: serializeBranchPhotos(nextPhotos),
                    });
                    if (photoErr) return photoErr;
                    setBranchPhotos(nextPhotos);
                  }
                  return null;
                };

                let err = await dbUpdate("business_units", { slug: editFor.slug }, patch);
                if (!err) {
                  // Contacts සහ branches වෙන වෙනම batch + parallel save කරන නිසා Save message එක ඉක්මනින් එයි.
                  const errs = await Promise.all([replaceContacts(), replaceBranches()]);
                  err = errs.find(Boolean) ?? null;
                }
                if (!err) {
                  setUnits((xs) => xs.map((b) => (b.slug === editFor.slug ? { ...b, ...patch, contacts: validContacts, branches: validBranches } as BusinessUnit : b)));
                  setEditFor(null);
                }
                show(err ? `⚠ ${err}` : "✅ Business division updated");
              } finally {
                setEditSaving(false);
              }
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label"><AdminText source={"Title (English) *"} /></label>
                <input name="name_en" required defaultValue={editFor.name_en} className="field" />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Title (Sinhala) *"} /></label>
                <input name="name_si" required defaultValue={editFor.name_si} className="field" />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Category Tag (English)"} /></label>
                <input name="category_en" defaultValue={editFor.category_en} className="field" />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Category Tag (Sinhala)"} /></label>
                <input name="category_si" defaultValue={editFor.category_si} className="field" />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Tagline / Subtitle (English)"} /></label>
                <input name="tagline_en" defaultValue={editFor.tagline_en} className="field" />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Tagline / Subtitle (Sinhala)"} /></label>
                <input name="tagline_si" defaultValue={editFor.tagline_si} className="field" />
              </div>
            </div>
            <div>
              <label className="field-label"><AdminText source={"Full Description (English)"} /></label>
              <textarea name="desc_en" rows={3} defaultValue={editFor.desc_en} className="field" />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Full Description (Sinhala)"} /></label>
              <textarea name="desc_si" rows={3} defaultValue={editFor.desc_si} className="field" />
            </div>

            {/* department managers & contact persons */}
            <div className="rounded-2xl border border-slate-200 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-extrabold text-slate-900 text-[14px]"><AdminText source={"Department Managers & Contact Persons"} /></div>
                  <div className="text-slate-400 text-[11px]"><AdminText source={"These appear under Department Contact & Inquiries on the business page."} /></div>
                </div>
                <button type="button" className="btn btn-primary !py-1.5 !px-3.5 !text-[11.5px]" onClick={() => setMgrRows((rs) => [...rs, { role_en: "", role_si: "", name: "", location: "", phone: "" }])}>
                  <Plus size={13} /> <AdminText source={"Add Manager"} /></button>
              </div>
              {mgrRows.length === 0 && (
                <div className="text-slate-400 text-[12px] mt-3"><AdminText source={"දැනට managers නෑ — \"+ Add Manager\" ඔබලා විස්තර එකතු කරන්න."} /></div>
              )}
              {mgrRows.map((c, i) => (
                <div key={i} className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 mt-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" /> <AdminText source={"CONTACT PERSON #"} />{i + 1}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="badge-blue rounded-full px-2.5 py-0.5 text-[9.5px] font-bold"><AdminText source={"Contact"} /></span>
                      <button type="button" title={adminText("Remove")} className="text-rose-500 hover:text-rose-700" onClick={() => setMgrRows((rs) => rs.filter((_, j) => j !== i))}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-4 mt-3">
                    <input className="field !py-2 !text-[11.5px]" placeholder={adminText("e.g. Store Manager")} value={c.role_en} onChange={(e) => setMgrRows((rs) => rs.map((r, j) => (j === i ? { ...r, role_en: e.target.value } : r)))} />
                    <input className="field !py-2 !text-[11.5px]" placeholder={adminText("නම / Name")} value={c.name} onChange={(e) => setMgrRows((rs) => rs.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))} />
                    <input className="field !py-2 !text-[11.5px]" placeholder={adminText("ලිපිනය / Location")} value={c.location} onChange={(e) => setMgrRows((rs) => rs.map((r, j) => (j === i ? { ...r, location: e.target.value } : r)))} />
                    <input className="field !py-2 !text-[11.5px]" placeholder="037 229 1018" value={c.phone} onChange={(e) => setMgrRows((rs) => rs.map((r, j) => (j === i ? { ...r, phone: e.target.value } : r)))} />
                  </div>
                </div>
              ))}
            </div>

            {/* branch settings — Coop City gets its own five-card branch setup */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-extrabold text-slate-900 text-[14px]">
                    {editFor.slug === "coop-city"
                      ? adminText("Our Coop City & Mini Coop City Branch Settings")
                      : editFor.slug === "rural-bank"
                        ? adminText("Rural Bank Branch Network Settings")
                        : adminText("Regional Branch Settings")}
                  </div>
                  <div className="text-slate-500 text-[11px] leading-relaxed">
                    {editFor.slug === "coop-city"
                      ? adminText("Add up to 5 branches with an optional branch photo. They appear as ordered cards above Department Contact & Inquiries on the Coop City page.")
                      : editFor.slug === "rural-bank"
                        ? adminText("Edit, add or delete the branches shown in the Rural Bank branch table. Click Delete on a branch row, then Save Changes.")
                        : editFor.special === "consumer"
                          ? adminText("Regional branches appear above the Sales Development Manager and Store Manager rows. To delete Mandapola or any other branch, click Delete on its row and then Save Changes.")
                          : adminText("Branches are saved separately and shown in the Regional Branches section where this business template uses it.")}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={editFor.slug === "coop-city" && branchRows.length >= COOP_CITY_BRANCH_LIMIT}
                  className="btn btn-green !py-1.5 !px-3.5 !text-[11.5px] disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => setBranchRows((rs) => [...rs, emptyBranch()])}
                >
                  <Plus size={13} /> {editFor.slug === "coop-city" ? adminText(`Add Branch (${branchRows.length}/${COOP_CITY_BRANCH_LIMIT})`) : editFor.slug === "rural-bank" ? adminText("Add Branch") : adminText("Add Regional Branch")}
                </button>
              </div>

              {branchRows.length === 0 && (
                <div className="text-slate-500 text-[12px] mt-3"><AdminText source={"දැනට ශාඛා නෑ — “Add Branch” ඔබලා විස්තර එකතු කරන්න."} /></div>
              )}
              {branchRows.map((br, i) => (
                <div key={i} className="rounded-xl border border-emerald-100 bg-white p-4 mt-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[11px] font-black text-emerald-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                      {editFor.slug === "coop-city" ? adminText("COOP CITY BRANCH") : editFor.slug === "rural-bank" ? adminText("RURAL BANK BRANCH") : adminText("REGIONAL BRANCH")} #{i + 1}
                    </div>
                    <button
                      type="button"
                      title={adminText("Delete this branch")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-black text-rose-600 hover:bg-rose-100"
                      onClick={() => setBranchRows((rs) => rs.filter((_, j) => j !== i))}
                    >
                      <Trash2 size={13} /> <AdminText source={"Delete"} /></button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-3">
                    <div>
                      <label className="field-label !mb-1">
                        {editFor.slug === "coop-city"
                          ? adminText("Coop City Type")
                          : editFor.slug === "rural-bank"
                            ? adminText("Branch Name (English)")
                            : editFor.special === "consumer"
                              ? adminText("Regional Name")
                              : adminText("Branch Name")}
                      </label>
                      <input
                        className="field !py-2 !text-[11.5px]"
                        placeholder={editFor.slug === "coop-city" ? adminText("e.g. Mini Coop City – Hettipola") : editFor.slug === "rural-bank" ? adminText("e.g. Hettipola Main Branch") : adminText("e.g. Mandapola")}
                        value={br.name}
                        onChange={(e) => setBranchRows((rs) => rs.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))}
                      />
                    </div>
                    <div>
                      <label className="field-label !mb-1"><AdminText source={"Manager Name"} /></label>
                      <input
                        className="field !py-2 !text-[11.5px]"
                        placeholder={adminText("කළමනාකරුගේ නම")}
                        value={br.manager}
                        onChange={(e) => setBranchRows((rs) => rs.map((r, j) => (j === i ? { ...r, manager: e.target.value } : r)))}
                      />
                    </div>
                    {editFor.slug === "rural-bank" ? (
                      <div>
                        <label className="field-label !mb-1"><AdminText source={"Branch Name (Sinhala)"} /></label>
                        <input
                          className="field !py-2 !text-[11.5px]"
                          placeholder={adminText("e.g. හෙට්ටිපොල ප්‍රධාන ශාඛාව")}
                          value={br.name_si ?? ""}
                          onChange={(e) => setBranchRows((rs) => rs.map((r, j) => (j === i ? { ...r, name_si: e.target.value } : r)))}
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="field-label !mb-1"><AdminText source={"Location"} /></label>
                        <input
                          className="field !py-2 !text-[11.5px]"
                          placeholder={adminText("ස්ථානය / ලිපිනය")}
                          value={br.location}
                          onChange={(e) => setBranchRows((rs) => rs.map((r, j) => (j === i ? { ...r, location: e.target.value } : r)))}
                        />
                      </div>
                    )}
                    <div>
                      <label className="field-label !mb-1">{editFor.slug === "rural-bank" ? adminText("Contact") : adminText("Hot Line")}</label>
                      <input
                        className="field !py-2 !text-[11.5px]"
                        placeholder="037 229 1017"
                        value={br.phone}
                        onChange={(e) => setBranchRows((rs) => rs.map((r, j) => (j === i ? { ...r, phone: e.target.value } : r)))}
                      />
                    </div>
                  </div>

                  {editFor.slug !== "rural-bank" && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                      {br.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={br.photo} alt="Branch preview" className="h-14 w-14 shrink-0 rounded-2xl border border-emerald-100 object-cover" />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white">
                          <ImageIcon size={20} />
                        </div>
                      )}
                      <div className="min-w-52 flex-1">
                        <label className="field-label !mb-1"><AdminText source={"Branch Photo"} /></label>
                        <input
                          className="field !py-2 !text-[11.5px]"
                          placeholder={adminText("Photo URL / path — card එකේ කොළ පාට icon තැන පේනවා")}
                          value={br.photo ?? ""}
                          onChange={(e) => setBranchRows((rs) => rs.map((r, j) => (j === i ? { ...r, photo: e.target.value } : r)))}
                        />
                      </div>
                      <label className={`btn btn-outline !px-3.5 !py-2 !text-[11.5px] ${branchUploading === i ? "cursor-wait opacity-60" : "cursor-pointer"}`}>
                        <ImageIcon size={14} /> {branchUploading === i ? adminText("Uploading...") : adminText("Upload Photo")}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={branchUploading === i}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.currentTarget.value = "";
                            if (f) await uploadBranchPhoto(i, f);
                          }}
                        />
                      </label>
                      {br.photo && (
                        <button
                          type="button"
                          className="btn btn-outline !px-3.5 !py-2 !text-[11.5px] !text-rose-600"
                          onClick={() => setBranchRows((rs) => rs.map((r, j) => (j === i ? { ...r, photo: "" } : r)))}
                        >
                          <AdminText source={"Remove Photo"} /></button>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <p className="text-[10.5px] text-slate-400 mt-3">
                <AdminText source={"හිස් branch rows Save කිරීමේදී ඉවත් වේ. ශාඛාවක් මකන්න එහි"} /><strong className="text-rose-500"><AdminText source={"Delete"} /></strong> <AdminText source={"ඔබලා Save Changes කරන්න."} />{editFor.slug === "coop-city" ? adminText(" Branch Photo එකක් දැම්මොත් card එකේ කොළ පාට icon තැන ඒ photo එක පේනවා.") : ""}
                {editFor.slug === "rural-bank" ? adminText(" මෙහි වෙනස් කරන ශාඛා Rural Bank පිටුවේ ශාඛා වගුවේම පේනවා.") : ""}
              </p>
            </div>

            {/* logo + cover */}
            <div className="rounded-2xl border border-slate-200 p-5">
              <div className="font-extrabold text-slate-900 text-[14px] flex items-center gap-2">
                <ImageIcon size={16} /> <AdminText source={"Business Logo / Image"} /></div>
              <div className="flex gap-2.5 mt-3">
                {logoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoPreview} alt="logo preview" className="w-11 h-11 rounded-xl object-cover border border-slate-200" />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[9px] font-black text-slate-500">
                    <AdminText source={"LOGO"} /></div>
                )}
                <input ref={logoRef} name="logo" className="field flex-1" defaultValue={editFor.logo} placeholder={adminText("/images/sections/... or https://...")} onChange={(e) => setLogoPreview(e.target.value)} />
                <label className="btn btn-outline cursor-pointer"><AdminText source={"⬆ Upload from Device"} /><input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void doUpload("logo", f); }} />
                </label>
              </div>
              <div className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider mt-3"><AdminText source={"Or quick pick existing preset:"} /></div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {Object.keys(PRESETS).map((p) => (
                  <button key={p} type="button" className="rounded-full border border-slate-200 px-3 py-1.5 text-[10.5px] font-semibold text-slate-600 hover:border-indigo-400" onClick={() => { if (logoRef.current) logoRef.current.value = PRESETS[p]; setLogoPreview(PRESETS[p]); }}>
                    {p}
                  </button>
                ))}
              </div>
              <div className="font-extrabold text-slate-900 text-[14px] flex items-center gap-2 mt-5">
                <ImageIcon size={16} /> <AdminText source={"Business Page Hero Cover Photo"} /></div>
              <div className="rounded-2xl bg-slate-800 text-white/40 text-[12px] text-center py-10 mt-3 overflow-hidden">
                {coverPreview ? (
                  <img src={coverPreview} alt="Cover preview" className="w-full h-40 object-cover rounded-xl" />
                ) : (
                  adminText("No custom cover photo selected — Upload an image or pick a preset below.")
                )}
              </div>
              <div className="flex gap-2.5 mt-3">
                <input ref={coverRef} name="cover" className="field flex-1" placeholder={adminText("/images/gallery/... or https://...")} defaultValue={editFor.cover ?? ""} onChange={(e) => setCoverPreview(e.target.value)} />
                <label className="btn btn-outline cursor-pointer"><AdminText source={"⬆ Upload Cover Photo"} /><input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void doUpload("cover", f); }} />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-slate-700">
                <input type="checkbox" name="active" defaultChecked={editFor.active} className="accent-indigo-700 w-4 h-4" /> <AdminText source={"Active (Show on Website)"} /></label>
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-slate-700">
                <input type="checkbox" name="is_new" defaultChecked={editFor.is_new} className="accent-indigo-700 w-4 h-4" /> <AdminText source={"Display \"NEW\" Badge"} /></label>
              <div>
                <label className="field-label !mb-1"><AdminText source={"Display Order"} /></label>
                <input name="order" type="number" defaultValue={editFor.order} className="field !w-28 !py-2" />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-[11.5px] text-slate-600 flex items-center justify-between">
              <span>
                <AdminText source={"Division Offered Services — This division currently has"} /><strong>{editFor.services.length} <AdminText source={"service(s)"} /></strong> <AdminText source={"configured."} /></span>
              <button
                type="button"
                className="btn btn-outline !py-1.5 !px-3 !text-[11px]"
                onClick={() => {
                  setSelected(editFor.slug);
                  setTab("services");
                  setEditFor(null);
                }}
              >
                <AdminText source={"Open Services Tab"} /><ExternalLink size={11} />
              </button>
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button type="button" disabled={editSaving} className="btn btn-outline disabled:cursor-not-allowed disabled:opacity-60" onClick={() => setEditFor(null)}><AdminText source={"Cancel"} /></button>
              <button type="submit" disabled={editSaving} className="btn btn-primary disabled:cursor-wait disabled:opacity-70">
                {editSaving ? adminText("Saving...") : adminText("Save Changes")}
              </button>
            </div>
          </form>
        </AdminModal>
      )}

      {addOpen && (
        <AdminModal title={adminText("Add New Business Division")} sub={adminText("Update titles, taglines, category, descriptions, and logo")} onClose={() => setAddOpen(false)} wide>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const slug = String(fd.get("name_en")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
              const row: BusinessUnit = {
                slug,
                order: Number(fd.get("order")) || units.length + 1,
                name_en: String(fd.get("name_en")),
                name_si: String(fd.get("name_si")),
                category_en: String(fd.get("category_en")) || "Business Division",
                category_si: String(fd.get("category_si")) || "ව්‍යාපාර අංශය",
                tagline_en: String(fd.get("tagline_en")),
                tagline_si: String(fd.get("tagline_si")),
                desc_en: String(fd.get("desc_en")),
                desc_si: String(fd.get("desc_si")),
                logo: addLogo || "/images/sections/new.png",
                cover: null,
                is_new: fd.get("is_new") === "on",
                active: fd.get("active") === "on",
                special: "default",
                contacts: [],
                branches: [],
                services: [],
              };
              setUnits((xs) => [...xs, row]);
              // ⚠ DB එකේ business_units columns වලට විතරක් insert (contacts/branches/services වෙනම tables)
              const { contacts: _c, branches: _b, services: _s, ...unitRow } = row;
              const err = await dbInsert("business_units", unitRow as unknown as Record<string, unknown>);
              setAddOpen(false);
              show(err ? `⚠ ${err}` : "✅ Business created");
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label"><AdminText source={"Title (English) *"} /></label>
                <input name="name_en" required className="field" placeholder={adminText("e.g. Rural Bank")} />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Title (Sinhala) *"} /></label>
                <input name="name_si" required className="field" placeholder={adminText("e.g. ග්‍රාමීය බැංකුව")} />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Category Tag (English)"} /></label>
                <input name="category_en" className="field" placeholder={adminText("e.g. Banking & Finance")} />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Category Tag (Sinhala)"} /></label>
                <input name="category_si" className="field" placeholder={adminText("e.g. බැංකු කටයුතු හා මූල්‍ය")} />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Tagline / Subtitle (English)"} /></label>
                <input name="tagline_en" className="field" placeholder={adminText("e.g. Trusted savings & fast loans")} />
              </div>
              <div>
                <label className="field-label"><AdminText source={"Tagline / Subtitle (Sinhala)"} /></label>
                <input name="tagline_si" className="field" placeholder={adminText("e.g. විශ්වාසනීය ඉතුරුම් හා වේගවත් ණය")} />
              </div>
            </div>
            <div>
              <label className="field-label"><AdminText source={"Full Description (English)"} /></label>
              <textarea name="desc_en" rows={3} className="field" placeholder={adminText("Paragraph description for cards and overview...")} />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Full Description (Sinhala)"} /></label>
              <textarea name="desc_si" rows={3} className="field" placeholder={adminText("සාරාංශ විස්තරයක්...")} />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Business Logo (Main Logo)"} /></label>
              <div className="flex items-center gap-3">
                {addLogo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={addLogo} alt="preview" className="w-12 h-12 rounded-xl object-cover border border-slate-200" />
                )}
                <label className="btn btn-outline cursor-pointer">
                  <ImageIcon size={14} /> {addLogo ? adminText("Change Logo") : adminText("Upload Logo from Device")}
                  <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    show("⏳ Logo එක upload වෙමින්...");
                    const res = await uploadSiteImage(f, "businesses");
                    if (res && res.url) { setAddLogo(res.url); show("✅ Logo එක upload වුණා — Create කරන්න"); }
                    else show(`⚠ ${res && res.error ? res.error : "Upload failed"}`);
                  }} />
                </label>
              </div>
            </div>
            <div>
              <label className="field-label"><AdminText source={"Public Page URL"} /></label>
              <input className="field !bg-slate-100" defaultValue="/businesses/new-division" readOnly />
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-slate-700">
                <input type="checkbox" name="active" defaultChecked className="accent-indigo-700 w-4 h-4" /> <AdminText source={"Active (Show on Website)"} /></label>
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-slate-700">
                <input type="checkbox" name="is_new" className="accent-indigo-700 w-4 h-4" /> <AdminText source={"Display \"NEW\" Badge"} /></label>
              <div>
                <label className="field-label !mb-1"><AdminText source={"Display Order"} /></label>
                <input name="order" type="number" defaultValue={units.length + 1} className="field !w-28 !py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-1">
              <button type="button" className="btn btn-outline" onClick={() => setAddOpen(false)}><AdminText source={"Cancel"} /></button>
              <button type="submit" className="btn btn-primary"><AdminText source={"Create Business"} /></button>
            </div>
          </form>
        </AdminModal>
      )}

      {svcOpen && current && (
        <AdminModal
          title={editingService ? adminText("Edit Service") : adminText("Add New Service")}
          sub={editingService ? adminText(`Update this service for ${current.name_en}`) : adminText(`Add a service for ${current.name_en}`)}
          onClose={() => {
            setSvcOpen(false);
            setEditingService(null);
          }}
        >
          <form
            key={editingService ? serviceKey(editingService.service) : `new-${current.slug}-${current.services.length}`}
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (serviceSaving) return;
              setServiceSaving(true);
              const fd = new FormData(e.currentTarget);
              const original = editingService?.service;
              const targetSlug = editingService?.slug ?? current.slug;
              const row: BusinessService = {
                id: original?.id,
                order: Number(fd.get("order")) || original?.order || current.services.length + 1,
                title_en: String(fd.get("title_en") ?? "").trim(),
                title_si: String(fd.get("title_si") ?? "").trim(),
                desc_en: String(fd.get("desc_en") ?? "").trim() || `Premier service offered by ${current.name_en}.`,
                desc_si: String(fd.get("desc_si") ?? "").trim() || `${current.name_si} විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.`,
                features_en: String(fd.get("features_en") || DEFAULT_FEATURES).split(",").map((x) => x.trim()).filter(Boolean),
                features_si: String(fd.get("features_si") || "විශ්වාසනීය ගුණාත්මකභාවය, සාමාජික වරප්‍රසාද, සහතික කළ ප්‍රමිතිය").split(",").map((x) => x.trim()).filter(Boolean),
                active: fd.get("active") === "on",
              };

              let err: string | null;
              if (editingService && original) {
                const patch: Record<string, unknown> = { ...row };
                delete patch.id;
                // ✅ id එකෙන්ම update කරයි — `order` එකෙන් filter කරන්නේ නෑ (PostgREST reserved word එකකි)
                err = await dbUpdate("business_services", serviceMatch(targetSlug, original), patch);
                if (!err) {
                  setUnits((xs) =>
                    xs.map((b) =>
                      b.slug === targetSlug
                        ? { ...b, services: b.services.map((x) => (sameService(x, original) ? row : x)).sort((a, b2) => a.order - b2.order) }
                        : b
                    )
                  );
                }
              } else {
                const insertRow: Record<string, unknown> = { business_slug: targetSlug, ...row };
                delete insertRow.id;
                err = await dbInsert("business_services", insertRow);
                if (!err) {
                  setUnits((xs) =>
                    xs.map((b) =>
                      b.slug === targetSlug ? { ...b, services: [...b.services, row].sort((a, b2) => a.order - b2.order) } : b
                    )
                  );
                }
              }

              setServiceSaving(false);
              if (err) {
                show(`⚠ Service එක save වුණේ නෑ — ${err}`);
                return;
              }
              setSvcOpen(false);
              setEditingService(null);
              show(editingService ? "✅ Service updated" : "✅ Service added");
            }}
          >
            <div>
              <label className="field-label"><AdminText source={"Service Title (English) *"} /></label>
              <input name="title_en" required className="field" placeholder={adminText("e.g. Fixed Deposit Scheme")} defaultValue={editingService?.service.title_en ?? ""} />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Service Title (Sinhala) *"} /></label>
              <input name="title_si" required className="field" placeholder={adminText("e.g. ස්ථිර තැන්පතු යෝජනාව")} defaultValue={editingService?.service.title_si ?? ""} />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Features / Bullet Points (English, comma-separated)"} /></label>
              <input name="features_en" className="field" placeholder={adminText("e.g. High interest, Minimum deposit Rs. 1000, Flexible tenures")} defaultValue={editingService?.service.features_en.join(", ") ?? ""} />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Features / Bullet Points (Sinhala, comma-separated)"} /></label>
              <input name="features_si" className="field" placeholder={adminText("e.g. ඉහළ පොලිය, අවම තැන්පතු රු. 1000ක්, නම්‍යශීලී කාල සීමාවන්")} defaultValue={editingService?.service.features_si.join(", ") ?? ""} />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Description — English (Optional)"} /></label>
              <textarea name="desc_en" rows={2} className="field" placeholder={adminText("Premier service offered by ...")} defaultValue={editingService?.service.desc_en ?? ""} />
            </div>
            <div>
              <label className="field-label"><AdminText source={"Description — Sinhala (Optional)"} /></label>
              <textarea name="desc_si" rows={2} className="field" placeholder={adminText("සේවාව පිළිබඳ විස්තරය...")} defaultValue={editingService?.service.desc_si ?? ""} />
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-slate-700">
                <input type="checkbox" name="active" defaultChecked={editingService ? editingService.service.active : true} className="accent-indigo-700 w-4 h-4" /> <AdminText source={"Active"} /></label>
              <div>
                <label className="field-label !mb-1"><AdminText source={"Display Order:"} /></label>
                <input name="order" type="number" defaultValue={editingService?.service.order ?? current.services.length + 1} className="field !w-24 !py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setSvcOpen(false);
                  setEditingService(null);
                }}
              >
                <AdminText source={"Cancel"} /></button>
              <button type="submit" className="btn btn-primary" disabled={serviceSaving}>
                {serviceSaving ? adminText("Saving...") : editingService ? adminText("Save Changes") : adminText("Save Service")}
              </button>
            </div>
          </form>
        </AdminModal>
      )}
    </div>
  );
}
