import {recordServerActivity} from '@/lib/activity-server';
import { NextRequest } from 'next/server';
import { gazetteError,gazetteJson,gazetteRest,requireGazetteAdmin,GazetteHttpError } from '@/lib/gazettes-server';
import { requireSameOrigin } from '@/lib/gazette-access-server';
import { validGazetteId } from '@/lib/gazettes';
import { flushGazetteAccessMail } from '@/lib/gazette-access-mail';
export const maxDuration=300;export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){try{
 await requireGazetteAdmin(req);
 const page=Math.max(0,Math.min(100000,Math.floor(Number(req.nextUrl.searchParams.get('page'))||0)));
 const [settings,rows,mail,worker]=await Promise.all([gazetteRest('system_settings?select=key,value&key=eq.gazette_access_required'),gazetteRest(`gazette_access_requests?select=*,profiles(full_name)&order=requested_at.desc,user_id&limit=50&offset=${page*50}`,{headers:{Prefer:'count=exact'}}),gazetteRest('gazette_access_mail?select=id,event,audience,sent_at,attempts,last_error&sent_at=is.null&cancelled_at=is.null&order=created_at.desc&limit=20'),gazetteRest('rpc/gazette_access_worker_status',{method:'POST',body:'{}'})]);
 if(!settings.ok||!rows.ok||!mail.ok||!worker.ok)throw new GazetteHttpError('Run the latest canonical Gazette SQL update',503);
 const config=await settings.json();return gazetteJson({ok:true,required:config[0]?.value!=='0',items:await rows.json(),total:Number(rows.headers.get('content-range')?.split('/')[1]??0),pendingMail:await mail.json(),worker:await worker.json()});
 }catch(e){return gazetteError(e);}}
export async function POST(req:NextRequest){try{
 await requireGazetteAdmin(req);requireSameOrigin(req);const text=await req.text();if(text.length>1500)throw new GazetteHttpError('Request too large',413);let body;try{body=JSON.parse(text);}catch{throw new GazetteHttpError('Invalid JSON');}
 if(!body||typeof body!=='object'||Array.isArray(body))throw new GazetteHttpError('Invalid action');
 if(body.action==='gate'){
  if(typeof body.required!=='boolean')throw new GazetteHttpError('Invalid setting');
  const res=await gazetteRest('system_settings',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({key:'gazette_access_required',value:body.required?'1':'0'})});if(!res.ok)throw new GazetteHttpError('Setting save failed',503);
 }else if(body.action==='revoke'||body.action==='restore'){
  if(!validGazetteId(body.user_id))throw new GazetteHttpError('Invalid member');
  const res=await gazetteRest('rpc/manage_gazette_access',{method:'POST',body:JSON.stringify({p_user:body.user_id,p_restore:body.action==='restore'})});if(!res.ok)throw new GazetteHttpError('Access update failed',503);if(await res.json()!==true)throw new GazetteHttpError('Request not found',404);
 }else if(body.action==='retry-mail'){const result=await flushGazetteAccessMail();const auditRecorded=await recordServerActivity(req,'GAZETTE_MAIL_RETRY');return gazetteJson({ok:true,...result,auditRecorded});}
 else throw new GazetteHttpError('Invalid action');
 const auditRecorded=await recordServerActivity(req,'GAZETTE_ACCESS_'+body.action.toUpperCase());
 return gazetteJson({ok:true,auditRecorded});
 }catch(e){return gazetteError(e);}}
