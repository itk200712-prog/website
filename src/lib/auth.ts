// ============================================================================
// Auth helpers — NIC-based login (Supabase Auth + synthetic email)
// email = {nic}@members.mpcs.lk  (හැඳුනුම්පත් අංකයෙන් පිවිසීම)
// ============================================================================

"use client";

import { isRegistrationArea } from "@/lib/registration-areas";
import { clearTokens, createClient, isSupabaseConfigured, storeTokens } from "@/lib/supabase/client";

export function nicToEmail(nic: string): string {
  return `${nic.trim().toLowerCase()}@members.mpcs.lk`;
}

export function encodePw(pw: string): string {
  try {
    return btoa(unescape(encodeURIComponent(pw)));
  } catch {
    return "";
  }
}

export function decodePw(enc: string): string {
  try {
    return decodeURIComponent(escape(atob(enc)));
  } catch {
    return "";
  }
}

// ============================================================================
// Validation (⑳) — NIC · Phone · Password
// ============================================================================
/** NIC එක පිරිසිදු කරයි — ඉඩ/ඉරි අයින් කර V එක ලොකු අකුර කරයි */
export function normalizeNic(raw: string): string {
  return raw.replace(/[\s-]/g, "").toUpperCase();
}

/** Phone එක පිරිසිදු කරයි — ඉඩ/ඉරි අයින් කරයි (+ එක එහෙම්මයි) */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}

/** Search කොටුවට ගහලා තියෙන්නේ NIC එකක් වගේ දෙයක්ද? (නමක්/සාමාජික අංකයක් නෙවෙයි) */
export function looksLikeNicAttempt(raw: string): boolean {
  const v = normalizeNic(raw);
  return /^\d+V?$/.test(v) && v.length >= 9;
}

/** NIC: ඉලක්කම් 12 හෝ ඉලක්කම් 9 + v/V */
export function validateNic(raw: string): string | null {
  const v = normalizeNic(raw);
  if (!v) return "NIC අංකය ඇතුළත් කරන්න / NIC is required";
  if (/^\d{12}$/.test(v)) return null;
  if (/^\d{9}V$/.test(v)) return null;
  return "NIC අංකය වැරදියි — ඉලක්කම් 12ක් හෝ ඉලක්කම් 9ක් + v/V (උදා: 123456789012 / 123456789V)";
}

/** Phone: 0 + ඉලක්කම් 9 (මුළු 10) හෝ +94 + ඉලක්කම් 9 */
export function validatePhone(raw: string): string | null {
  const v = normalizePhone(raw);
  if (!v) return "දුරකථන අංකය ඇතුළත් කරන්න / Phone is required";
  if (/^0\d{9}$/.test(v)) return null;
  if (/^\+94\d{9}$/.test(v)) return null;
  if (/^94\d{9}$/.test(v)) return null;
  return "දුරකථන අංකය වැරදියි — 0 සමඟ ඉලක්කම් 10ක් (උදා: 0771234567) හෝ +94 සමඟ ඉලක්කම් 9ක් (උදා: +94771234567)";
}

/** දුර්වල මුරපද — 123456, 111111, 654321, 11112222 වගේ */
export function validatePassword(pw: string): string | null {
  if (!pw) return "මුරපදය ඇතුළත් කරන්න / Password is required";
  if (pw.length < 6) return "මුරපදය අවම අකුරු 6ක් විය යුතුය";
  if (/^(\d)\1+$/.test(pw)) return "මේ මුරපදය දුර්වලයි — එකම ඉලක්කම් නැවත නැවත භාවිතා කර ඇත";
  // ඉලක්කම් පමණක් නම්: අනුක්‍රමික (123456/654321) හෝ පුනරාවර්තන (11112222) බැ
  if (/^\d+$/.test(pw)) {
    const seq = "0123456789876543210";
    if (seq.includes(pw)) return "මේ මුරපදය දුර්වලයි — අනුක්‍රමික ඉලක්කම් භාවිතා කර ඇත";
    const uniq = new Set(pw.split("")).size;
    if (uniq <= 2) return "මේ මුරපදය දුර්වලයි — ඉලක්කම් 2කට වඩා වැඩි විය යුතුය";
    const half = pw.slice(0, Math.floor(pw.length / 2));
    if (pw.startsWith(half + half)) return "මේ මුරපදය දුර්වලයි — එකම කොටස නැවත නැවත භාවිතා කර ඇත";
  }
  const common = ["password", "qwerty", "abc123", "admin123", "iloveyou", "123456789", "888888", "666666", "777777", "000000"];
  if (common.includes(pw.toLowerCase())) return "මේ මුරපදය ඉතා පොදුයි — වෙනත් මුරපදයක් තෝරන්න";
  return null;
}

export async function registerMember(input: {
  full_name: string;
  nic: string;
  phone: string;
  password: string;
  area: string;
  notification_email: string;
}, client?: ReturnType<typeof createClient>): Promise<{ error: string | null; confirmationRequired?: boolean }> {
  if (!isRegistrationArea(input.area)) return { error: "ඔබගේ ප්‍රදේශය තෝරන්න / Please select your Area" };
  const nicError = validateNic(input.nic), phoneError = validatePhone(input.phone), passwordError = validatePassword(input.password);
  if (nicError || phoneError || passwordError) return { error: nicError || phoneError || passwordError };
  const notificationEmail = (input.notification_email ?? '').trim().toLowerCase();
  if (!notificationEmail) return { error: "Email ලිපිනය අනිවාර්යයි / Email address is required" };
  if (notificationEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notificationEmail) || notificationEmail.endsWith('@members.mpcs.lk')) return { error: "වලංගු email ලිපිනයක් දෙන්න / Enter a real email address" };
  const fullName = input.full_name.trim();
  if (!fullName || fullName.length > 180) return { error: "සම්පූර්ණ නම ඇතුළත් කරන්න / Enter your full name (maximum 180 characters)" };
  if (!client && !isSupabaseConfigured()) return { error: "Supabase වින්‍යාස වී නොමැත (.env.local)" };
  try {
    const sb = client ?? createClient();
    // Never create an auth-only account on an un-migrated deployment.
    const ready = await sb.rpc("member_registration_ready");
    if (ready.error || ready.data !== true) return { error: "Area registration setup අවශ්‍යයි — administrator විසින් latest signup-area SQL update එක run කළ යුතුයි. / Area registration setup is not installed. Please contact the administrator." };
    const emailReady = await sb.rpc("member_registration_email_required_ready");
    if (emailReady.error || emailReady.data !== true) return { error: "අනිවාර්ය Email ලියාපදිංචි SQL update අවශ්‍යයි / Please ask the administrator to install the latest canonical registration SQL before registering." };
    const nic = normalizeNic(input.nic), phone = normalizePhone(input.phone);
    const email = nicToEmail(nic);
    const { data, error } = await sb.auth.signUp({
      email, password: input.password,
      options: { data: { registration_source: "public-member-v2", full_name: fullName, nic, phone, area: input.area, notification_email: notificationEmail } },
    });
    if (error) return { error: error.message };
    const uid = data.user?.id;
    // Supabase can return a deliberately obfuscated user for an existing email.
    if (!uid || data.user?.identities?.length === 0) return { error: "ගිණුම තහවුරු කළ නොහැක — ගිණුමක් තිබේ නම් Sign in භාවිත කරන්න. / Account could not be created; if already registered, please sign in." };
    // SQL trigger has already saved the member profile + area atomically with
    // the new auth user. Only authenticated sessions can save the legacy local
    // password-display/recovery field; never put it in user metadata.
    if (data.session) {
      const saved = await sb.from("profiles").update({ password_display: encodePw(input.password) }).eq("id", uid).select("id,area").single();
      if (saved.error || saved.data?.area !== input.area) return { error: "ගිණුම සෑදී ඇත, නමුත් profile verification අසාර්ථකයි. නැවත signup නොකර administrator අමතන්න. / Account created, but profile verification failed. Please contact the administrator instead of signing up again." };
      storeTokens(data.session);
    }
    return { error: null, confirmationRequired: !data.session };
  } catch {
    return { error: "ලියාපදිංචිය තහවුරු කළ නොහැක. නැවත උත්සාහ කිරීමට පෙර Sign in පරීක්ෂා කරන්න. / Registration could not be confirmed. Please check sign-in before retrying." };
  }
}

type SbClient = ReturnType<typeof createClient>;

/** Login වුණු කෙනාගේ role එක profiles එකෙන් (හැම වෙලාවෙම ඇත්ත role එක) */
async function roleOf(sb: SbClient, uid: string): Promise<string> {
  try {
    const { data } = await sb.from("profiles").select("role").eq("id", uid).maybeSingle();
    const role = (data as { role?: string } | null)?.role;
    return role || "member";
  } catch {
    return "member";
  }
}

/**
 * NIC එකට අදාළ "ඇත්ත" auth email එක.
 * Backup restore / admin එකෙන් NIC edit කිරීම වගේ අවස්ථාවල auth email එක
 * NIC එකෙන් හදන email එකට වෙනස් වෙන්න පුළුවන් — එතකොට login එක fail වෙනවා.
 * මේක `public.login_email_for_nic()` RPC (SECURITY DEFINER, @members.mpcs.lk පමණයි) එකෙන් ගන්නවා.
 * SQL function එක තාම run කරලා නැත්නම් නිකම් හිස් අගයක් එනවා (login එක නවත්තන්නේ නෑ).
 */
async function emailForNic(sb: SbClient, nic: string): Promise<string> {
  try {
    const { data } = await sb.rpc("login_email_for_nic", { p_nic: nic });
    const value = typeof data === "string" ? data.trim().toLowerCase() : "";
    return value.includes("@") ? value : "";
  } catch {
    return "";
  }
}

const CONFIRM_MSG =
  "Email confirm වී නැත — Supabase හි \"Confirm email\" OFF කරලා admin ට කියන්න";

export async function loginWithNic(
  nic: string,
  password: string
): Promise<{ error: string | null; role?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase වින්‍යාස වී නොමැත (.env.local)" };
  const sb = createClient();
  // ✅ NIC field එකේ email එකක් දැම්මත් වැඩ (පරණ accounts වලට safety net)
  const raw = nic.trim();
  const candidates: string[] = [];
  const push = (value: string) => {
    const email = value.trim().toLowerCase();
    if (email && email.includes("@") && !candidates.includes(email)) candidates.push(email);
  };
  // ① සාමාන්‍ය තත්ත්වය — NIC → {nic}@members.mpcs.lk
  push(raw.includes("@") ? raw : nicToEmail(raw));
  // ② seed කරන ලද superadmin account එක
  if (raw.toLowerCase() === "superadmin") push("superadmin@mpcs.lk");
  // ③ profile එකේ ඇත්ත auth_email එක (NIC edit / backup restore වලින් වෙනස් වෙලා නම්)
  if (!raw.includes("@")) push(await emailForNic(sb, raw));

  for (const email of candidates) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (!error) {
      storeTokens(data.session); // ✅ localStorage එකට token
      const uid = data.user?.id ?? "";
      return { error: null, role: uid ? await roleOf(sb, uid) : "member" };
    }
    if (/email not confirmed/i.test(error.message || "")) return { error: CONFIRM_MSG };
  }
  return { error: "Invalid NIC or password" };
}

/**
 * ✅ සම්පූර්ණ logout — Supabase session + localStorage tokens එකම වරට ඉවත් කර
 * අනිත් open tabs වලටත් signal එකක් යවයි. Admin panel / site / dashboard
 * හැම තැනකින්ම මේකම භාවිතා කරන්න.
 */
export async function logout(redirectTo?: string): Promise<void> {
  // Expire the HttpOnly Gazette bridge on every site/admin logout, not only on the Gazette page.
  if (typeof window !== "undefined") {
    await fetch('/api/gazettes/access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }), signal: AbortSignal.timeout(5000) }).catch(() => undefined);
  }
  try {
    if (isSupabaseConfigured()) await createClient().auth.signOut();
  } catch {
    /* ignore */
  }
  clearTokens();
  if (typeof window !== "undefined") {
    try {
      // storage event → වෙනත් tabs වල header එකත් logged-out වේ
      localStorage.setItem("mpcs_logged_out_at", String(Date.now()));
    } catch {
      /* ignore */
    }
    if (redirectTo !== undefined) window.location.href = redirectTo;
  }
}
