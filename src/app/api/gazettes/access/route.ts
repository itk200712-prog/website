import { NextRequest } from 'next/server';
import { gazetteError,gazetteJson,GazetteHttpError } from '@/lib/gazettes-server';
import { gazetteAccessState,gazetteToken,gazetteUserRpc,requireSameOrigin,setGazetteSession } from '@/lib/gazette-access-server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){try{return gazetteJson({ok:true,state:await gazetteAccessState(gazetteToken(req))});}catch(e){return gazetteError(e);}}
export async function POST(req:NextRequest){try{
 requireSameOrigin(req);const text=await req.text();if(text.length>1500)throw new GazetteHttpError('Request too large',413);let body;try{body=JSON.parse(text);}catch{throw new GazetteHttpError('Invalid JSON');}
 if(!body||typeof body!=='object'||Array.isArray(body))throw new GazetteHttpError('Invalid action');
 if(body.action==='logout')return setGazetteSession(gazetteJson({ok:true}),req);
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 let state=await gazetteAccessState(token);
 if(body.action==='request'){
  if(!token||!state.active)throw new GazetteHttpError('Active sign-in required',401);
  state=await gazetteUserRpc('request_gazette_access',token,{p_email:typeof body.email==='string'?body.email:''});
  // SQL persists jobs and dispatches the background worker; SMTP never delays this response.
 }else if(body.action!=='session')throw new GazetteHttpError('Invalid action');
 return setGazetteSession(gazetteJson({ok:true,state}),req,token);
}catch(e){return gazetteError(e);}}
