import {recordServerActivity} from '@/lib/activity-server';
import { NextRequest } from 'next/server';
import { saveGazette } from '@/lib/gazettes-admin-server';
import { gazetteError, gazetteJson, gazetteRest, requireGazetteAdmin, GazetteHttpError } from '@/lib/gazettes-server';
import { validGazetteId } from '@/lib/gazettes';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};
export async function PATCH(req:NextRequest,ctx:Context){const {id}=await ctx.params;if(!validGazetteId(id))return gazetteJson({ok:false,error:'Invalid ID'},400);return saveGazette(req,id);}
export async function DELETE(req:NextRequest,ctx:Context){try{
 const user=await requireGazetteAdmin(req);if(user.role!=='superadmin')throw new GazetteHttpError('Delete කළ හැක්කේ superadmin ට පමණයි',403);
 const {id}=await ctx.params;if(!validGazetteId(id))throw new GazetteHttpError('Invalid ID');
 const res=await gazetteRest(`gazettes?id=eq.${id}`,{method:'DELETE',headers:{Prefer:'return=representation'}});
 if(!res.ok)throw new GazetteHttpError('Delete failed',503);const rows=await res.json();if(!rows.length)throw new GazetteHttpError('Gazette not found',404);
 // Keep the private original as a recovery copy; removing the DB record immediately revokes public access.
 const auditRecorded=await recordServerActivity(req,"GAZETTE_DELETE",{rows:rows.length});
 return gazetteJson({ok:true,auditRecorded});
}catch(e){return gazetteError(e);}}
