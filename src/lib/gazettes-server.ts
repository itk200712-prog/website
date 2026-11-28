// Server-only consumers: never import this module from a client component.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { GAZETTE_BUCKET, GAZETTE_MAX_BYTES, GAZETTE_PUBLIC_COLUMNS, validGazetteId, validGazettePath, validPdfHeader, type Gazette, type AdminGazette } from "@/lib/gazettes";
import { requireGazetteAccess } from '@/lib/gazette-access-server';
const BASE=(process.env.NEXT_PUBLIC_SUPABASE_URL??"").replace(/\/$/,"");
const ANON=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY??"";
const SERVICE=process.env.SUPABASE_SERVICE_ROLE_KEY??"";
const COOKIE="mpcs_gazette_session";
export function gazetteJson(body: unknown,status=200) { return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store, private"}}); }
export function gazetteError(error: unknown) { return gazetteJson({ok:false,error:error instanceof GazetteHttpError ? error.message : "Gazette service ලබාගත නොහැක. Database update / server configuration පරීක්ෂා කරන්න."},error instanceof GazetteHttpError?error.status:503); }
export class GazetteHttpError extends Error { constructor(message:string,public status=400){super(message);} }
export async function gazetteRest(path:string,init:RequestInit={},publicRead=false) {
  const key=publicRead?ANON:SERVICE;
  if (!BASE||!key) throw new GazetteHttpError("Gazette service is not configured",503);
  return fetch(`${BASE}/rest/v1/${path}`,{...init,headers:{apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json",...init.headers},cache:"no-store",signal:AbortSignal.timeout(20000)});
}
export async function requireGazetteAdmin(req:NextRequest) {
  if(!BASE||!SERVICE||!ANON)throw new GazetteHttpError("Server configuration අවශ්‍යයි",503);
  const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if(!token)throw new GazetteHttpError("Sign in required",401);
  const me=await fetch(`${BASE}/auth/v1/user`,{headers:{apikey:ANON,Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!me.ok)throw new GazetteHttpError("Session expired",401);
  const user=await me.json();if(!validGazetteId(user.id))throw new GazetteHttpError("Invalid session",401);
  const result=await gazetteRest(`profiles?select=role,sections,status&id=eq.${user.id}&limit=1`);
  if(!result.ok)throw new GazetteHttpError("Role check failed",503);
  const profile=(await result.json())[0];const role=profile?.role;
  if(profile?.status!=='active')throw new GazetteHttpError("Active administrator account required",403);
  if(role!=='admin'&&role!=='superadmin')throw new GazetteHttpError("Administrator access required",403);
  if(role==='admin' && typeof profile.sections==='string' && profile.sections.trim() && !profile.sections.split(',').map((s:string)=>s.trim()).includes('gazettes'))throw new GazetteHttpError("Gazette section permission required",403);
  return {id:String(user.id),role:role as 'admin'|'superadmin'};
}
export async function getPublishedGazettes(token?:string):Promise<{items:Gazette[];available:boolean}> {
  try {
    const items:Gazette[]=[];
    for(let offset=0;offset<20000;offset+=500){
      const res=await gazetteRest(`gazettes?select=${GAZETTE_PUBLIC_COLUMNS}&published=eq.true&order=issue_date.desc,created_at.desc,id.desc&limit=500&offset=${offset}`,{headers:token?{Authorization:`Bearer ${token}`}:{ }},true);
      if(!res.ok)throw new Error('Gazettes unavailable');
      const rows=await res.json();items.push(...rows);if(rows.length<500)return {items,available:true};
    }
    throw new Error('Library exceeds safe paging limit');
  } catch { return {items:[],available:false}; }
}
export async function getGazette(id:string,publishedOnly=true):Promise<AdminGazette|null> {
  if(!validGazetteId(id))return null;
  const res=await gazetteRest(`gazettes?select=*&id=eq.${id}${publishedOnly?'&published=eq.true':''}&limit=1`);
  if(!res.ok)throw new GazetteHttpError('Gazette data unavailable',503);
  return (await res.json())[0]??null;
}
export async function getPublicGazette(id:string,token?:string):Promise<Gazette|null> {
  if(!validGazetteId(id))return null;
  const res=await gazetteRest(`gazettes?select=${GAZETTE_PUBLIC_COLUMNS}&id=eq.${id}&published=eq.true&limit=1`,{headers:token?{Authorization:`Bearer ${token}`}:{ }},true);
  if(!res.ok)throw new GazetteHttpError('Gazette library unavailable',503);
  return (await res.json())[0]??null;
}
function storageUrl(path:string) { return `${BASE}/storage/v1/object/authenticated/${GAZETTE_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`; }
function storageHeaders() { if(!BASE||!SERVICE)throw new GazetteHttpError('Storage not configured',503);return {apikey:SERVICE,Authorization:`Bearer ${SERVICE}`}; }
export async function verifyStoredGazette(id:string,path:string) {
  if(!validGazettePath(path,id))throw new GazetteHttpError('Invalid PDF path');
  const url=storageUrl(path),headers=storageHeaders();
  const head=await fetch(url,{method:'HEAD',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  const size=Number(head.headers.get('content-length'));
  if(!head.ok||!Number.isSafeInteger(size)||size<=0||size>GAZETTE_MAX_BYTES)throw new GazetteHttpError('PDF එක සොයාගත නොහැක හෝ 25 MiB සීමාව ඉක්මවයි');
  const res=await fetch(url,{headers:{...headers,Range:'bytes=0-1023'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!res.ok||!res.body)throw new GazetteHttpError('PDF verification failed');
  const reader=res.body.getReader();const first=new Uint8Array(1024);let used=0;
  try { while(used<1024){const part=await reader.read();if(part.done)break;const amount=Math.min(part.value.length,1024-used);first.set(part.value.subarray(0,amount),used);used+=amount;} } finally {await reader.cancel();}
  if(!validPdfHeader(first.subarray(0,used)))throw new GazetteHttpError('මෙය සැබෑ PDF ගොනුවක් නොවේ');
  return {size,url};
}
function mac(value:string) { return createHmac('sha256',process.env.GAZETTE_ANALYTICS_SECRET||SERVICE).update('gazette-session:'+value).digest('hex'); }
export function gazetteVisitor(req:NextRequest) {
  let value=req.cookies.get(COOKIE)?.value??'';
  const [id,signature]=value.split('.');
  const expected=id?mac(id):'';
  const valid=value.split('.').length===2&&validGazetteId(id)&&/^[a-f0-9]{64}$/.test(signature??'')&&signature.length===expected.length&&timingSafeEqual(Buffer.from(signature),Buffer.from(expected));
  if(!valid)value=`${randomUUID()}`;
  const visitor=valid?id:value;
  return {hash:mac('visitor:'+visitor),cookie:valid?null:`${visitor}.${mac(visitor)}`};
}
export async function serveGazettePdf(req:NextRequest,id:string,headOnly=false) {
  await requireGazetteAccess(req);
  const g=await getGazette(id,true);
  if(!g)throw new GazetteHttpError('Gazette not found',404);
  if(req.nextUrl.searchParams.get('download')==='1' && g?.download_enabled===false)throw new GazetteHttpError('Downloads disabled for this Gazette',403);
  if(!validGazettePath(g.storage_path,g.id))throw new GazetteHttpError('Invalid stored PDF path',503);
  const range=req.headers.get('range');
  if(range&&!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))throw new GazetteHttpError('Single byte range required',416);
  const upstream=await fetch(storageUrl(g.storage_path),{method:headOnly?'HEAD':'GET',headers:{...storageHeaders(),...(range?{Range:range}:{})},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});
  if(!upstream.ok){await upstream.body?.cancel();throw new GazetteHttpError(upstream.status===416?'Invalid byte range':'PDF එක මේ මොහොතේ ලබාගත නොහැක',upstream.status===416?416:503);}
  const download=req.nextUrl.searchParams.get('download')==='1';
  const visitor=gazetteVisitor(req);let counted=true;
  if(!headOnly) {
    try {const response=await gazetteRest('rpc/record_gazette_usage',{method:'POST',body:JSON.stringify({p_gazette_id:id,p_kind:download?'download':'view',p_visitor_hash:visitor.hash})});counted=response.ok;}catch{counted=false;}
  }
  const title=g.title.replace(/[\r\n\x00-\x1f\x7f/\\]/g,' ').slice(0,160);
  const headers=new Headers({'Content-Type':'application/pdf','Content-Disposition':`${download?'attachment':'inline'}; filename="gazette-${id}.pdf"; filename*=UTF-8''${encodeURIComponent(title+'.pdf').replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','X-Gazette-Analytics':counted?'recorded-or-deduplicated':'temporarily-unavailable'});
  for(const name of ['content-length','content-range','etag','last-modified']){const value=upstream.headers.get(name);if(value)headers.set(name,value);}
  const response=new NextResponse(headOnly?null:upstream.body,{status:upstream.status,headers});
  if(visitor.cookie&&!headOnly)response.cookies.set(COOKIE,visitor.cookie,{httpOnly:true,secure:process.env.NODE_ENV==='production'||req.nextUrl.protocol==='https:',sameSite:'lax',maxAge:30*86400,path:'/api/gazettes'});
  return response;
}
export async function gazetteAdminList() {
  const items:AdminGazette[]=[];
  for(let offset=0;offset<20000;offset+=500){const res=await gazetteRest(`gazettes?select=*&order=issue_date.desc,created_at.desc,id.desc&limit=500&offset=${offset}`);if(!res.ok)throw new GazetteHttpError('Database update අවශ්‍යයි / Gazette data unavailable',503);const rows=await res.json();items.push(...rows);if(rows.length<500)return items;}
  throw new GazetteHttpError('Too many documents; contact the administrator',503);
}

export async function getLatestGazettes():Promise<Gazette[]> { try { const res=await gazetteRest(`gazettes?select=${GAZETTE_PUBLIC_COLUMNS}&published=eq.true&order=issue_date.desc,created_at.desc,id.desc&limit=3`,{},true);return res.ok?await res.json():[]; } catch { return []; } }
