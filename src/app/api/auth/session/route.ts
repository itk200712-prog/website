import { issueMemberWindow, readMemberWindow, verifiedMemberDeadline, MEMBER_WINDOW_COOKIE, MEMBER_SESSION_MS, isStaffRole } from "@/lib/member-session-window";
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
  let sb: ReturnType<typeof createServerClient>;
  try { sb = createServerClient(url, key, { realtime: { transport: ws as never }, cookies: {
    getAll: () => req.cookies.getAll(),
    setAll: (items: { name: string; value: string; options: CookieOptions }[]) => { for (const item of items) { req.cookies.set(item.name, item.value); pending.push(item); } },
  } }); } catch { return fail(503, "Authentication temporarily unavailable"); }
  const send = (data: unknown, status = 200) => {
    const res = NextResponse.json(data, { status, headers });
    for (const cookie of pending) res.cookies.set(cookie.name, cookie.value, { ...cookie.options, path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" });
    return res;
  };
  let memberExpiresAt: number | null = null;
  const windowKey = process.env.MEMBER_SESSION_SIGNING_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const windowCookie = (value: string, maxAge: number) => pending.push({name: MEMBER_WINDOW_COOKIE, value, options:{maxAge}});
  const memberWindowAllowed = async (userId: string, freshLogin = false, verifiedToken?: string) => {
    const {data: profile, error} = await sb.from("profiles").select("role").eq("id", userId).single();
    if (error || !profile?.role) throw new Error("Session role unavailable");
    if (isStaffRole(profile.role)) { windowCookie("", 0); return true; }
    if (freshLogin) {
      const now = Date.now(), deadline = verifiedMemberDeadline(verifiedToken ?? "", userId, now);
      windowCookie(issueMemberWindow(userId, windowKey, deadline - MEMBER_SESSION_MS), Math.max(1, Math.floor((deadline-now)/1000)));
      memberExpiresAt = deadline; return true;
    }
    const window = readMemberWindow(req.cookies.get(MEMBER_WINDOW_COOKIE)?.value, userId, windowKey);
    if (!window || window.expired) { windowCookie("", 0); await sb.auth.signOut({scope:"local"}); return false; }
    memberExpiresAt = window.expiresAt; return true;
  };
  // Access tokens live in browser MEMORY for Supabase REST/realtime. Real refresh
  // tokens never leave HttpOnly cookies. This mitigates persistence, not all XSS.
  const browserSession = (session: any) => { if(session && memberExpiresAt!==null && verifiedMemberDeadline(session.access_token,session.user.id)<memberExpiresAt) throw new Error("Member token deadline mismatch"); return session ? { access_token: session.access_token, token_type: session.token_type, expires_in: session.expires_in, expires_at: session.expires_at, user: session.user, refresh_token: "server-managed-http-only", member_expires_at: memberExpiresAt, server_time: Date.now() } : {}; };
  try {
    if (action === "logout") { windowCookie("", 0); await sb.auth.signOut({scope:"local"}); return send({}); }
    if (action === "login") {
      if (typeof p.email !== "string" || typeof p.password !== "string") return fail(400, "Invalid credentials");
      const { data, error } = await sb.auth.signInWithPassword({ email: p.email, password: p.password });
      if (error) return send({ error: "invalid_credentials", msg: "Invalid NIC or password" }, 400);
      if (!data.user || !await memberWindowAllowed(data.user.id, true, data.session?.access_token)) return send({member_session_expired:true},401);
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
      if (data.session && client === sb && data.user) await memberWindowAllowed(data.user.id, true, data.session?.access_token);
      return send(data.session ? browserSession(data.session) : { user: data.user });
    }
    const { data: verified, error: userError } = await sb.auth.getUser();
    if (userError || !verified.user) return send({}, action === "session" ? 200 : 401);
    if (!await memberWindowAllowed(verified.user.id)) return send({member_session_expired:true}, action === "session" ? 200 : 401);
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
