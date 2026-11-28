import type JSZip from "jszip";
import { BACKUP_FORMAT_VERSION, sha256Hex, type BackupManifest } from "@/lib/backup-utils";
import { safeMediaPath } from "@/lib/backup-media";

function safeArchivePath(path: string): boolean {
  return safeMediaPath(path) && !path.includes(":");
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Validate before reading restore payloads. Hashes are integrity checks, NOT signatures. */
export async function verifyBackupArchive(zip: JSZip, input?: unknown): Promise<BackupManifest | null> {
  const entries = Object.values(zip.files);
  if (entries.length > 20_000) throw new Error("Backup archive has too many entries — import stopped");
  let expandedBytes = 0;
  for (const entry of entries) {
    // JSZip exposes central-directory sizes on loaded compressed entries. Check
    // these before inflation too, including old manifest-free ZIPs.
    const size = (entry as typeof entry & { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
    if (typeof size === "number") {
      expandedBytes += size;
      if (!Number.isSafeInteger(size) || size < 0 || size > 256 * 1024 * 1024 || expandedBytes > 1024 * 1024 * 1024) throw new Error("Backup exceeds browser import safety limits — import stopped");
    }
    const original = (entry as typeof entry & { unsafeOriginalName?: string }).unsafeOriginalName ?? entry.name;
    for (const name of [original, entry.name]) {
      const path = entry.dir ? name.replace(/\/$/, "") : name;
      if (!safeArchivePath(path)) throw new Error("Unsafe backup archive path — import stopped");
    }
  }
  // Legacy archives without a manifest remain explicitly unverified, never marked verified.
  if (input === undefined) return null;
  if (!record(input) || !Number.isSafeInteger(input.formatVersion) || Number(input.formatVersion) < 1 || Number(input.formatVersion) > BACKUP_FORMAT_VERSION || !record(input.files)) {
    throw new Error("Invalid or unsupported backup manifest — import stopped");
  }
  if (!Object.prototype.hasOwnProperty.call(input.files, "database.sql")) throw new Error("Manifest does not cover database.sql — import stopped");
  let declaredBytes = 0;
  for (const [name, info] of Object.entries(input.files)) {
    if (!safeArchivePath(name) || name === "manifest.json" || !record(info) || !Number.isSafeInteger(info.size) || Number(info.size) < 0 || typeof info.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(info.sha256)) {
      throw new Error("Invalid manifest file metadata — import stopped");
    }
    declaredBytes += Number(info.size);
    if (Number(info.size) > 256 * 1024 * 1024 || declaredBytes > 1024 * 1024 * 1024) throw new Error("Backup exceeds browser import safety limits — import stopped");
  }
  for (const entry of entries) {
    if (!entry.dir && entry.name !== "manifest.json" && !Object.prototype.hasOwnProperty.call(input.files, entry.name)) throw new Error(`Undeclared backup file: ${entry.name} — import stopped`);
    if (input.encrypted === true && !entry.dir && entry.name.startsWith("media/")) throw new Error("Encrypted backup contains plaintext uploaded media — import stopped");
  }
  for (const [name, info] of Object.entries(input.files) as [string, { size: number; sha256: string }][]) {
    const entry = zip.file(name);
    if (!entry) throw new Error(`Backup file missing: ${name}`);
    const bytes = await entry.async("uint8array");
    if (bytes.byteLength !== info.size || await sha256Hex(bytes) !== info.sha256.toLowerCase()) throw new Error(`Backup integrity check failed: ${name}`);
  }
  return input as unknown as BackupManifest;
}
