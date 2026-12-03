import {recordServerActivity} from '@/lib/activity-server';
import { NextRequest } from 'next/server';
import { gazetteError, gazetteJson, gazetteRest, requireGazetteAdmin, verifyStoredGazette, GazetteHttpError } from '@/lib/gazettes-server';
import { validateGazetteInput } from '@/lib/gazettes';
export async function saveGazette(req:NextRequest,id?:string){try{
 await requireGazetteAdmin(req);
 const text=await req.text();if(text.length>12000)throw new GazetteHttpError('Request too large',413);
 let raw;try{raw=JSON.parse(text);}catch{throw new GazetteHttpError('Invalid JSON');}
 let input;try{input=validateGazetteInput(raw);}catch(e){throw new GazetteHttpError(e instanceof Error?e.message:'Invalid gazette');}
 if(id&&input.id!==id)throw new GazetteHttpError('Document ID mismatch');
 const file=await verifyStoredGazette(input.id,input.storage_path);
 const row={...input,file_size:file.size,file_url:file.url,updated_at:new Date().toISOString()};
 const res=await gazetteRest(id?`gazettes?id=eq.${id}`:'gazettes',{method:id?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(row)});
 if(!res.ok)throw new GazetteHttpError(res.status===409?'මෙම ගැසට් එක දැනටමත් save වී ඇත. Refresh කර බලන්න.':'Gazette save අසාර්ථකයි. Database update / permissions බලන්න',res.status===409?409:503);
 const rows=await res.json();if(!rows.length)throw new GazetteHttpError('Gazette not found',404);
 const auditRecorded=await recordServerActivity(req,id?"GAZETTE_UPDATE":"GAZETTE_UPLOAD",{rows:1});
 return gazetteJson({ok:true,item:rows[0],auditRecorded},id?200:201);
}catch(e){return gazetteError(e);}}
