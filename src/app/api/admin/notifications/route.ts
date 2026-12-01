import {NextRequest,NextResponse} from 'next/server';
import {sameRequestOrigin} from '@/lib/same-origin';
import {normalizeAdminNotifications} from '@/lib/admin-notifications';
export const runtime='nodejs';export const dynamic='force-dynamic';
const json=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store, private'}});
// Only the caller's JWT is used. The DB verifies current active role + per-section access.
export async function GET(req:NextRequest){
 if(req.headers.get('origin')&&!sameRequestOrigin(req,false))return json({ok:false,reason:'forbidden'},403);
 const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!token)return json({ok:false,reason:'unauthorized'},401);
 const base=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').replace(/\/$/,''),anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!base||!anon)return json({ok:false,reason:'configuration_required'},503);
 try{
  const response=await fetch(base+'/rest/v1/rpc/admin_sidebar_notifications',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!response.ok)return json({ok:false,reason:[401,403].includes(response.status)?'access_denied':'notifications_unavailable'},[401,403].includes(response.status)?response.status:503);
  return json({ok:true,summary:normalizeAdminNotifications(await response.json())});
 }catch{return json({ok:false,reason:'notifications_unavailable'},503);}
}
