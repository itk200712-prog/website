import {createHash} from 'node:crypto';
import type {MegaAccount} from './mega-accounts';
export type MegaAttempt = {accountId:string;status:'failed'|'success';reason:string};
export type MegaNode = {name:string|null;directory:boolean;size?:number;timestamp?:number;children?:MegaNode[];mkdir:(name:string)=>Promise<MegaNode>;upload:(opts:{name:string;size:number},source:Buffer)=>{complete:Promise<MegaNode>};download:(opts:object)=>AsyncIterable<Uint8Array>;delete:(permanent?:boolean)=>Promise<unknown>};
export type MegaSession={root:MegaNode;getAccountInfo:()=>Promise<{spaceUsed:number;spaceTotal:number}>;close:()=>Promise<unknown>};
export type MegaFactory=(account:MegaAccount,signal:AbortSignal)=>Promise<MegaSession>;

/** Reject even when an SDK promise does not settle after its requests are aborted. */
function abortable<T>(work:Promise<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  const aborted=()=>reject(signal.reason??Error('MEGA account timeout'));
  if(signal.aborted){work.catch(()=>undefined);aborted();return;}
  signal.addEventListener('abort',aborted,{once:true});
  work.then(resolve,reject).finally(()=>signal.removeEventListener('abort',aborted));
 });
}
async function boundedClose(close:()=>Promise<unknown>,timeoutMs:number){
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{await Promise.race([Promise.resolve().then(close),new Promise<void>(resolve=>{timer=setTimeout(resolve,timeoutMs);})]);}
 catch{/* logout/connection cleanup must never block the next account */}
 finally{clearTimeout(timer);}
}
/**
 * megajs 1.3.10 getAccountInfo's error callback continues into response.utype
 * even after a quota rejection. Use the underlying promise API so EOVERQUOTA
 * is a normal caught account failure, not an uncaught callback TypeError.
 */
export async function readMegaStorageInfo(request:()=>Promise<unknown>){
 const value=await request();
 if(!value||typeof value!=='object')throw Error('Invalid storage information');
 const {cstrg,mstrg}=value as {cstrg?:unknown;mstrg?:unknown};
 if(typeof cstrg!=='number'||typeof mstrg!=='number'||!Number.isFinite(cstrg)||!Number.isFinite(mstrg)||cstrg<0||mstrg<0)throw Error('Invalid storage information');
 return {spaceUsed:cstrg,spaceTotal:mstrg};
}
const defaultFactory:MegaFactory=async(account,signal)=>{
 const {Storage}=await import('megajs');signal.throwIfAborted();
 const abort=new AbortController();
 const storage=new Storage({email:account.email,password:account.password,keepalive:false,
  fetch:(url,init)=>fetch(url,{...init,signal:AbortSignal.any([signal,abort.signal,...(init?.signal?[init.signal]:[])])})});
 (storage as unknown as {on:(event:'error',listener:()=>void)=>unknown}).on('error',()=>{/* caller receives ready/upload/readback rejection */});
 const close=async()=>{abort.abort();await storage.close();};
 try{
  await abortable(storage.ready,signal);signal.throwIfAborted();
  return {root:storage.root as unknown as MegaNode,getAccountInfo:()=>readMegaStorageInfo(()=>storage.api.request({a:'uq',strg:1,xfer:1,pro:1} as unknown as Parameters<typeof storage.api.request>[0])),close};
 }catch(error){await boundedClose(close,1_000);throw error;}
};
function reason(error:unknown){const e=error as {code?:unknown;message?:unknown};const text=String(e?.message??'');if([-17,-24,-29,-401].includes(Number(e?.code))||/quota|over.?storage|storage_full|space|EOVERQUOTA|EGOINGOVERQUOTA|EPAYWALL/i.test(text))return 'storage_or_transfer_limit';if(/verify/i.test(text))return 'verification_failed';if(e?.code===-9||/login|password|credential|auth/i.test(text))return 'login_failed';return 'connection_or_upload_failed';}
export class MegaFailoverError extends Error{constructor(public attempts:MegaAttempt[]){super('All enabled MEGA accounts failed; no verified MEGA backup saved');}}
/** One immutable ZIP, bounded sequential attempts. No quota-driven deletions. */
export async function uploadMegaWithFailover(accounts:MegaAccount[],activeId:string|null,fileName:string,zip:Buffer,keep:number,factory:MegaFactory=defaultFactory,timing:{accountTimeoutMs?:number;closeTimeoutMs?:number}={}){
 const enabled=accounts.filter(a=>a.enabled&&a.password);if(!enabled.length)throw new MegaFailoverError([]);
 const start=Math.max(0,enabled.findIndex(a=>a.id===activeId));const ordered=[...enabled.slice(start),...enabled.slice(0,start)];
 const expected=createHash('sha256').update(zip).digest('hex');const attempts:MegaAttempt[]=[];
 const timeoutMs=Math.max(1,timing.accountTimeoutMs??90_000),closeMs=Math.max(1,timing.closeTimeoutMs??1_000);
 for(const account of ordered){
  let storage:MegaSession|undefined;
  const controller=new AbortController(),signal=controller.signal;
  const timer=setTimeout(()=>controller.abort(Error('MEGA account timeout')),timeoutMs);
  const attempt=async()=>{
   const session=await factory(account,signal);
   // A slow login can finish after its deadline; close it, never upload late.
   if(signal.aborted){await boundedClose(()=>session.close(),closeMs);signal.throwIfAborted();}
   storage=session;
   const info=await storage.getAccountInfo();signal.throwIfAborted();
   if(!Number.isFinite(info.spaceTotal)||!Number.isFinite(info.spaceUsed)||info.spaceTotal<0||info.spaceUsed<0)throw Error('Invalid storage information');
   if(info.spaceTotal-info.spaceUsed<zip.length)throw Error('storage_full');
   // Storage.ready has loaded this account's private tree, never another account's folder.
   const candidates=(storage.root.children??[]).filter(n=>n.directory&&n.name===account.folder);
   const folder=candidates.sort((a,b)=>(b.children?.length??0)-(a.children?.length??0))[0]??await storage.root.mkdir(account.folder);
   signal.throwIfAborted();
   // Reconcile an existing same-name upload rather than creating duplicates on retries.
   let uploaded=(folder.children??[]).find(n=>!n.directory&&n.name===fileName);
   if(!uploaded)uploaded=await folder.upload({name:fileName,size:zip.length},zip).complete;
   signal.throwIfAborted();
   if(uploaded.name!==fileName||uploaded.size!==zip.length)throw Error('MEGA verify failed: name/size mismatch');
   let size=0;const hash=createHash('sha256');
   for await(const chunk of uploaded.download({})){signal.throwIfAborted();size+=chunk.length;if(size>zip.length)throw Error('MEGA verify failed: oversized');hash.update(chunk);}
   signal.throwIfAborted();
   if(size!==zip.length||hash.digest('hex')!==expected)throw Error('MEGA verify failed: content hash mismatch');
   return {uploaded,folder};
  };
  try{
   const {uploaded,folder}=await abortable(attempt(),signal);
   // Success is established before optional post-success retention/cleanup.
   clearTimeout(timer);
   attempts.push({accountId:account.id,status:'success',reason:'sha256_verified'});
   const warnings:string[]=[];
   const older=(folder.children??[]).filter(n=>!n.directory&&n!==uploaded&&n.name!==fileName&&(/^(mpcs-full-backup-|database-)/).test(n.name??'')).sort((a,b)=>(b.timestamp??0)-(a.timestamp??0));
   const retained=Math.max(1,Number.isFinite(keep)?Math.floor(keep):5);
   // Retention is best effort and bounded too; no full-account deletions to make space.
   const cleanup=async()=>{for(const stale of older.slice(retained-1)){signal.throwIfAborted();try{await stale.delete(true);}catch{warnings.push('retention_cleanup_failed');}}};
   const cleanupTimer=setTimeout(()=>controller.abort(Error('MEGA cleanup timeout')),closeMs);
   try{await abortable(cleanup(),signal);}catch{warnings.push('retention_cleanup_failed');}finally{clearTimeout(cleanupTimer);}
   return {accountId:account.id,folder:account.folder,attempts,warnings:[...new Set(warnings)],sha256:expected};
  }catch(error){attempts.push({accountId:account.id,status:'failed',reason:reason(error)});}
  finally{clearTimeout(timer);controller.abort();if(storage)await boundedClose(()=>storage!.close(),closeMs);}
 }
 throw new MegaFailoverError(attempts);
}
