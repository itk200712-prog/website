import { NextRequest } from 'next/server';
import { gazetteError, gazetteJson, getGazette, requireGazetteAdmin, GazetteHttpError } from '@/lib/gazettes-server';
import { validGazettePath } from '@/lib/gazettes';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest,ctx:{params:Promise<{id:string}>}){try{
 await requireGazetteAdmin(req);const {id}=await ctx.params;const g=await getGazette(id,false);
 if(!g||!validGazettePath(g.storage_path,id))throw new GazetteHttpError('Gazette not found',404);
 const base=(process.env.NEXT_PUBLIC_SUPABASE_URL??'').replace(/\/$/,'');const key=process.env.SUPABASE_SERVICE_ROLE_KEY??'';
 const res=await fetch(`${base}/storage/v1/object/sign/gazettes/${g.storage_path}`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:300}),cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw new GazetteHttpError('Preview unavailable',503);const value=await res.json();
 const signed=value.signedURL??value.signedUrl;
 if(typeof signed!=='string'||!signed.startsWith('/object/sign/gazettes/'))throw new GazetteHttpError('Invalid storage preview',503);
 return gazetteJson({ok:true,url:`${base}/storage/v1${signed}`});
}catch(e){return gazetteError(e);}}
