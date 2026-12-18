import {createHash} from 'node:crypto';
import type {MegaAccount} from './mega-accounts';
export type MegaAttempt = {accountId:string;status:'failed'|'success';reason:string};
export type MegaNode = {name:string|null;directory:boolean;size?:number;timestamp?:number;children?:MegaNode[];mkdir:(name:string)=>Promise<MegaNode>;upload:(opts:{name:string;size:number},source:Buffer)=>{complete:Promise<MegaNode>};download:(opts:object)=>AsyncIterable<Uint8Array>;delete:(permanent?:boolean)=>Promise<unknown>};
export type MegaSession={root:MegaNode;getAccountInfo:()=>Promise<{spaceUsed:number;spaceTotal:number}>;close:()=>Promise<unknown>};
export type MegaFactory=(account:MegaAccount)=>Promise<MegaSession>;
const defaultFactory:MegaFactory=async account=>{
 const {Storage}=await import('megajs');const abort=new AbortController();
 // Covers SDK API, upload and streamed readback requests; abort hung sessions
 // rather than holding the entire invocation on an unreachable first account.
 const timeout=setTimeout(()=>abort.abort(),90_000);
 const storage=new Storage({email:account.email,password:account.password,keepalive:false,
  fetch:(url,init)=>fetch(url,{...init,signal:AbortSignal.any([abort.signal,...(init?.signal?[init.signal]:[])])})});
 (storage as unknown as {on:(event:'error',listener:()=>void)=>unknown}).on('error',()=>{/* caller receives ready/upload/readback rejection */});
 const close=async()=>{clearTimeout(timeout);abort.abort();await storage.close();};
 try{await storage.ready;return {root:storage.root as unknown as MegaNode,getAccountInfo:()=>storage.getAccountInfo(),close};}
 catch(error){await close().catch(()=>undefined);throw error;}
};
function reason(error:unknown){const e=error as {code?:unknown;message?:unknown};const text=String(e?.message??'');if(e?.code===-17||e?.code===-18||/quota|over.?storage|storage_full|space|EOVERQUOTA|EGOINGOVERQUOTA/i.test(text))return 'storage_or_transfer_limit';if(/verify/i.test(text))return 'verification_failed';if(e?.code===-9||/login|password|credential|auth/i.test(text))return 'login_failed';return 'connection_or_upload_failed';}
export class MegaFailoverError extends Error{constructor(public attempts:MegaAttempt[]){super('All enabled MEGA accounts failed; no verified MEGA backup saved');}}
/** One immutable ZIP, bounded sequential attempts. No quota-driven deletions. */
export async function uploadMegaWithFailover(accounts:MegaAccount[],activeId:string|null,fileName:string,zip:Buffer,keep:number,factory:MegaFactory=defaultFactory){
 const enabled=accounts.filter(a=>a.enabled&&a.password);if(!enabled.length)throw new MegaFailoverError([]);
 const start=Math.max(0,enabled.findIndex(a=>a.id===activeId));const ordered=[...enabled.slice(start),...enabled.slice(0,start)];
 const expected=createHash('sha256').update(zip).digest('hex');const attempts:MegaAttempt[]=[];
 for(const account of ordered){let storage:MegaSession|undefined;
 try{
 storage=await factory(account);
 const info=await storage.getAccountInfo();
 if(!Number.isFinite(info.spaceTotal)||!Number.isFinite(info.spaceUsed)||info.spaceTotal<0||info.spaceUsed<0)throw Error('Invalid storage information');
 if(info.spaceTotal-info.spaceUsed<zip.length)throw Error('storage_full');
 // Storage.ready has loaded the private file tree. Never select another account's folder.
 const candidates=(storage.root.children??[]).filter(n=>n.directory&&n.name===account.folder);
 const folder=candidates.sort((a,b)=>(b.children?.length??0)-(a.children?.length??0))[0]??await storage.root.mkdir(account.folder);
 // Reconcile an existing same-name upload rather than creating duplicates on retries.
 let uploaded=(folder.children??[]).find(n=>!n.directory&&n.name===fileName);
 if(!uploaded)uploaded=await folder.upload({name:fileName,size:zip.length},zip).complete;
 if(uploaded.name!==fileName||uploaded.size!==zip.length)throw Error('MEGA verify failed: name/size mismatch');
 let size=0;const hash=createHash('sha256');for await(const chunk of uploaded.download({})){size+=chunk.length;if(size>zip.length)throw Error('MEGA verify failed: oversized');hash.update(chunk);}
 if(size!==zip.length||hash.digest('hex')!==expected)throw Error('MEGA verify failed: content hash mismatch');
 attempts.push({accountId:account.id,status:'success',reason:'sha256_verified'});
 // Preserve the existing configured post-success retention, never to make quota space.
 const warnings:string[]=[];
 const older=(folder.children??[]).filter(n=>!n.directory&&n!==uploaded&&n.name!==fileName&&(/^(mpcs-full-backup-|database-)/).test(n.name??'')).sort((a,b)=>(b.timestamp??0)-(a.timestamp??0));
 const retained=Math.max(1,Number.isFinite(keep)?Math.floor(keep):5);
 for(const stale of older.slice(retained-1)){try{await stale.delete(true);}catch{warnings.push('retention_cleanup_failed');}}
 return {accountId:account.id,folder:account.folder,attempts,warnings:[...new Set(warnings)],sha256:expected};
 }catch(error){attempts.push({accountId:account.id,status:'failed',reason:reason(error)});}
 finally{try{await storage?.close();}catch{/* no session state escapes */}}
 }
 throw new MegaFailoverError(attempts);
}
