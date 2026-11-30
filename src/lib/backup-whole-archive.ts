import JSZip from "jszip";
import { deriveKey } from "@/lib/backup-utils";
import { verifyBackupArchive } from "@/lib/backup-archive-security";
export const WHOLE_ARCHIVE_PATH = "FULL-BACKUP.enc";
const magic = new TextEncoder().encode("MPCS-WHOLE-ARCHIVE-V1\n");
/** Encrypt the complete inner ZIP, including registers, SQL/source and manifest. */
export async function sealBackupArchive(plainZip: Uint8Array, password: string): Promise<Blob> {
  if (!password) throw new Error("Encryption password required");
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: magic }, key, new Uint8Array(plainZip).buffer));
  const payload = new Uint8Array(magic.length + 28 + encrypted.length);
  payload.set(magic); payload.set(salt, magic.length); payload.set(iv, magic.length + 16); payload.set(encrypted, magic.length + 28);
  const outer = new JSZip(); outer.file(WHOLE_ARCHIVE_PATH, payload, { compression: "STORE" });
  return outer.generateAsync({ type: "blob", compression: "STORE" });
}
/** Legacy plain/partially encrypted ZIPs still open; no uploaded SQL is executed. */
export async function openBackupArchive(input: ArrayBuffer | Uint8Array | Blob, password = ""): Promise<JSZip> {
  const bytes = input instanceof Blob ? await input.arrayBuffer() : input;
  const outer = await JSZip.loadAsync(bytes);
  await verifyBackupArchive(outer); // path/expanded-size preflight BEFORE inflation
  const entry = outer.file(WHOLE_ARCHIVE_PATH);
  if (!entry) return outer;
  if (Object.values(outer.files).filter(file => !file.dir).length !== 1) throw new Error("Unexpected plaintext files beside encrypted whole archive");
  if (!password) throw new Error("Whole backup is encrypted. Enter the encryption password / Encryption password එක අවශ්‍යයි");
  const payload = await entry.async("uint8array");
  if (payload.length < magic.length + 28 + 16 || !magic.every((value, index) => payload[index] === value)) throw new Error("Unsupported or corrupt whole-backup envelope");
  const salt = payload.slice(magic.length, magic.length + 16), iv = payload.slice(magic.length + 16, magic.length + 28);
  const key = await deriveKey(password, salt);
  let clear: ArrayBuffer;
  try { clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: magic }, key, payload.slice(magic.length + 28)); }
  catch { throw new Error("Wrong encryption password or corrupt whole backup"); }
  const inner = await JSZip.loadAsync(clear);
  await verifyBackupArchive(inner);
  const manifest = inner.file("manifest.json");
  if (!manifest) throw new Error("Encrypted whole backup is missing its manifest");
  await verifyBackupArchive(inner, JSON.parse(await manifest.async("string")));
  return inner;
}
