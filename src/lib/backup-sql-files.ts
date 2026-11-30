// Split the authenticated combined schema into exact repository SQL sources.
// These are archive artifacts only: never execute uploaded SQL in Browser Import.
export function separateBackupSqlSources(combined: string): { path: string; content: string }[] {
  const marker = /\n\n-- BEGIN BACKUP SQL SOURCE: (supabase\/[a-zA-Z0-9_./-]+\.sql)\n/g;
  const first = marker.exec(combined);
  if (!first) return [{ path: "supabase/schema.sql", content: combined }];
  const files = [{ path: "supabase/schema.sql", content: combined.slice(0, first.index) }];
  const seen = new Set(["supabase/schema.sql"]);
  let match: RegExpExecArray | null = first;
  while (match) {
    const path = match[1];
    if (seen.has(path) || path.split("/").some(part => !part || part === "." || part === "..")) throw new Error("Invalid or duplicate SQL source path");
    seen.add(path);
    const start = marker.lastIndex;
    const endTag = `\n-- END BACKUP SQL SOURCE: ${path}\n`;
    const end = combined.indexOf(endTag, start);
    if (end < 0) throw new Error("Incomplete SQL source boundary");
    files.push({ path, content: combined.slice(start, end) });
    const after = end + endTag.length;
    marker.lastIndex = after;
    match = marker.exec(combined);
    if ((match?.index ?? combined.length) !== after) throw new Error("Unexpected content outside SQL source boundaries");
  }
  return files;
}

export function buildExternalRecoveryInventory() {
  return {
    version: 1,
    automaticExecution: false,
    sourceAndSql: "Included; owner review/deployment required. Do not run combined schema plus its duplicate individual sources twice.",
    originalWorkbooks: "Included only when original_file_url/size/SHA256 exist; older uploads require original files to be uploaded again.",
    manualOnly: [
      { item: "hosting-environment", included: false, action: "Export hosting environment securely outside this app. Re-enter NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY for target; never import old keys into an unrelated project." },
      { item: "domain-dns-tls", included: false, action: "Keep registrar access, DNS zone export and hosting domain binding separately; verify target DNS/TLS." },
      { item: "supabase-provider-mfa-sessions", included: false, action: "Recover via owner/provider tools; app Auth packets are missing-password-account recovery only, never MFA/session backups." },
      { item: "unreferenced-other-buckets", included: false, action: "Use separate owner-reviewed storage export for arbitrary unreferenced buckets; app backup includes site-images and referenced files." },
      { item: "old-backup-archives-and-mega-account", included: false, action: "Keep existing backup archives separately; recursive backup nesting is intentionally excluded." },
      { item: "live-db-objects-not-in-source", included: false, action: "Take a separate provider/database backup for live-only SQL objects, extensions, grants and roles absent from canonical repository SQL." },
      { item: "provider-account-settings", included: false, action: "Saved app secrets are included. Provider MFA/recovery codes, mailbox/MEGA permissions and account validity require provider-side recovery." },
      { item: "scheduled-timer", included: "settings-and-installer-only", action: "Review target URL, install/repair timer manually and verify real execution after restore; review runtime locks and pending mail queues." },
    ],
  };
}
