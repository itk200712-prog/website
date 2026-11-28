// Server-only. This cookie is an encrypted session bridge, NOT an access grant.
// Every file/metadata request rechecks the signed Supabase JWT and current DB state.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { GazetteHttpError, gazetteRest } from '@/lib/gazettes-server';
export const GAZETTE_AUTH_COOKIE='mpcs_gazette_auth';
const BASE=(process.env.NEXT_PUBLIC_SUPABASE_URL??'').replace(/\/$/,'');
const ANON=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY??'';
function key(){const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!secret)throw new GazetteHttpError('Server configuration required',503);return createHash('sha256').update('gazette-auth-v1:'+secret).digest();}
export function sealGazetteSession(token:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);cipher.setAAD(Buffer.from(GAZETTE_AUTH_COOKIE));const body=Buffer.concat([cipher.update(JSON.stringify({token,expires:Date.now()+3600000})),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url');}
export function openGazetteSession(value:string|undefined):string|undefined{try{if(!value||value.length>16000)return;const data=Buffer.from(value,'base64url');const cipher=createDecipheriv('aes-256-gcm',key(),data.subarray(0,12));cipher.setAAD(Buffer.from(GAZETTE_AUTH_COOKIE));cipher.setAuthTag(data.subarray(12,28));const payload=JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString());if(payload.expires>Date.now()&&typeof payload.token==='string')return payload.token;}catch{/* Expired or tampered: never an authenticated session. */}}
export function gazetteToken(req:NextRequest){return req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]??openGazetteSession(req.cookies.get(GAZETTE_AUTH_COOKIE)?.value);}
export function setGazetteSession(res:NextResponse,req:NextRequest,token?:string){res.cookies.set(GAZETTE_AUTH_COOKIE,token?sealGazetteSession(token):'',{httpOnly:true,secure:process.env.NODE_ENV==='production'||req.nextUrl.protocol==='https:',sameSite:'strict',path:'/',maxAge:token?3600:0});return res;}
export function requireSameOrigin(req:NextRequest){const origin=req.headers.get('origin');if(origin&&origin!==req.nextUrl.origin)throw new GazetteHttpError('Invalid origin',403);if(req.headers.get('sec-fetch-site')==='cross-site')throw new GazetteHttpError('Cross-site request blocked',403);}
export type GazetteAccessState={required:boolean;authenticated:boolean;active:boolean;allowed:boolean;status:'none'|'pending'|'approved'|'revoked';available_at:string|null;approved_at:string|null;email:string;server_now:string};
export async function gazetteUserRpc(name:string,token?:string,body:object={}){
 if(!BASE||!ANON)throw new GazetteHttpError('Gazette configuration required',503);
 const res=await fetch(`${BASE}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:ANON,Authorization:`Bearer ${token||ANON}`,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!res.ok){const data=await res.json().catch(()=>({}));throw new GazetteHttpError(res.status===401?'Session expired — sign in again':res.status===403?'Access revoked / active account required':String(data.message??'Gazette access SQL update required').slice(0,220),[400,401,403].includes(res.status)?res.status:503);}return res.json();
}
export async function gazetteAccessState(token?:string):Promise<GazetteAccessState>{
 // Validate the session against Auth, not a decoded/unverified browser token.
 if(token){const me=await fetch(`${BASE}/auth/v1/user`,{headers:{apikey:ANON,Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(10000)});if(!me.ok)throw new GazetteHttpError('Session expired — sign in again',401);}
 return gazetteUserRpc('gazette_access_state',token);
}
export async function requireGazetteAccess(req:NextRequest){const state=await gazetteAccessState(gazetteToken(req));if(!state.allowed)throw new GazetteHttpError(state.authenticated?'Gazette access required — request access and wait one minute':'Sign in and request Gazette access',state.authenticated?403:401);return state;}
export async function requireGazetteWorker(req:NextRequest){
 const res=await gazetteRest('backup_secrets?select=value&key=eq.backup_cron_secret&limit=1');if(!res.ok)throw new GazetteHttpError('Worker configuration unavailable',503);
 const secret=String((await res.json())[0]?.value??'').trim(),provided=(req.headers.get('x-backup-secret')??'').trim();
 if(secret.length<32||Buffer.byteLength(secret)!==Buffer.byteLength(provided)||!timingSafeEqual(Buffer.from(secret),Buffer.from(provided)))throw new GazetteHttpError('Unauthorized',401);
}
