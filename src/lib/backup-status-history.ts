import type {BackupFileItem} from '@/lib/backup-file-status';
export type BackupRunAction='download'|'import'|'scheduled'|'preview';
export type BackupRunPhase='reading'|'ready'|'exported'|'restoring'|'success'|'partial'|'failed'|'cancelled';
export type BackupRunSummary={id:string;created_at:string;updated_at:string;actor:string;action:BackupRunAction;backup_name:string;phase:BackupRunPhase};
export type BackupRun=BackupRunSummary&{files:BackupFileItem[]};
export type StatusRpcClient={rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{error:unknown;data:unknown}>};
export async function saveBackupFileRun(client:StatusRpcClient,input:{id:string;action:BackupRunAction;name:string;phase:BackupRunPhase;revision:number;files:BackupFileItem[]}){
 try{const result=await client.rpc('save_backup_file_run',{p_id:input.id,p_action:input.action,p_name:input.name,p_phase:input.phase,p_revision:input.revision,p_files:input.files.map(({id,name,path,kind,state,mediaPath,expected})=>({id,name,path,kind,state,...(mediaPath?{mediaPath}:{}),...(expected?{expected}:{})}))});return !result.error&&result.data===true;}catch{return false;}
}
/** The owner's calendar is Sri Lanka time, not the viewing device's timezone. */
export function backupDayRange(day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid backup date');
 const start=new Date(day+'T00:00:00+05:30');
 if(!Number.isFinite(start.getTime())||new Date(start.getTime()+19800000).toISOString().slice(0,10)!==day)throw Error('Invalid backup date');
 return {from:start.toISOString(),until:new Date(start.getTime()+86400000).toISOString()};
}
export function backupRunLabel(run:BackupRunSummary){return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(run.created_at))+' · '+run.action+' · '+run.backup_name;}
/** Keyset pagination includes every saved run, including >100/1000 records and timestamp ties. */
export async function loadAllBackupRuns(client:StatusRpcClient,signal?:AbortSignal):Promise<BackupRunSummary[]>{
 const all:BackupRunSummary[]=[],seen=new Set<string>();let before:string|null=null,beforeId:string|null=null;
 for(;;){
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const result=await client.rpc('list_backup_file_runs',{p_before:before,p_before_id:beforeId});
  if(result.error||!Array.isArray(result.data))throw Error('Backup history list unavailable');
  const page=result.data as BackupRunSummary[];
  for(const row of page){if(!row||!/^[a-f0-9-]{36}$/i.test(row.id)||!Number.isFinite(Date.parse(row.created_at))||seen.has(row.id))throw Error('Invalid history cursor');seen.add(row.id);all.push(row);}
  if(page.length<250)break;
  const last=page[page.length-1];before=last.created_at;beforeId=last.id;
 }
 return all;
}
export function backupRunDay(run:BackupRunSummary){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(run.created_at));const get=(key:string)=>parts.find(p=>p.type===key)!.value;return `${get('year')}-${get('month')}-${get('day')}`;}

/** Operation-specific dates come from saved records, never the device calendar. */
export function backupOperationSelection(runs:BackupRunSummary[],action:BackupRunAction,day='',selected=''){
 const operations=runs.filter(run=>run.action===action);
 const days=[...new Set(operations.map(backupRunDay))].sort().reverse();
 const selectedDay=day||days[0]||'';
 const records=operations.filter(run=>backupRunDay(run)===selectedDay);
 return {operations,days,day:selectedDay,records,selected:records.some(run=>run.id===selected)?selected:records[0]?.id??''};
}
