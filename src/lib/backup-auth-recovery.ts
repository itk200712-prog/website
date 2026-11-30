import { decryptBackupText, encryptBackupText } from '@/lib/backup-utils';
export type AuthRecoveryUser = { id: string; email: string; password_hash: string; email_confirmed: boolean; mfa_enabled: boolean; banned_until: string | null };
export type AuthRecoveryPackage = { format: 'mpcs-auth-hashes-v1'; users: AuthRecoveryUser[] };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Hashes are credentials: call only on the server, never display/log decoded data. */
export function validateAuthRecovery(value: unknown): AuthRecoveryPackage {
  const pack = value as AuthRecoveryPackage;
  if (!pack || pack.format !== 'mpcs-auth-hashes-v1' || !Array.isArray(pack.users) || pack.users.length > 100_000) throw new Error('Invalid Auth recovery package');
  const ids = new Set<string>(), emails = new Set<string>();
  for (const u of pack.users) {
    if (!u || !uuid.test(u.id) || typeof u.email !== 'string' || u.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email) || typeof u.password_hash !== 'string' || !/^\$2[aby]\$(0[4-9]|1[0-4])\$[./A-Za-z0-9]{53}$/.test(u.password_hash) || typeof u.email_confirmed !== 'boolean' || typeof u.mfa_enabled !== 'boolean' || (u.banned_until !== null && (typeof u.banned_until !== 'string' || !Number.isFinite(Date.parse(u.banned_until))))) throw new Error('Unsupported/incomplete Auth credentials; no restore was started');
    const email = u.email.toLowerCase();
    if (ids.has(u.id.toLowerCase()) || emails.has(email)) throw new Error('Duplicate Auth IDs/emails');
    if (Object.keys(u).some(k => !['id','email','password_hash','email_confirmed','mfa_enabled','banned_until'].includes(k))) throw new Error('Unexpected Auth credential fields');
    ids.add(u.id.toLowerCase()); emails.add(email);
  }
  return pack;
}
export async function sealAuthRecovery(users: AuthRecoveryUser[], password: string): Promise<string> {
  return encryptBackupText(JSON.stringify(validateAuthRecovery({ format: 'mpcs-auth-hashes-v1', users })), password);
}
export async function openAuthRecovery(envelope: string, password: string): Promise<AuthRecoveryPackage> {
  if (typeof envelope !== 'string' || envelope.length > 64 * 1024 * 1024) throw new Error('Auth recovery exceeds safety limits');
  return validateAuthRecovery(JSON.parse(await decryptBackupText(envelope, password)));
}
export type AuthAdminTransport = (path: string, init?: RequestInit) => Promise<{ status: number; data: any }>;
/** Never PUT, DELETE, or change an existing account. Preflight a chunk before creates. */
export async function restoreMissingAuthUsers(users: AuthRecoveryUser[], transport: AuthAdminTransport) {
  validateAuthRecovery({ format: 'mpcs-auth-hashes-v1', users });
  const missing: AuthRecoveryUser[] = []; let preserved = 0, created = 0;
  for (const user of users) {
    const current = await transport('/auth/v1/admin/users/' + user.id);
    if (current.status === 200) {
      const existing = current.data?.user ?? current.data;
      if (existing?.id !== user.id || String(existing.email ?? '').toLowerCase() !== user.email.toLowerCase()) throw new Error('Existing Auth identity conflicts with backup; nothing was overwritten');
      preserved++;
    } else if (current.status === 404) {
      if (user.mfa_enabled) throw new Error('MFA-enabled missing account requires separate owner-managed Auth/MFA recovery; refusing to downgrade MFA');
      missing.push(user);
    }
    else throw new Error('Auth account lookup failed; no profile import was started');
  }
  for (const user of missing) {
    const hours = user.banned_until ? Math.max(0, Math.ceil((Date.parse(user.banned_until) - Date.now()) / 3_600_000)) : 0;
    const result = await transport('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({
      id: user.id, email: user.email, password_hash: user.password_hash, email_confirm: user.email_confirmed,
      ...(hours > 0 ? { ban_duration: hours + 'h' } : {}), user_metadata: { restored_from_encrypted_backup: true },
    }) });
    const recovered = result.data?.user ?? result.data;
    if (result.status < 200 || result.status >= 300 || recovered?.id !== user.id || String(recovered.email ?? '').toLowerCase() !== user.email.toLowerCase()) throw new Error('Auth create failed or identity/email conflict; existing accounts were not overwritten. Restore may be partial; retry is safe.');
    created++;
  }
  return { created, preserved };
}
