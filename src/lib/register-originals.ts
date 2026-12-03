// Original uploads stay private. Generated register XLSX/CSV are not substitutes.
export const REGISTER_ORIGINALS_BUCKET = "register-originals";
export const MAX_REGISTER_ORIGINAL_BYTES = 32 * 1024 * 1024;

type OriginalStorage = { storage: { from: (bucket: string) => {
  upload: (key: string, file: Blob, options: { upsert: boolean; contentType: string }) => PromiseLike<{ error: unknown }>;
  getPublicUrl: (key: string) => { data: { publicUrl: string } };
} } };

export function validateRegisterOriginalFile(file: File) {
  if (!file.size || file.size > MAX_REGISTER_ORIGINAL_BYTES || !/\.(xlsx?|xlsm|csv)$/i.test(file.name))
    throw new Error("Original spreadsheet must be XLSX/XLS/XLSM/CSV, nonempty and at most 32 MiB.");
}

export class RegisterOriginalStorageError extends Error {
 readonly setupRequired:boolean;
 constructor(error:unknown){
  const e=error as {message?:string;statusCode?:string};
  super('Original spreadsheet could not be stored privately. Check private register-originals setup/access and retry; existing register rows have not been cleared.');
  this.name='RegisterOriginalStorageError';
  this.setupRequired=/bucket.*(?:not found|does not exist)/i.test(e?.message??'');
 }
}

export async function preserveRegisterOriginal(client: OriginalStorage, file: File, kind: "member" | "voter") {
  validateRegisterOriginalFile(file);
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  const extension = file.name.split(".").at(-1)!.toLowerCase();
  const key = `${kind}/${sha256}.${extension}`;
  const storage = client.storage.from(REGISTER_ORIGINALS_BUCKET);
  // Content-addressed keys never replace unrelated uploads. Retrying is safe.
  const { error } = await storage.upload(key, new Blob([bytes], { type: file.type || "application/octet-stream" }), { upsert: true, contentType: file.type || "application/octet-stream" });
  if (error) throw new RegisterOriginalStorageError(error);
  // getPublicUrl only constructs a locator; the private bucket is NEVER public.
  const locator = new URL(storage.getPublicUrl(key).data.publicUrl);
  locator.pathname = `/storage/v1/object/authenticated/${REGISTER_ORIGINALS_BUCKET}/${key}`;
  locator.search = ""; locator.hash = "";
  return { original_file_url: locator.href, original_file_name: file.name, original_file_size: bytes.byteLength, original_sha256: sha256 };
}
