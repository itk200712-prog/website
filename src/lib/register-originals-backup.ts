import { storageMediaRef, mediaArchivePath } from "@/lib/backup-media";
import { MAX_REGISTER_ORIGINAL_BYTES, REGISTER_ORIGINALS_BUCKET } from "@/lib/register-originals";

/** Verify actual workbook bytes before any destructive restore, not counts alone. */
export async function verifyRegisterOriginals(rows: Record<string, unknown>[], media: {path: string; b64: string}[]) {
  const byPath = new Map(media.map(file => [file.path, file]));
  for (const row of rows) {
    if ([row.original_file_url, row.original_file_name, row.original_file_size, row.original_sha256].every(value => value == null)) continue;
    const ref = typeof row.original_file_url === "string" ? storageMediaRef(row.original_file_url) : null;
    if (!ref || ref.bucket !== REGISTER_ORIGINALS_BUCKET || typeof row.original_file_name !== "string" || !row.original_file_name ||
        !Number.isSafeInteger(row.original_file_size) || Number(row.original_file_size) <= 0 || Number(row.original_file_size) > MAX_REGISTER_ORIGINAL_BYTES ||
        typeof row.original_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(row.original_sha256)) throw new Error("Invalid original spreadsheet metadata");
    const file = byPath.get(mediaArchivePath(ref)!);
    if (!file) throw new Error("Original spreadsheet missing from backup");
    const bytes = Uint8Array.from(atob(file.b64), ch => ch.charCodeAt(0));
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
    if (bytes.length !== row.original_file_size || hash !== row.original_sha256) throw new Error("Original spreadsheet size/hash mismatch");
  }
}
