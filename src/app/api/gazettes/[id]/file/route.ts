import { NextRequest } from 'next/server';
import { gazetteError,serveGazettePdf } from '@/lib/gazettes-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
type Context={params:Promise<{id:string}>};
export async function GET(req:NextRequest,ctx:Context){try{return await serveGazettePdf(req,(await ctx.params).id);}catch(e){return gazetteError(e);}}
export async function HEAD(req:NextRequest,ctx:Context){try{return await serveGazettePdf(req,(await ctx.params).id,true);}catch(e){const res=gazetteError(e);return new Response(null,{status:res.status,headers:res.headers});}}
