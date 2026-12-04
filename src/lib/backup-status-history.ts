import type {BackupFileItem} from '@/lib/backup-file-status';
export type BackupRunAction='download'|'import'|'scheduled'|'preview';
export type BackupRunPhase='reading'|'ready'|'exported'|'restoring'|'success'|'partial'|'failed'|'cancelled';
export type BackupRunSummary={id:string;created_at:string;updated_at:string;actor:string;action:BackupRunAction;backup_name:string;phase:BackupRunPhase};
export type BackupRun=BackupRunSummary&{files:BackupFileItem[]};
export type StatusRpcClient={rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{error:unknown;data:unknown}>};
export async function saveBackupFileRun(client:StatusRpcClient,input:{id:string;action:BackupRunAction;name:string;phase:BackupRunPhase;revision:number;files:BackupFileItem[]}){
 try{const result=await client.rpc('save_backup_file_run',{p_id:input.id,p_action:input.action,p_name:input.name,p_phase:input.phase,p_revision:input.revision,p_files:input.files.map(({id,name,path,kind,state,mediaPath})=>({id,name,path,kind,state,...(mediaPath?{mediaPath}:{})}))});return !result.error&&result.data===true;}catch{return false;}
}
/** The owner's calendar is Sri Lanka time, not the viewing device's timezone. */
export function backupDayRange(day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid backup date');
 const start=new Date(day+'T00:00:00+05:30');
 if(!Number.isFinite(start.getTime())||new Date(start.getTime()+19800000).toISOString().slice(0,10)!==day)throw Error('Invalid backup date');
 return {from:start.toISOString(),until:new Date(start.getTime()+86400000).toISOString()};
}
export function backupRunLabel(run:BackupRunSummary){return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(run.created_at))+' · '+run.action+' · '+run.backup_name;}
