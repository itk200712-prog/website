"use client";

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
export { isSupabaseConfigured } from "@/lib/env";
type BrowserClient = SupabaseClient<any>;
let cachedClient: BrowserClient | null = null;

/** Remove obsolete persistent credentials; never migrate them back into a session. */
export function clearTokens() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem("mpcs_at"); localStorage.removeItem("mpcs_rt");
    for (const key of Object.keys(localStorage)) if (/^sb-.*-auth-token/.test(key)) localStorage.removeItem(key);
    // Expire old JS-readable Supabase cookie chunks. New HttpOnly cookies cannot be overwritten here.
    for (const pair of document.cookie.split(";")) {
      const name = pair.split("=")[0].trim();
      if (/^sb-.*-auth-token(?:\.\d+)?$/.test(name)) document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
    }
  } catch { /* storage may be disabled */ }
}
/** Compatibility call: credentials are intentionally never persisted in browser storage. */
export function storeTokens(_session: { access_token: string; refresh_token: string } | null) { clearTokens(); }

export function createClient(): BrowserClient {
  if (cachedClient) return cachedClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("Supabase env vars missing");
  clearTokens();
  let memory: string | null = null, initialized = false;
  const sessionEndpoint = "/api/auth/session";
  const sessionFetch = async (action: string, payload: unknown = {}) => fetch(sessionEndpoint, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, payload }),
  });
  cachedClient = createSupabaseClient(url, anon, {
    auth: {
      // persistSession targets ONLY this closure, never Web Storage or document.cookie.
      persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
      storage: {
        async getItem() {
          if (!initialized) {
            initialized = true;
            if (typeof window !== "undefined") {
              try { const response = await sessionFetch("session"); const value = await response.json(); if (response.ok && value.access_token) memory = JSON.stringify(value); } catch { /* fail closed */ }
            }
          }
          return memory;
        },
        setItem(_key: string, value: string) { memory = value; initialized = true; },
        removeItem() { memory = null; initialized = true; },
      },
    },
    global: {
      fetch: async (input, init) => {
        const parsed = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
        if (parsed.origin === new URL(url).origin && parsed.pathname.startsWith("/auth/v1/")) {
          const path = parsed.pathname.slice("/auth/v1/".length), method = (init?.method ?? "GET").toUpperCase();
          let action = "";
          if (path === "token") action = parsed.searchParams.get("grant_type") === "refresh_token" ? "refresh" : "login";
          else if (path === "signup") action = "signup";
          else if (path === "logout") action = "logout";
          else if (path === "user" && method === "PUT") action = "update";
          if (action) return sessionFetch(action, init?.body ? JSON.parse(String(init.body)) : {});
        }
        return fetch(input, init);
      },
    },
  });
  return cachedClient;
}
export async function authedClient(): Promise<BrowserClient> {
  const sb = createClient(); await sb.auth.getSession(); return sb;
}
