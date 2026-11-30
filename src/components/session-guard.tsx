"use client";

// ============================================================================
//  Session guard — admin/site ඕනෑම තැනකින් logout වුණාම අනිත් open tabs වල
//  /admin · /dashboard pages auto sign-in එකට යවයි. (storage event + focus check)
//  ⚠ මේක root layout එකේ mount වන නිසා හැම පිටුවකම active.
// ============================================================================

import { useEffect, useRef } from "react";
import { createClient, clearTokens } from "@/lib/supabase/client";
import { usePathname } from "next/navigation";

export function SessionGuard() {
  const pathname = usePathname() ?? "/";
  // Keep a known deadline across client-side route changes, including offline navigation.
  const deadline = useRef<{expiresAt:number; monotonicAt:number} | null>(null);

  useEffect(() => {
    const protectedPath = () => /(^|\/)(admin|dashboard)(\/|$)/.test(pathname);

    let closed = false, timer: ReturnType<typeof setTimeout> | undefined, checking = false;
    const expire = () => {
      if (closed) return;
      closed = true;
      // Do not wait for a network response at the absolute deadline.
      void createClient().auth.signOut({scope:'local'}).catch(() => {});
      clearTokens();
      try { localStorage.setItem('mpcs_logged_out_at',String(Date.now())); } catch { /* storage disabled */ }
      window.location.replace('/signin?expired=1&next='+encodeURIComponent(pathname));
    };
    const scheduleKnownDeadline = () => {
      if (timer) clearTimeout(timer);
      if (deadline.current) timer=setTimeout(expire, Math.max(1, Math.min(2147483647,deadline.current.monotonicAt-performance.now())));
    };
    const kick = async () => {
      // Check before any network work: suspended/offline tabs must expire on focus, too.
      if (deadline.current && performance.now() >= deadline.current.monotonicAt) { expire(); return; }
      if (checking || closed) return;
      const requestStarted = performance.now();
      checking = true;
      try {
        const response = await fetch('/api/auth/session', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({action:'session'}) });
        if (!response.ok) return; // Network/auth service failure is not proof of logout.
        const session = await response.json();
        if (session.member_session_expired) { expire(); return; }
        if (!session.access_token) { if (protectedPath()) window.location.replace('/signin?next='+encodeURIComponent(pathname)); return; }
        if (Number.isFinite(session.member_expires_at) && Number.isFinite(session.server_time)) {
          const candidate = requestStarted + session.member_expires_at-session.server_time;
          const previous = deadline.current;
          deadline.current = {expiresAt:session.member_expires_at, monotonicAt:previous && previous.expiresAt===session.member_expires_at ? Math.min(previous.monotonicAt,candidate) : candidate};
        } else deadline.current = null; // Verified staff have no member deadline.
        scheduleKnownDeadline();
      } catch { /* Network failure is not evidence of logout. */ }
      finally { checking = false; }
    };
    scheduleKnownDeadline();
    void kick();
    const periodic=setInterval(kick,30000);


    const onStorage = (e: StorageEvent) => {
      if (e.key === "mpcs_logged_out_at") kick();
    };
    const onFocus = () => kick();
    const onVisible = () => {
      if (document.visibilityState === "visible") kick();
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      closed=true; clearInterval(periodic); if(timer) clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pathname]);

  return null;
}
