// Server-only absolute member login window. Never derive age from a refreshed JWT iat.
import { createHmac, timingSafeEqual } from 'node:crypto';
export const MEMBER_SESSION_MS = 6 * 60 * 60 * 1000;
export const MEMBER_WINDOW_COOKIE = 'mpcs_member_window';
export const isStaffRole = (role: unknown) => role === 'admin' || role === 'superadmin';
export function issueMemberWindow(userId: string, signingKey: string, now = Date.now()) {
  if (!signingKey) throw new Error('Session signing key unavailable');
  const payload = Buffer.from(JSON.stringify({ v: 1, uid: userId, start: now, end: now + MEMBER_SESSION_MS })).toString('base64url');
  return payload + '.' + createHmac('sha256', signingKey).update(payload).digest('base64url');
}
export function readMemberWindow(value: string | undefined, userId: string, signingKey: string, now = Date.now()): { expiresAt: number; expired: boolean } | null {
  if (!value || !signingKey || value.length > 1024) return null;
  try {
    const [payload, signature, extra] = value.split('.');
    if (extra || !payload || !signature) return null;
    const actual = Buffer.from(signature, 'base64url'), expected = createHmac('sha256', signingKey).update(payload).digest();
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const record = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (record.v !== 1 || record.uid !== userId || !Number.isSafeInteger(record.start) || !Number.isSafeInteger(record.end) || record.end - record.start !== MEMBER_SESSION_MS || record.start > now + 30000) return null;
    return { expiresAt: record.end, expired: now >= record.end };
  } catch { return null; }
}

/** Decode policy claims ONLY AFTER Auth has verified/issued this token. This is not JWT signature verification. */
export function verifiedMemberDeadline(token: string, userId: string, now = Date.now()): number {
  try {
    const parts=token.split('.');
    if(parts.length!==3 || token.length>24000) throw new Error('Invalid token');
    const claims=JSON.parse(Buffer.from(parts[1],'base64url').toString());
    const deadline=claims.mpcs_member_expires_at;
    if(claims.sub!==userId || !/^[a-f0-9-]{36}$/i.test(claims.session_id??'') || !Number.isSafeInteger(deadline) || !Number.isSafeInteger(claims.exp) || claims.exp>deadline || deadline*1000<=now || deadline*1000>now+MEMBER_SESSION_MS+30000) throw new Error('Missing or invalid policy claims');
    return deadline*1000;
  } catch { throw new Error('Member session policy is not ready. Enable the canonical Auth access-token hook, then sign in again.'); }
}
