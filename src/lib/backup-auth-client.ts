import type JSZip from "jszip";
import { authedClient } from '@/lib/supabase/client';
export type AuthPacket = { ids: string[]; envelope: string };
async function credentials(cronSecret?: string): Promise<Record<string,string>> {
  if (cronSecret) return { 'x-backup-secret': cronSecret };
  const sb = await authedClient(); const { data } = await sb.auth.getSession();
  if (!data.session?.access_token) throw new Error('Sign in as root superadmin for Auth recovery');
  return { Authorization: 'Bearer ' + data.session.access_token };
}
async function request(body: unknown, baseUrl?: string, cronSecret?: string) {
  const result = await fetch((baseUrl?.replace(/\/$/, '') ?? '') + '/api/backup/auth', { method: 'POST', cache: 'no-store', headers: { ...await credentials(cronSecret), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await result.json();
  if (!result.ok) throw new Error(data?.error || 'Auth backup/recovery request failed');
  return data;
}
export async function exportAuthPackets(password: string, profileIds: string[], baseUrl?: string, cronSecret?: string): Promise<AuthPacket[]> {
  const packets: AuthPacket[] = []; let offset = 0; const seen = new Set<string>();
  for (;;) {
    const data = await request({ action: 'export', password, offset }, baseUrl, cronSecret);
    if (!Array.isArray(data.ids) || data.ids.length > 500 || data.ids.some((id: unknown) => typeof id !== 'string') || typeof data.envelope !== 'string' || !data.envelope.startsWith('MPCS-')) throw new Error('Invalid encrypted Auth export response');
    for (const id of data.ids) { if (seen.has(id)) throw new Error('Duplicate Auth export IDs'); seen.add(id); }
    packets.push({ ids: data.ids, envelope: data.envelope });
    if (data.nextOffset === null) break;
    if (data.nextOffset !== offset + 500 || data.nextOffset > 100_000) throw new Error('Invalid Auth export cursor');
    offset = data.nextOffset;
  }
  if (seen.size !== profileIds.length || profileIds.some(id => !seen.has(id))) throw new Error('Auth/profile snapshot IDs differ or changed during export. Full backup stopped; retry.');
  return packets;
}
/** Called ONLY after archive integrity/preview confirmation and before profile upserts. */
export async function restoreAuthPackets(packets: AuthPacket[], password: string, selectedIds: string[], onProgress: (message: string) => void = () => {}) {
  if (new Set(selectedIds).size !== selectedIds.length) throw new Error("Duplicate selected profile IDs; Auth restore stopped");
  const covered = new Set(packets.flatMap(packet => packet.ids));
  if (selectedIds.some(id => !covered.has(id))) throw new Error('Auth recovery does not cover selected profiles');
  const wanted = new Set(selectedIds); let created = 0, preserved = 0;
  for (const packet of packets) {
    const profileIds = packet.ids.filter(id => wanted.has(id)); if (!profileIds.length) continue;
    let offset = 0;
    for (;;) {
      onProgress(`Recovering missing Auth accounts… ${created + preserved}/${selectedIds.length}`);
      const result = await request({ action: 'restore-missing', confirm: 'RESTORE_MISSING_AUTH_ONLY', envelope: packet.envelope, password, profileIds, offset });
      if (!Number.isSafeInteger(result.created) || !Number.isSafeInteger(result.preserved) || result.created < 0 || result.preserved < 0 || result.created + result.preserved !== Math.min(20, profileIds.length - offset)) throw new Error('Incomplete Auth recovery response');
      created += result.created; preserved += result.preserved;
      if (result.nextOffset === null) break;
      if (result.nextOffset !== offset + 20 || result.nextOffset >= profileIds.length) throw new Error('Invalid Auth recovery cursor');
      offset = result.nextOffset;
    }
  }
  if (created + preserved !== selectedIds.length) throw new Error('Auth recovery count mismatch; profile import stopped');
  return { created, preserved };
}

/** Index contains IDs only; hashes remain opaque until the authorized server decrypts. */
export async function readAuthPackets(zip: JSZip): Promise<AuthPacket[]> {
  const entry = zip.file('auth/INDEX.json');
  if (!entry) {
    if (Object.keys(zip.files).some(path => path.startsWith('auth/') && !zip.files[path].dir)) throw new Error('Auth recovery index missing');
    return [];
  }
  const index = JSON.parse(await entry.async('string'));
  if (index?.format !== 'mpcs-auth-index-v1' || !Array.isArray(index.packets) || index.packets.length > 201) throw new Error('Invalid Auth recovery index');
  const seen = new Set<string>(), paths = new Set<string>(), packets: AuthPacket[] = [];
  for (const part of index.packets) {
    if (!/^auth\/ACCOUNTS-[0-9]{6}\.enc$/.test(part.path) || paths.has(part.path) || !Array.isArray(part.ids) || part.ids.length > 500 || part.ids.some((id: unknown) => typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id))) throw new Error('Invalid Auth packet index');
    paths.add(part.path);
    for (const id of part.ids) { if (seen.has(id)) throw new Error('Duplicate Auth packet ID'); seen.add(id); }
    const file = zip.file(part.path); if (!file) throw new Error('Missing encrypted Auth packet');
    const envelope = await file.async('string'); if (envelope.length > 1_000_000 || !envelope.startsWith('MPCS-ENCRYPTED-BACKUP')) throw new Error('Invalid encrypted Auth packet');
    packets.push({ ids: part.ids, envelope });
  }
  return packets;
}
