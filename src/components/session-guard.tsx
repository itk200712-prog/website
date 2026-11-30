"use client";

// ============================================================================
//  Session guard — admin/site ඕනෑම තැනකින් logout වුණාම අනිත් open tabs වල
//  /admin · /dashboard pages auto sign-in එකට යවයි. (storage event + focus check)
//  ⚠ මේක root layout එකේ mount වන නිසා හැම පිටුවකම active.
// ============================================================================

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function SessionGuard() {
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    const protectedPath = () => /(^|\/)(admin|dashboard)(\/|$)/.test(pathname);

    const kick = async () => {
      if (!protectedPath()) return;
      try {
        const response = await fetch('/api/auth/session', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({action:'session'}) });
        if (response.ok && !(await response.json()).access_token) window.location.replace('/signin?next=' + encodeURIComponent(pathname));
      } catch { /* Network failure is not evidence of logout. Server authorization still applies. */ }
    };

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
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pathname]);

  return null;
}
