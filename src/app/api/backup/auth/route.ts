import {recordServerActivity} from '@/lib/activity-server';
import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { sameRequestOrigin } from '@/lib/same-origin';
import { openAuthRecovery, sealAuthRecovery, restoreMissingAuthUsers, type AuthRecoveryUser } from '@/lib/backup-auth-recovery';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' } });
export async function POST(req: NextRequest) {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, ''), service = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!base || !service) return json({ error: 'Server Auth backup is not configured' }, 503);
  const call = async (path: string, init: RequestInit = {}, bearer = service) => {
    const response = await fetch(base + path, { ...init, headers: { apikey: service, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    const data = await response.json().catch(() => null); return { status: response.status, data };
  };
  try {
    const secret = (req.headers.get('x-backup-secret') ?? '').trim();
    let cron = false;
    if (secret) {
      const result = await call('/rest/v1/backup_secrets?select=value&key=eq.backup_cron_secret&limit=1');
      const expected = result.status === 200 ? String(result.data?.[0]?.value ?? '') : '';
      const a = Buffer.from(secret), b = Buffer.from(expected);
      if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: 'Unauthorized' }, 401);
      cron = true;
    } else {
      if (!sameRequestOrigin(req, false)) return json({ error: 'Forbidden origin' }, 403);
      const token = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
      if (!token) return json({ error: 'Unauthorized' }, 401);
      const actor = await call('/auth/v1/user', {}, token);
      if (actor.status !== 200 || !actor.data?.id) return json({ error: 'Unauthorized' }, 401);
      if (Array.isArray(actor.data.factors) && actor.data.factors.some((factor: any) => factor.status === 'verified')) {
        let aal = ''; try { aal = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).aal; } catch { /* fail closed */ }
        if (aal !== 'aal2') return json({ error: 'Complete root-admin MFA before Auth backup/recovery' }, 403);
      }
      // Permission is evaluated by PostgreSQL using the verified caller JWT, not metadata.
      const allowed = await call('/rest/v1/rpc/is_root_admin', { method: 'POST', body: '{}' }, token);
      if (allowed.status !== 200 || allowed.data !== true) return json({ error: 'Only the original root superadmin can export/restore Auth credentials' }, 403);
      const profile = await call('/rest/v1/profiles?select=role,status&id=eq.' + encodeURIComponent(String(actor.data.id)) + '&limit=1');
      if (profile.status !== 200 || profile.data?.[0]?.role !== 'superadmin' || profile.data?.[0]?.status !== 'active') return json({ error: 'Active root-superadmin session required' }, 403);
    }
    if (Number(req.headers.get('content-length') ?? 0) > 3_000_000) return json({ error: 'Auth request too large' }, 413);
    const text = await req.text(); if (text.length > 3_000_000) return json({ error: 'Auth request too large' }, 413);
    let body: any; try { body = JSON.parse(text); } catch { return json({ error: 'Invalid request' }, 400); }
    if (!body || typeof body.password !== 'string' || !body.password || body.password.length > 1024) return json({ error: 'Encryption password required' }, 400);
    if (body.action === 'export') {
      const offset = body.offset ?? 0;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100_000 || offset % 500 !== 0) return json({ error: 'Invalid export cursor' }, 400);
      const page = await call('/rest/v1/rpc/backup_auth_hash_page', { method: 'POST', body: JSON.stringify({ page_offset: offset, page_size: 500 }) });
      if (page.status !== 200 || !Array.isArray(page.data)) return json({ error: 'Auth backup SQL setup is missing/unavailable. Run the ENCRYPTED AUTH RECOVERY SETUP block from canonical schema.sql as owner.' }, 409);
      const users: AuthRecoveryUser[] = page.data;
      const envelope = await sealAuthRecovery(users, body.password);
      return json({ envelope, ids: users.map(user => user.id), count: users.length, nextOffset: users.length === 500 ? offset + 500 : null });
    }
    if (cron) return json({ error: 'Cron credentials cannot restore accounts' }, 403);
    if (body.action !== 'restore-missing' || body.confirm !== 'RESTORE_MISSING_AUTH_ONLY') return json({ error: 'Explicit missing-only restore confirmation required' }, 400);
    const pack = await openAuthRecovery(body.envelope, body.password);
    if (pack.users.length > 500) return json({ error: 'Auth packet exceeds 500 users' }, 413);
    if (!Array.isArray(body.profileIds) || body.profileIds.length > 500 || body.profileIds.some((id: unknown) => typeof id !== 'string') || new Set(body.profileIds).size !== body.profileIds.length) return json({ error: 'Invalid selected profile IDs' }, 400);
    const ids = new Set<string>(body.profileIds), users = pack.users.filter(user => ids.has(user.id));
    if (users.length !== ids.size) return json({ error: 'Auth package does not cover every selected profile; import stopped' }, 409);
    const offset = body.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > users.length || offset % 20 !== 0) return json({ error: 'Invalid restore cursor' }, 400);
    const result = await restoreMissingAuthUsers(users.slice(offset, offset + 20), call);
    const auditRecorded=await recordServerActivity(req,"AUTH_RESTORE_MISSING",{rows:result.created});
    return json({ ...result,auditRecorded, total: users.length, nextOffset: offset + 20 < users.length ? offset + 20 : null });
  } catch {
    // No upstream error text, hashes, envelope passwords or request bodies in logs/responses.
    return json({ error: 'Auth recovery failed: invalid/unsupported credentials, wrong encryption password, identity conflict or upstream error. No existing password was overwritten. MFA-enabled missing users require separate owner-managed Auth/MFA recovery. Some new accounts may have been created; review and retry safely.' }, 409);
  }
}
