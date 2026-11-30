import ws from "ws";
import { NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createIsolatedClient, type SupabaseClient } from "@supabase/supabase-js";
import { sameRequestOrigin } from "@/lib/same-origin";
import { newPasswordError } from "@/lib/password-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const attempts = new Map<string, { count: number; until: number }>();
const headers = { "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" };
export async function POST(req: NextRequest) {
  const fail = (status: number, message: string) => NextResponse.json({ error: message, msg: message }, { status, headers });
  if (!sameRequestOrigin(req, false)) return fail(403, "Forbidden origin");
  if (Number(req.headers.get("content-length") ?? 0) > 16_384) return fail(413, "Request too large");
  let body: { action?: string; payload?: Record<string, any> };
  try { const text = await req.text(); if (text.length > 16_384) return fail(413, "Request too large"); body = JSON.parse(text); } catch { return fail(400, "Invalid request"); }
  const action = body?.action, p = body?.payload ?? {};
  if (!p || typeof p !== "object" || Array.isArray(p)) return fail(400, "Invalid payload");
  if (!["session", "refresh", "login", "signup", "logout", "update"].includes(action ?? "")) return fail(400, "Invalid action");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return fail(503, "Authentication unavailable");
  if (action === "login" || action === "signup") {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown", now = Date.now();
    if (attempts.size > 5000) for (const [id, entry] of attempts) if (entry.until < now) attempts.delete(id);
    const hit = attempts.get(ip); const entry = hit && hit.until > now ? hit : { count: 0, until: now + 60_000 };
    entry.count++; attempts.set(ip, entry);
    if (entry.count > 15) return fail(429, "Too many attempts. Please try again later.");
  }
  if ((action === "signup" || action === "update") && (action === "signup" || "password" in p)) {
    const error = newPasswordError(typeof p.password === "string" ? p.password : "");
    if (error) return fail(400, error);
  }
  const pending: { name: string; value: string; options?: CookieOptions }[] = [];
  const sb = createServerClient(url, key, { realtime: { transport: ws as never }, cookies: {
    getAll: () => req.cookies.getAll(),
    setAll: (items: { name: string; value: string; options: CookieOptions }[]) => { for (const item of items) { req.cookies.set(item.name, item.value); pending.push(item); } },
  } });
  const send = (data: unknown, status = 200) => {
    const res = NextResponse.json(data, { status, headers });
    for (const cookie of pending) res.cookies.set(cookie.name, cookie.value, { ...cookie.options, path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" });
    return res;
  };
  // Access tokens live in browser MEMORY for Supabase REST/realtime. Real refresh
  // tokens never leave HttpOnly cookies. This mitigates persistence, not all XSS.
  const browserSession = (session: any) => session ? { access_token: session.access_token, token_type: session.token_type, expires_in: session.expires_in, expires_at: session.expires_at, user: session.user, refresh_token: "server-managed-http-only" } : {};
  try {
    if (action === "logout") { await sb.auth.signOut(); return send({}); }
    if (action === "login") {
      if (typeof p.email !== "string" || typeof p.password !== "string") return fail(400, "Invalid credentials");
      const { data, error } = await sb.auth.signInWithPassword({ email: p.email, password: p.password });
      if (error) return send({ error: "invalid_credentials", msg: "Invalid NIC or password" }, 400);
      return send(browserSession(data.session));
    }
    if (action === "signup") {
      if (typeof p.email !== "string") return fail(400, "Invalid signup");
      // Administrator account creation must not replace the creator's cookie session.
      const { data: actor } = await sb.auth.getUser();
      let client: SupabaseClient<any> = sb;
      if (actor.user) {
        const { data: profile, error } = await sb.from("profiles").select("role").eq("id", actor.user.id).single();
        if (error || !["admin", "superadmin"].includes(profile?.role)) return fail(403, "Sign out before registering");
        client = createIsolatedClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: ws as never } });
      } else if (p.data?.registration_source !== "public-member-v2") return fail(400, "Use the member registration form");
      const { data, error } = await client.auth.signUp({ email: p.email, password: p.password, options: { data: p.data ?? {} } });
      if (error) return send({ error: "signup_failed", msg: "Registration could not be completed. Contact the administrator if an account already exists." }, 400);
      return send(data.session ? browserSession(data.session) : { user: data.user });
    }
    const { data: verified, error: userError } = await sb.auth.getUser();
    if (userError || !verified.user) return send({}, action === "session" ? 200 : 401);
    if (action === "update") {
      // No user/app metadata or role updates through this credential endpoint.
      if (typeof p.password !== "string") return fail(400, "Only password updates are supported here");
      const { data, error } = await sb.auth.updateUser({ password: p.password });
      if (error) return send({ error: "update_failed", msg: "Password update failed" }, 400);
      return send(data.user);
    }
    const { data, error } = action === "refresh" ? await sb.auth.refreshSession() : await sb.auth.getSession();
    if (error) return send({}, 401);
    return send(browserSession(data.session));
  } catch { return send({ error: "auth_unavailable", msg: "Authentication temporarily unavailable" }, 503); }
}
