// Metadata-only workflow audit using the already authenticated caller JWT.
import type {NextRequest} from 'next/server';
import {safeActivity,type ActivityMeta} from '@/lib/activity-safe';
export async function recordServerActivity(req:NextRequest,action:string,metadata:ActivityMeta={}):Promise<boolean>{
 try{
  const base=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').replace(/\/$/,''),anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const bearer=req.headers.get('authorization');if(!base||!anon||!bearer?.startsWith('Bearer '))return false;
  const event=safeActivity(action,metadata);
  const response=await fetch(base+'/rest/v1/rpc/record_admin_activity',{method:'POST',headers:{apikey:anon,Authorization:bearer,'Content-Type':'application/json'},body:JSON.stringify({p_action:event.action,p_metadata:event.metadata}),cache:'no-store',signal:AbortSignal.timeout(2500)});
  return response.ok&&(await response.json())===true;
 }catch{return false;}
}
