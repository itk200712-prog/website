import type { SupabaseClient } from '@supabase/supabase-js';

/** Exact, stable pagination: area counts must not stop at PostgREST's first 1,000 accounts. */
export async function loadRegisteredAccounts(client: Pick<SupabaseClient, 'from'>): Promise<Record<string, string | null>[]> {
  const rows: Record<string, string | null>[] = [];
  let expected: number | null = null;
  const seen = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const result = await client.from('profiles')
      .select('id,full_name,nic,phone,role,auth_email,joined_date,area', from === 0 ? { count: 'exact' } : {})
      .order('id', { ascending: true }).range(from, from + 999);
    if (result.error) throw new Error(result.error.message);
    if (from === 0) expected = result.count;
    const page = (result.data ?? []) as Record<string, string | null>[];
    for (const row of page) {
      const id = String(row.id ?? '');
      if (!id || seen.has(id)) throw new Error('Duplicate/invalid account page received. Please refresh.');
      seen.add(id);
    }
    rows.push(...page);
    if (expected !== null && rows.length > expected) throw new Error('Account list changed while loading. Please refresh.');
    if (page.length < 1000) break;
  }
  if (expected !== null && expected !== rows.length) throw new Error('Account list changed or was truncated. Please refresh before using area counts.');
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Duplicate account page received. Please refresh.');
  return rows;
}
