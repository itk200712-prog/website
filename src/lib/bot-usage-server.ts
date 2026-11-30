// Server-only telemetry: no message text, names, IPs, credentials or raw API keys.
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {NextRequest} from 'next/server';
export const BOT_COOKIE='mpcs_bot_usage';
export const ACTIVE_SECONDS=75;
const secret=()=>process.env.MEMBER_SESSION_SIGNING_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY||'';
export function sealBotSession(id:string=randomUUID()){const key=secret();if(!key)throw Error('Usage configuration unavailable');return id+'.'+createHmac('sha256',key).update('bot-presence:'+id).digest('hex');}
export function botSession(value:string|undefined):string|null{try{if(!value||value.length>160)return null;const [id,mac,extra]=value.split('.');if(extra||!validUsageId(id)||!mac||mac.length!==64)return null;const expected=sealBotSession(id).split('.')[1];return timingSafeEqual(Buffer.from(mac),Buffer.from(expected))?id:null;}catch{return null;}}
export const validUsageId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id);
export async function botRest(path:string,init:RequestInit={}){
 const base=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!key)throw Error('Usage configuration unavailable');
 return fetch(base+'/rest/v1/'+path,{...init,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',...init.headers},cache:'no-store',signal:AbortSignal.timeout(1500)});
}
export async function recordBotQuestion(req:NextRequest,id:string,language:'si'|'en'){
 try{const response=await botRest('bot_usage_events?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({id,session_id:botSession(req.cookies.get(BOT_COOKIE)?.value),language})});return response.ok;}catch{return false;/* Analytics must never block an answer. */}
}
export type ProviderAttempt={request_id:string;key_slot:string;model:string;status:number;elapsed_ms:number;prompt_tokens:number|null;output_tokens:number|null;outcome:string};
export async function recordProviderAttempt(row:ProviderAttempt){try{await botRest('bot_api_attempts',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({id:randomUUID(),...row})});}catch{/* Admin readiness/coverage check exposes missing SQL, not fake zero usage. */}}
export async function requireBotAdmin(req:NextRequest,root=false){
 const base=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').replace(/\/$/,''),anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!base||!anon||!token)throw Error('Unauthorized');
 const headers={apikey:anon,Authorization:'Bearer '+token};
 const me=await fetch(base+'/auth/v1/user',{headers,cache:'no-store',signal:AbortSignal.timeout(5000)});if(!me.ok)throw Error('Unauthorized');
 const user=await me.json();if(!/^[a-f0-9-]{36}$/i.test(user.id??''))throw Error('Unauthorized');
 const res=await fetch(base+'/rest/v1/profiles?select=role,sections,status&id=eq.'+encodeURIComponent(user.id)+'&limit=1',{headers,cache:'no-store',signal:AbortSignal.timeout(5000)});if(!res.ok)throw Error('Unauthorized');
 const p=(await res.json())[0];if(!p||p.status!=='active'||!['admin','superadmin'].includes(p.role)||(root&&p.role!=='superadmin'))throw Error('Unauthorized');
 if(p.role==='admin'&&p.sections?.trim()&&!p.sections.split(',').map((s:string)=>s.trim()).includes('botusage'))throw Error('Unauthorized');
 return {root:p.role==='superadmin'};
}

export async function recordProviderAttempts(rows:ProviderAttempt[]){if(!rows.length)return;try{await botRest("bot_api_attempts",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(rows.map(row=>({id:randomUUID(),...row})))});}catch{/* Missing telemetry is reported by admin readiness, never fabricated. */}}
