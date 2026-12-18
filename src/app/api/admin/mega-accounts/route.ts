import {createHash} from 'node:crypto';
import {NextRequest,NextResponse} from 'next/server';
import {requireBotAdmin,botRest} from '@/lib/bot-usage-server';
import {sameRequestOrigin} from '@/lib/same-origin';
import {recordServerActivity} from '@/lib/activity-server';
import {MEGA_ACCOUNTS_KEY,MEGA_STATE_KEY,readMegaAccounts,mergeMegaAccounts,accountViews} from '@/lib/mega-accounts';
export const runtime='nodejs';export const dynamic='force-dynamic';
const json=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store, private'}});
async function load(){
 const res=await botRest('backup_secrets?select=key,value&key=in.('+[MEGA_ACCOUNTS_KEY,MEGA_STATE_KEY,'mega_email','mega_password'].join(',')+')');
 if(!res.ok)throw Error('load');const rows=await res.json() as {key:string;value:string}[];
 const folderRes=await botRest('system_settings?select=value&key=eq.backup_schedule_mega_folder&limit=1');if(!folderRes.ok)throw Error('load');const folder=(await folderRes.json())[0]?.value||'MPCS Backups';
 const accounts=readMegaAccounts(rows,folder);const revision=createHash('sha256').update(JSON.stringify(accounts)).digest('hex');
 let state=null;try{const v=JSON.parse(rows.find(r=>r.key===MEGA_STATE_KEY)?.value??'null');if(v)state={activeId:accounts.some(a=>a.id===v.activeId)?v.activeId:null,at:typeof v.at==='string'?v.at:null,attempts:Array.isArray(v.attempts)?v.attempts.filter((a:{accountId:unknown})=>a&&accounts.some(account=>account.id===a.accountId)).slice(0,50).map((a:{accountId:unknown;status:unknown;reason:unknown})=>({accountId:String(a.accountId),status:a.status==='success'?'success':'failed',reason:['sha256_verified','storage_or_transfer_limit','verification_failed','login_failed','connection_or_upload_failed'].includes(String(a.reason))?String(a.reason):'unknown'})):[]};}catch{/* no raw rows returned */}
 return {accounts,revision,state};
}
export async function GET(req:NextRequest){try{await requireBotAdmin(req,true);}catch{return json({ok:false,error:'Superadmin access required'},403);}try{const s=await load();return json({ok:true,accounts:accountViews(s.accounts),revision:s.revision,state:s.state});}catch{return json({ok:false,error:'MEGA configuration unavailable'},503);}}
export async function POST(req:NextRequest){
 if(!sameRequestOrigin(req,false))return json({ok:false},403);
 try{await requireBotAdmin(req,true);}catch{return json({ok:false,error:'Superadmin access required'},403);}
 try{const text=await req.text();if(text.length>100000)return json({ok:false},413);let body;try{body=JSON.parse(text);}catch{return json({ok:false,error:'Invalid JSON'},400);}
 const current=await load();if(body.revision!==current.revision)return json({ok:false,error:'Settings changed. Reload before saving.'},409);
 let accounts;try{accounts=mergeMegaAccounts(body.accounts,current.accounts);}catch{return json({ok:false,error:'Invalid/duplicate account or missing password. Email changes require a password.'},400);}
 const res=await botRest('backup_secrets?on_conflict=key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify([{key:MEGA_ACCOUNTS_KEY,value:JSON.stringify(accounts)}])});if(!res.ok)throw Error('save');
 const auditRecorded=await recordServerActivity(req,'MEGA_ACCOUNTS_UPDATED',{rows:accounts.length});
 return json({ok:true,accounts:accountViews(accounts),revision:createHash('sha256').update(JSON.stringify(accounts)).digest('hex'),auditRecorded});
 }catch{return json({ok:false,error:'MEGA settings could not be saved; no credentials returned'},503);}
}
