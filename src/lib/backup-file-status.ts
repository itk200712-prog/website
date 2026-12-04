// Private inventory: names/checksums belong only in authorized history, not public manifests/browser storage.
import {MEDIA_INDEX_PATH,mediaArchivePath,storageMediaRef} from '@/lib/backup-media';
import type {ParsedInsert} from '@/lib/backup-utils';
export type BackupFileState='ready'|'restoring'|'restored'|'failed'|'skipped'|'reference'|'partial';
export type BackupFileEvidence={bytes:number;sha256:string};
export type BackupFileItem={id:string;name:string;path:string;mediaPath?:string;expected?:BackupFileEvidence;kind:'media'|'database'|'reference';state:BackupFileState};
export type RestoreFileEvent={path:string;state:'restoring'|'restored'|'failed'};
export function originalFileNames(rows:Record<string,unknown>[]){
 const names:Record<string,string>=Object.create(null);
 for(const row of rows){const ref=typeof row.original_file_url==='string'?storageMediaRef(row.original_file_url):null;const path=ref&&mediaArchivePath(ref);if(path&&typeof row.original_file_name==='string')names[path]=row.original_file_name;}
 return names;
}
export function originalNamesFromInserts(inserts:ParsedInsert[]){return originalFileNames(inserts.filter(i=>i.table==='data_files').map(i=>Object.fromEntries(i.cols.map((c,n)=>[c,i.values[n]]))));}
function mediaPath(path:string):string|undefined{
 if(path.startsWith('media/'))return path.slice(6);
 if(path.startsWith('site-assets/public/'))return 'site-public/'+path.slice(19);
}
const basename=(s:string)=>s.split('/').at(-1)||s;
/** Archive members PLUS files embedded in database.sql; duplicates share one restore key. */
export function buildBackupFileInventory(paths:string[],mediaPaths:string[],names:Record<string,string>={}):BackupFileItem[]{
 const items:BackupFileItem[]=[],seen=new Set<string>();
 for(const path of [...paths].sort()){
  const key=mediaPath(path);if(key)seen.add(key);
  const kind=key?'media':(/(^|\/)database\.sql$/i.test(path)||(paths.length===1&&/\.sql$/i.test(path)))?'database':'reference';
  items.push({id:'archive:'+path,path,name:(Object.hasOwn(names,key??'')?names[key??'']:undefined)||basename(path),...(key?{mediaPath:key}:{}),kind,state:kind==='reference'?'reference':'ready'});
 }
 for(const path of [...new Set(mediaPaths)].sort())if(path!==MEDIA_INDEX_PATH&&!seen.has(path)){
  seen.add(path);items.push({id:'embedded:'+path,path,name:(Object.hasOwn(names,path)?names[path]:undefined)||basename(path),mediaPath:path,kind:'media',state:'ready'});
 }
 return items;
}
export function applyRestoreFileEvent(items:BackupFileItem[],event:RestoreFileEvent){return items.map(item=>item.mediaPath===event.path?{...item,state:event.state}:item);}
export function beginFileRestore(items:BackupFileItem[]){return items.map(item=>({...item,state:item.kind==='reference'?'reference' as const:'ready' as const}));}
export function finishFileRestore(items:BackupFileItem[],outcome:'success'|'partial'|'failed',databaseSelected:boolean):BackupFileItem[]{
 return items.map(item=>{
  if(item.kind==='database')return {...item,state:!databaseSelected?'skipped':outcome==='success'?'restored':outcome==='partial'?'partial':'failed'};
  if(item.kind==='media'&&(item.state==='ready'||item.state==='restoring'))return {...item,state:outcome==='failed'?'failed':'skipped'};
  return item;
 });
}
