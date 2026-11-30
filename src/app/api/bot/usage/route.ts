import {NextRequest,NextResponse} from 'next/server';
import {createHash} from 'node:crypto';
import {sameRequestOrigin} from '@/lib/same-origin';
import {ACTIVE_SECONDS,BOT_COOKIE,botSession,sealBotSession,botRest,recordBotQuestion,validUsageId} from '@/lib/bot-usage-server';
export const runtime='nodejs';export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store, private'}});
const hits=new Map<string,{at:number;count:number}>();
export async function POST(req:NextRequest){
 if(!sameRequestOrigin(req,false))return reply({ok:false},403);
 try{
 if(Number(req.headers.get('content-length')||0)>600)return reply({ok:false},413);
 const text=await req.text();if(text.length>600)return reply({ok:false},413);
 const body=JSON.parse(text);if(!['heartbeat','question','close'].includes(body.action))return reply({ok:false},400);
 let signed=req.cookies.get(BOT_COOKIE)?.value,id=botSession(signed);
 if(!id){if(body.action!=='heartbeat')return reply({ok:false},401);signed=sealBotSession();id=botSession(signed)!;}
 const bucket=createHash('sha256').update(req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown').digest('hex');
 const now=Date.now(),old=hits.get(bucket),entry=old&&now-old.at<60000?old:{at:now,count:0};if(++entry.count>90)return reply({ok:false},429);hits.set(bucket,entry);if(hits.size>5000)for(const [key,value]of hits)if(now-value.at>60000)hits.delete(key);
 let res:Response;
 if(body.action==='question'){
  if(!validUsageId(body.id)||!['si','en'].includes(body.language))return reply({ok:false},400);
  const recorded=await recordBotQuestion(req,body.id,body.language);return recorded?reply({ok:true}):reply({ok:false,reason:'usage_unavailable'},503);
 }
 if(body.action==='close')res=await botRest('bot_usage_sessions?id=eq.'+id,{method:'PATCH',body:JSON.stringify({active_until:new Date(now).toISOString()})});
 else res=await botRest('bot_usage_sessions?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({id,last_seen:new Date(now).toISOString(),active_until:new Date(now+ACTIVE_SECONDS*1000).toISOString()})});
 if(!res.ok)return reply({ok:false,reason:'usage_setup_required'},503);
 const out=reply({ok:true,activeWindowSeconds:ACTIVE_SECONDS});out.cookies.set(BOT_COOKIE,signed!,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:86400});return out;
 }catch{return reply({ok:false,reason:'usage_unavailable'},503);}
}
