import { NextRequest } from 'next/server';
import { gazetteAdminList, gazetteError, gazetteJson, gazetteRest, requireGazetteAdmin, verifyStoredGazette, GazetteHttpError } from '@/lib/gazettes-server';
import { saveGazette } from '@/lib/gazettes-admin-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(req:NextRequest){try{const user=await requireGazetteAdmin(req);const [items,usage]=await Promise.all([gazetteAdminList(),gazetteRest('rpc/gazette_usage_summary',{method:'POST',body:'{}'})]);if(!usage.ok)throw new GazetteHttpError('Usage statistics unavailable. Gazette SQL update පරීක්ෂා කරන්න',503);return gazetteJson({ok:true,role:user.role,items,daily:await usage.json()});}catch(e){return gazetteError(e);}}
export async function POST(req:NextRequest){return saveGazette(req);}
