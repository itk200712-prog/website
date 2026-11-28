export const GAZETTE_MAX_BYTES = 25 * 1024 * 1024;
export const GAZETTE_BUCKET = "gazettes";
export const GAZETTE_PUBLIC_COLUMNS = "id,title,description,issue_date,language,file_name,file_size,published,download_enabled,views,downloads,created_at,updated_at";
export type GazetteLanguage = "si" | "ta" | "en" | "multi";
export type Gazette = { id: string; title: string; description: string; issue_date: string; language: GazetteLanguage; file_name: string; file_size: number; published: boolean; download_enabled: boolean; views: number; downloads: number; created_at: string; updated_at: string };
export type AdminGazette = Gazette & { storage_path: string; file_url: string };
export type GazetteDailyUsage = { day: string; views: number; downloads: number };
export const gazetteLanguages: Record<GazetteLanguage,string> = { si: "සිංහල", ta: "தமிழ்", en: "English", multi: "Multilingual" };
export function validGazetteId(value: unknown): value is string { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
export function validGazettePath(path: unknown, id: string): path is string { return typeof path === "string" && validGazetteId(id) && new RegExp(`^${id}/[0-9a-f-]{36}\\.pdf$`,"i").test(path) && validGazetteId(path.split('/')[1].slice(0,-4)); }
export function gazetteSize(bytes: number) { return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1,Math.round(bytes/1000))} KB`; }
export function validPdfHeader(bytes: Uint8Array): boolean { return new TextDecoder("latin1").decode(bytes.subarray(0,1024)).includes("%PDF-"); }
export function validateGazetteInput(value: unknown): { id: string; title: string; description: string; issue_date: string; language: GazetteLanguage; storage_path: string; file_name: string; published: boolean; download_enabled: boolean } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid gazette details");
  const v = value as Record<string,unknown>;
  const title = typeof v.title === "string" ? v.title.trim() : "";
  const description = typeof v.description === "string" ? v.description.trim() : "";
  if (!validGazetteId(v.id) || !validGazettePath(v.storage_path,v.id)) throw new Error("Invalid PDF storage path");
  if (!title || title.length > 180 || description.length > 2000) throw new Error("Title අවශ්‍යයි (උපරිම 180); description උපරිම 2000");
  if (typeof v.issue_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.issue_date) || new Date(v.issue_date+"T00:00:00Z").toISOString().slice(0,10) !== v.issue_date) throw new Error("Invalid issue date");
  if (!(typeof v.language === "string" && Object.hasOwn(gazetteLanguages,v.language))) throw new Error("Invalid language");
  if (typeof v.file_name !== "string" || !v.file_name.toLowerCase().endsWith('.pdf') || v.file_name.length > 200 || /[\r\n\x00/\\]/.test(v.file_name)) throw new Error("Invalid PDF file name");
  if (typeof v.published !== "boolean") throw new Error("Invalid publish status");
  if (v.download_enabled !== undefined && typeof v.download_enabled !== 'boolean') throw new Error("Invalid download status");
  return { download_enabled: v.download_enabled !== false, id: v.id, title, description, issue_date:v.issue_date, language:v.language as GazetteLanguage, storage_path:v.storage_path, file_name:v.file_name, published:v.published };
}
export function filterGazettes(items: Gazette[], query: string, language: string, year: string): Gazette[] {
  const q=query.trim().toLocaleLowerCase();
  return items.filter(g=>(!q || `${g.title} ${g.description} ${g.file_name}`.toLocaleLowerCase().includes(q)) && (!language || g.language===language) && (!year || g.issue_date.startsWith(year)));
}
export function fillGazetteUsage(rows: GazetteDailyUsage[], now = new Date(), days=14): GazetteDailyUsage[] {
  const map=new Map(rows.map(r=>[r.day,r]));
  const end=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  return Array.from({length:days},(_,i)=>{const day=new Date(end-(days-1-i)*86400000).toISOString().slice(0,10);return map.get(day)??{day,views:0,downloads:0};});
}
