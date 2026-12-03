import {recordServerActivity} from '@/lib/activity-server';
import {NextRequest,NextResponse} from 'next/server';
import {requireBotAdmin,botRest} from '@/lib/bot-usage-server';
import {GEMINI_API_KEY_SLOTS} from '@/lib/baymax-ai';
import {sameRequestOrigin} from '@/lib/same-origin';
export const runtime='nodejs';export const dynamic='force-dynamic';
const json=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store, private'}});
export async function GET(req:NextRequest){
 let actor;try{actor=await requireBotAdmin(req);}catch{return json({ok:false,error:'Access denied'},403);}
 try{
 const [summary,keys]=await Promise.all([botRest('rpc/bot_usage_summary',{method:'POST',body:'{}'}),botRest('backup_secrets?select=key,value&key=in.('+GEMINI_API_KEY_SLOTS.join(',')+')')]);
 if(!summary.ok||!keys.ok)return json({ok:false,error:'Bot Usage SQL setup is required or telemetry is unavailable. No zero usage is claimed.'},503);
 const byKey=new Map((await keys.json()).map((r:{key:string;value:string})=>[r.key,Boolean(r.value?.trim())]));
 return json({ok:true,summary:await summary.json(),canManageKeys:actor.root,configured:Object.fromEntries(GEMINI_API_KEY_SLOTS.map((k,i)=>['key'+(i+1),Boolean(byKey.get(k))]).concat([['environment',Boolean(process.env.GEMINI_API_KEY?.trim())]]))});
 }catch{return json({ok:false,error:'Usage temporarily unavailable'},503);}
}
export async function POST(req:NextRequest){
 if(!sameRequestOrigin(req,false))return json({ok:false},403);
 try{await requireBotAdmin(req,true);}catch{return json({ok:false,error:'Root access required'},403);}
 try{
 const text=await req.text();if(text.length>5000)return json({ok:false},413);const body=JSON.parse(text);
 if(!Array.isArray(body.keys)||body.keys.length!==5||body.keys.some((v:unknown)=>typeof v!=='string'||v.length>300||/[\r\n\x00-\x1f]/.test(v as string)))return json({ok:false,error:'Invalid key slots'},400);
 if(body.clear!==undefined&&(!Array.isArray(body.clear)||body.clear.some((v:unknown)=>!Number.isInteger(v)||Number(v)<0||Number(v)>4)))return json({ok:false},400);
 const rows=GEMINI_API_KEY_SLOTS.flatMap((key,i)=>body.clear?.includes(i)?[{key,value:''}]:body.keys[i].trim()?[{key,value:body.keys[i].trim()}]:[]);
 if(rows.length){const saved=await botRest('backup_secrets?on_conflict=key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(rows)});if(!saved.ok)throw Error('save');}
 const auditRecorded=rows.length?await recordServerActivity(req,"AI_KEYS_UPDATED",{rows:rows.length}):true;
 return json({ok:true,refreshAfterSeconds:30,auditRecorded});
 }catch{return json({ok:false,error:'Key update failed. No key values are returned.'},503);}
}
