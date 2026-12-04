import type {BackupFileItem,BackupFileEvidence} from '@/lib/backup-file-status';
import {safeMediaPath} from '@/lib/backup-media';
import {sha256Hex} from '@/lib/backup-utils';
export type MediaEvidence=BackupFileEvidence&{path:string};
export async function describeBackupMedia(files:{path:string;b64?:string;bytes?:Uint8Array}[]):Promise<MediaEvidence[]>{
 const found=new Map<string,MediaEvidence>();
 for(const file of files){
  const bytes=file.bytes??Uint8Array.from(atob(file.b64??''),c=>c.charCodeAt(0));
  const evidence={path:file.path,bytes:bytes.byteLength,sha256:await sha256Hex(bytes)},previous=found.get(file.path);
  if(previous&&(previous.bytes!==evidence.bytes||previous.sha256!==evidence.sha256))throw Error('Conflicting backup file bytes');
  found.set(file.path,evidence);
 }
 return [...found.values()];
}
export function attachFileEvidence(items:BackupFileItem[],evidence:MediaEvidence[]){const index=new Map(evidence.map(f=>[f.path,f]));return items.map(item=>{const found=item.mediaPath&&index.get(item.mediaPath);return found?{...item,expected:{bytes:found.bytes,sha256:found.sha256}}:item;});}
export function backupStorageTarget(path:string):{bucket:string;key:string}|null{
 if(!safeMediaPath(path)||path.includes('://')||path.includes('?')||path.includes('#'))return null;
 const match=path.match(/^site-buckets\/([A-Za-z0-9._-]+)\/(.+)$/);
 if(path.startsWith('site-buckets/')&&!match)return null;
 return match?{bucket:match[1],key:match[2]}:{bucket:'site-images',key:path};
}
export type LiveFileResult={id:string;state:'match'|'mismatch'|'unavailable'|'unknown'|'reference';checkedAt:string};
type StorageReader={storage:{from:(bucket:string)=>{download:(key:string)=>PromiseLike<{data:Blob|null;error:unknown}>}}};
/** Read-only comparison: never replays restore, executes SQL or trusts yesterday's green ticks. */
export async function recheckBackupFiles(items:BackupFileItem[],client:StorageReader,opts:{signal?:AbortSignal;onResult?:(result:LiveFileResult)=>void}={}):Promise<LiveFileResult[]>{
 const results:LiveFileResult[]=[];
 for(const item of items){
  if(opts.signal?.aborted)throw new DOMException('Aborted','AbortError');
  let state:LiveFileResult['state']='unknown';
  if(item.kind==='reference')state='reference';
  else if(item.kind==='media'){
   const target=item.mediaPath&&backupStorageTarget(item.mediaPath),expected=item.expected;
   if(target&&expected&&Number.isSafeInteger(expected.bytes)&&expected.bytes>=0&&expected.bytes<=256*1024*1024&&/^[a-f0-9]{64}$/.test(expected.sha256)){
    try{const read=await client.storage.from(target.bucket).download(target.key);
     if(read.error||!read.data)state='unavailable';
     else if(read.data.size!==expected.bytes)state='mismatch';
     else state=await sha256Hex(new Uint8Array(await read.data.arrayBuffer()))===expected.sha256?'match':'mismatch';
    }catch{state='unavailable';}
   }
  }
  // Database.sql is not an object-store file; matching table counts cannot prove exact row values.
  if(opts.signal?.aborted)throw new DOMException('Aborted','AbortError');
  const result={id:item.id,state,checkedAt:new Date().toISOString()};results.push(result);opts.onResult?.(result);
 }
 return results;
}
export function savedRestoreSummary(items:BackupFileItem[]){
 const restorable=items.filter(i=>i.kind!=='reference');const restored=restorable.filter(i=>i.state==='restored').length;
 return {total:items.length,restorable:restorable.length,restored,failed:restorable.filter(i=>i.state==='failed').length,skipped:restorable.filter(i=>i.state==='skipped').length,references:items.length-restorable.length,allRecordedRestored:restorable.length>0&&restored===restorable.length};
}
