"use client";

// ============================================================================
// Site header — Businesses mega-dropdown + Membership mega-dropdown
// ============================================================================

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/lib/auth";
import { SiteLogoBadge } from "@/components/site-logo";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, Menu, X, UserRound, Building2, UsersRound, Newspaper, Images, Home, ShieldCheck, Lock, LogOut, ChevronDown as ChevDown } from "lucide-react";
import { PhoneImageIcon as Phone } from "@/components/site-icons";
import { useLang } from "@/lib/i18n";
import { BUSINESSES } from "@/lib/seed";
import { authedClient } from "@/lib/supabase/client";

export function SiteHeader() {
  const { t, lang } = useLang();
  const pathname = usePathname() ?? "/";
  const L = (p: string) => `/${lang}${p === "/" ? "" : p}`;
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [f28, setF28] = useState(false);
  const [me, setMe] = useState<{ name: string; avatar?: string } | null>(null);
  const [meOpen, setMeOpen] = useState(false);
  const [bizOpen, setBizOpen] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const [glide, setGlide] = useState({ x: 0, w: 0, on: false });
  function glideTo(el: HTMLElement | null) {
    const nav = navRef.current;
    if (!nav || !el) return;
    const r = el.getBoundingClientRect();
    const nr = nav.getBoundingClientRect();
    setGlide({ x: r.left - nr.left, w: r.width, on: true });
  }
  const openMenu = (k: string) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setOpen(k);
  };
  const closeMenuSoon = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setOpen(null), 250);
  };

  // F28: authenticate කරපු members ලට පමණයි header එකේ පේන්නේ
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = await authedClient();
        const { data: u } = await sb.auth.getUser();
        if (!u?.user) return;
        // ✅ avatar_url column එක තවම නැත්නම් (SQL §18 run කරමින් නැත්නම්) fallback
        let prof = (await sb.from("profiles").select("full_name, avatar_url").eq("id", u.user.id).maybeSingle()).data as
          | { full_name?: string; avatar_url?: string }
          | null;
        if (!prof) prof = (await sb.from("profiles").select("full_name").eq("id", u.user.id).maybeSingle()).data as { full_name?: string } | null;
        if (alive)
          setMe({
            name: prof?.full_name || u.user.email || "Profile",
            avatar: prof?.avatar_url || "",
          });
        const { data } = await sb.from("f28_members").select("status").eq("user_id", u.user.id).maybeSingle();
        if (alive && data && data.status === "active") setF28(true);
      } catch { /* not logged in */ }
    })();
    return () => { alive = false; };
  }, []);

  // ✅ වෙනත් tab එකකින් (admin panel වගේ) logout වුණාම මේ tab එකත් auto logout
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "mpcs_logged_out_at") return;
      setMe(null);
      setF28(false);
      if (/^\/(en|si)?\/?(admin|dashboard)/.test(pathname)) window.location.href = "/";
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [pathname]);

  // A mobile panel must not reopen when a desktop window is narrowed again.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeMobileOnDesktop = () => {
      if (desktop.matches) { setMobile(false); setBizOpen(false); }
    };
    closeMobileOnDesktop();
    desktop.addEventListener("change", closeMobileOnDesktop);
    return () => desktop.removeEventListener("change", closeMobileOnDesktop);
  }, []);

  useEffect(() => {
    setMobile(false); setOpen(null); setMeOpen(false); setBizOpen(false);
  }, [pathname]);

  const publicBusinesses = BUSINESSES.filter((b) => b.active);

  return (
    <header data-language={lang} data-member-extra={f28 || undefined} className="sticky top-0 z-50 bg-slate-900 border-b border-slate-800" onKeyDown={(event) => {
      if (event.key === "Escape") { setMobile(false); setOpen(null); setMeOpen(false); }
    }}>
      <div className="max-w-[1920px] mx-auto px-3 sm:px-6">
        <div className="site-header-row">
          {/* logo + full society name (never truncated) */}
          <Link
            href={L("/")}
            className="site-header-brand flex min-w-0 items-center gap-2 sm:gap-3"
            aria-label={`${t.brandFull} — ${t.nav.home}`}
          >
            <SiteLogoBadge size={42} className="ring-1 ring-white/20" />
            <div className="min-w-0 leading-none" title={t.brandFull} data-testid="site-brand">
              {lang === "en" ? (
                <div className="font-extrabold text-white">
                  {/* Phone: a neat two-line lockup, so the complete name always fits. */}
                  <span className="block text-[12px] leading-[1.08] tracking-[0.01em] sm:hidden">
                    Panduwasnuwara New
                    <span className="mt-1 block text-[9.5px] font-black uppercase leading-none tracking-[0.22em] text-amber-300">
                      MPCS LTD
                    </span>
                  </span>
                  <span className="hidden whitespace-nowrap text-[12px] leading-tight sm:block lg:text-[11.5px] 2xl:text-[13px]">
                    Panduwasnuwara New MPCS LTD
                  </span>
                </div>
              ) : (
                <div className="max-w-[185px] whitespace-normal break-words text-[10px] font-extrabold leading-[1.22] text-white min-[390px]:max-w-[205px] sm:max-w-[290px] sm:text-[11.5px] lg:max-w-[250px]">
                  {t.brand}
                </div>
              )}
            </div>
          </Link>

          {/* desktop nav */}
          <nav
            ref={navRef}
            aria-label="Main navigation"
            className="site-desktop-nav items-center gap-0.5 text-[13px] font-semibold text-slate-200 whitespace-nowrap relative"
            onMouseLeave={() => setGlide((g) => ({ ...g, on: false }))}
          >
            {/* sliding hover glider */}
            <span
              aria-hidden
              className="absolute bottom-0 left-0 h-[3px] rounded-full bg-gradient-to-r from-amber-400 via-fuchsia-400 to-indigo-400 transition-all duration-300 ease-out pointer-events-none"
              style={{ width: glide.w, transform: `translateX(${glide.x}px)`, opacity: glide.on ? 1 : 0 }}
            />
            <Link href={L("/")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-3 py-2 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1.5">
              <Home size={15} /> {t.nav.home}
            </Link>

            {/* Businesses dropdown */}
            <div className="site-business-dropdown" onMouseEnter={() => openMenu("biz")} onMouseLeave={closeMenuSoon}>
              <button type="button" aria-expanded={open === "biz"} aria-controls="desktop-business-menu" onClick={() => openMenu("biz")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-3 py-2 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1">
                <Building2 size={15} /> {t.nav.businesses} <ChevronDown size={14} className={`transition-transform duration-300 ${open === "biz" ? "rotate-180" : ""}`} />
              </button>
              {open === "biz" && (
                <div id="desktop-business-menu" className="mega">
                  <div className="flex items-center justify-between mb-2 px-1">
                    <div className="section-badge">Our Business Divisions</div>
                    <span className="text-xs text-slate-400">{publicBusinesses.length} Divisions</span>
                  </div>
                  <div className="mega-scroll grid grid-cols-2 gap-1.5">
                    {publicBusinesses.map((b, i) => (
                      <Link
                        key={b.slug}
                        href={L(`/businesses/${b.slug}`)}
                        aria-current={pathname.endsWith(`/businesses/${b.slug}`) ? "page" : undefined}
                        style={{ "--mega-index": i } as CSSProperties}
                        className={`mega-item flex items-start gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-indigo-300 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-fuchsia-50/70 hover:shadow-md transition-all duration-200 ${pathname.endsWith(`/businesses/${b.slug}`) ? "mega-item-current" : ""}`}
                      >
                        <div className="mega-item-icon w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-black text-slate-500 shrink-0 overflow-hidden">
                          {b.logo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={b.logo} alt="" className="w-full h-full object-cover" />
                          ) : (
                            b.name_en.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[12.5px] font-bold text-slate-800 truncate">{lang === "si" ? b.name_si : b.name_en}</span>
                            {b.is_new && <span className="badge-new">NEW</span>}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {(lang === "si" ? b.tagline_si || b.category_si : b.tagline_en || b.category_en) || b.category_en}
                          </div>
                        </div>
                        <span aria-hidden="true" className="mega-item-arrow ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-black text-white shadow-md shadow-indigo-600/25">
                          →
                        </span>
                      </Link>
                    ))}
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-100">
                    <Link href={L("/businesses")} className="text-[12.5px] font-bold text-indigo-700 hover:underline px-1">
                      {t.nav.allBusinesses} →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Membership dropdown */}
            <div className="relative" onMouseEnter={() => openMenu("mem")} onMouseLeave={closeMenuSoon}>
              <button type="button" aria-expanded={open === "mem"} aria-controls="desktop-membership-menu" onClick={() => openMenu("mem")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-3 py-2 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1">
                <UsersRound size={15} /> {t.nav.membership} <ChevronDown size={14} className={`transition-transform duration-300 ${open === "mem" ? "rotate-180" : ""}`} />
              </button>
              {open === "mem" && (
                <div id="desktop-membership-menu" className="mega" style={{ width: "min(92vw, 420px)" }}>
                  <div className="section-badge mb-2">Membership Portal — MPCS</div>
                  <div className="flex flex-col gap-1">
                    <Link href={L("/membership/members")} className="mega-item flex items-center gap-3 p-2.5 rounded-xl border border-transparent hover:border-indigo-300 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-fuchsia-50/70 hover:shadow-md transition-all duration-200">
                      <UsersRound size={18} className="text-indigo-700" />
                      <div>
                        <div className="text-[13px] font-bold text-slate-800">{t.nav.memberDetails}</div>
                        <div className="text-[11px] text-slate-500">Search full registered member registry</div>
                      </div>
                    </Link>
                    <Link href={L("/membership/voters")} className="mega-item flex items-center gap-3 p-2.5 rounded-xl border border-transparent hover:border-indigo-300 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-fuchsia-50/70 hover:shadow-md transition-all duration-200">
                      <ShieldCheck size={18} className="text-indigo-700" />
                      <div>
                        <div className="text-[13px] font-bold text-slate-800">{t.nav.voters}</div>
                        <div className="text-[11px] text-slate-500">Cooperative electoral register</div>
                      </div>
                    </Link>
                    <Link href={L("/membership/apply")} className="mega-item flex items-center gap-3 p-2.5 rounded-xl border border-transparent hover:border-indigo-300 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-fuchsia-50/70 hover:shadow-md transition-all duration-200">
                      <Newspaper size={18} className="text-indigo-700" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-bold text-slate-800">{t.nav.apply}</span>
                          <span className="badge-new">{t.labels.applyBadge}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">Online application &amp; certified rubber stamp</div>
                      </div>
                    </Link>
                    <div className="border-t border-slate-100 my-1" />
                    {me ? (
                      <Link href={L("/dashboard")} className="mega-item flex items-center gap-3 p-2.5 rounded-xl border border-transparent hover:border-indigo-300 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-fuchsia-50/70 hover:shadow-md transition-all duration-200">
                        <UserRound size={18} className="text-indigo-700" />
                        <div>
                          <div className="text-[13px] font-bold text-slate-800">{me.name} — Profile</div>
                          <div className="text-[11px] text-slate-500">මගේ විස්තර, F28 සහ password එක වෙනස් කිරීම</div>
                        </div>
                      </Link>
                    ) : (
                      <>
                        <Link href={L("/register")} className="mega-item flex items-center gap-3 p-2.5 rounded-xl border border-transparent hover:border-indigo-300 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-fuchsia-50/70 hover:shadow-md transition-all duration-200">
                          <UserRound size={18} className="text-slate-500" />
                          <div>
                            <div className="text-[13px] font-bold text-slate-800">{t.nav.register}</div>
                            <div className="text-[11px] text-slate-500">Create a new cooperative account</div>
                          </div>
                        </Link>
                        <Link href={L("/signin")} className="mega-item flex items-center gap-3 p-2.5 rounded-xl border border-transparent hover:border-indigo-300 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-fuchsia-50/70 hover:shadow-md transition-all duration-200">
                          <UserRound size={18} className="text-indigo-700" />
                          <div>
                            <div className="text-[13px] font-bold text-slate-800">{t.nav.signin}</div>
                            <div className="text-[11px] text-slate-500">Access your existing profile</div>
                          </div>
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link href={L("/gallery")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-3 py-2 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1.5">
              <Images size={15} /> {t.nav.gallery}
            </Link>
            <Link href={L("/news")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-3 py-2 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1.5">
              <Newspaper size={15} /> {t.nav.news}
            </Link>
            <Link href={L("/gazettes")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-2 py-2 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1.5">
              <Newspaper size={15} /> {lang === "si" ? "ගැසට්" : "Gazettes"}
            </Link>
            {f28 && (
              <Link href={L("/dashboard/f28")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-3 py-2 rounded-lg bg-amber-400/15 text-amber-300 hover:bg-amber-400/25 transition-colors flex items-center gap-1.5 font-bold">
                <Lock size={15} /> F28
              </Link>
            )}
            <Link href={L("/contact")} onMouseEnter={(e) => glideTo(e.currentTarget)} className="px-3 py-2 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1.5">
              <Phone size={15} /> {t.nav.contact}
            </Link>
          </nav>

          <div className="site-header-actions flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* language switcher (professional) */}
            {me ? (
              <div className="relative">
                <button
                  className="inline-flex items-center gap-2.5 !py-1.5 !px-2.5 !text-[12px] rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/20 shadow-lg shadow-black/20 backdrop-blur transition-all hover:shadow-white/10"
                  onClick={() => setMeOpen(!meOpen)}
                >
                  {/* ✅ profile photo එක බෝලය ඇතුළේ පොඩිවට — නැත්නම් මුල් අකුරු */}
                  <span className="w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-amber-400 via-orange-400 to-fuchsia-500 text-white flex items-center justify-center text-[12px] font-black ring-2 ring-white/40 shadow-md shrink-0">
                    {me.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={me.avatar} alt={me.name} className="w-full h-full object-cover" />
                    ) : (
                      me.name.trim().charAt(0).toUpperCase()
                    )}
                  </span>
                  <span className="hidden sm:inline-block max-w-[130px] truncate font-bold text-white leading-tight">
                    {me.name}
                  </span>
                  <ChevDown size={13} className="hidden sm:inline text-white/70" />
                </button>
                {meOpen && (
                  <div className="absolute right-0 mt-2 w-48 card p-1.5 shadow-xl z-50">
                    <Link href={L("/dashboard")} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-50 text-[12.5px] font-bold text-slate-800" onClick={() => setMeOpen(false)}>
                      <UserRound size={14} /> Profile
                    </Link>
                    <button
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-rose-50 text-[12.5px] font-bold text-rose-600"
                      onClick={async () => {
                        await logout(L("/"));
                      }}
                    >
                      <LogOut size={14} /> Log Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link href={L("/register")} className="hidden sm:inline-flex items-center gap-1.5 !py-2 !px-4 !text-[12.5px] rounded-full bg-white/10 text-white font-bold border border-white/25 hover:bg-white/20 transition whitespace-nowrap shrink-0">
                  <UserRound size={14} /> {t.nav.register}
                </Link>
                <Link href={L("/signin")} className="hidden sm:inline-flex items-center gap-1.5 !py-2 !px-4 !text-[12.5px] rounded-full bg-white text-slate-900 font-bold hover:bg-slate-100 transition whitespace-nowrap shrink-0">
                  <UserRound size={14} /> {t.nav.signin}
                </Link>
              </>
            )}
            <button
              type="button"
              className="site-mobile-toggle p-2.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white transition-colors"
              onClick={() => setMobile(!mobile)}
              aria-label="Menu"
              aria-expanded={mobile}
              aria-controls="site-mobile-navigation"
            >
              {mobile ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* mobile nav — image background + සියලු මෙනු options */}
      {mobile && (
        <div
          id="site-mobile-navigation"
          className="site-mobile-nav relative border-t border-white/10"
          style={{
            backgroundImage: `linear-gradient(rgba(11,16,41,0.93), rgba(11,16,41,0.96)), url(/images/hero/hero-1.jpg)`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="px-4 py-4 flex flex-col gap-1 text-sm font-semibold text-white max-h-[75vh] overflow-y-auto">
            <Link href={L("/")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <Home size={15} /> {t.nav.home}
            </Link>

            {/* businesses — all */}
            <button className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center justify-between" onClick={() => setBizOpen(!bizOpen)}>
              <span className="flex items-center gap-2.5"><Building2 size={15} /> {t.nav.businesses}</span>
              <ChevronDown size={14} className={bizOpen ? "rotate-180 transition-transform" : "transition-transform"} />
            </button>
            {bizOpen && (
              <div className="pl-4 flex flex-col gap-0.5">
                {publicBusinesses.map((b) => (
                  <Link key={b.slug} href={L(`/businesses/${b.slug}`)} className="px-3 py-2 rounded-lg hover:bg-white/10 text-[12.5px] flex items-center gap-2" onClick={() => setMobile(false)}>
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
                    {lang === "si" ? b.name_si : b.name_en}
                  </Link>
                ))}
              </div>
            )}

            {/* membership — all */}
            <div className="px-3 pt-2.5 pb-1 text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/45">{t.nav.membership}</div>
            <Link href={L("/membership/members")} className="pl-6 pr-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <UsersRound size={15} /> {t.nav.memberDetails}
            </Link>
            <Link href={L("/membership/voters")} className="pl-6 pr-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <UsersRound size={15} /> {t.nav.voters}
            </Link>
            <Link href={L("/membership/apply")} className="pl-6 pr-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <UserRound size={15} /> {t.nav.apply}
            </Link>

            {/* other */}
            <div className="px-3 pt-2.5 pb-1 text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/45">More</div>
            <Link href={L("/gallery")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <Images size={15} /> {t.nav.gallery}
            </Link>
            <Link href={L("/news")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <Newspaper size={15} /> {t.nav.news}
            </Link>
            <Link href={L("/gazettes")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <Newspaper size={15} /> {lang === "si" ? "ගැසට් පත්‍ර" : "Gazette Library"}
            </Link>
            <Link href={L("/contact")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
              <Phone size={15} /> {t.nav.contact}
            </Link>
            {f28 && (
              <Link href={L("/dashboard/f28")} className="px-3 py-2.5 rounded-lg bg-amber-400/20 text-amber-300 hover:bg-amber-400/30 flex items-center gap-2.5 font-bold" onClick={() => setMobile(false)}>
                <Lock size={15} /> F28
              </Link>
            )}

            {/* account */}
            <div className="border-t border-white/10 mt-2.5 pt-2.5">
              {me ? (
                <>
                  <Link href={L("/dashboard")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
                    <UserRound size={15} /> {me.name} — Profile
                  </Link>
                  <button
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-rose-500/20 text-rose-300 flex items-center gap-2.5"
                    onClick={async () => {
                      await logout(L("/"));
                    }}
                  >
                    <LogOut size={15} /> Log Out
                  </button>
                </>
              ) : (
                <>
                  <Link href={L("/signin")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
                    <UserRound size={15} /> {t.nav.signin}
                  </Link>
                  <Link href={L("/register")} className="px-3 py-2.5 rounded-lg hover:bg-white/10 flex items-center gap-2.5" onClick={() => setMobile(false)}>
                    <UserRound size={15} /> {t.nav.register}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}