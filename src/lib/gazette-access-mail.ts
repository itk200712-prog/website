// Durable leased SMTP outbox; neither the browser timer nor a detached timeout owns delivery.
import { gazetteRest } from '@/lib/gazettes-server';
import { routeEmailsServer } from '@/lib/mail-routes-server';
import { sendMail } from '@/lib/mail-server';
import { gazetteMailContent } from '@/lib/mail-template';
type Job={id:string;user_id:string;email:string;event:'requested'|'approved';audience:'user'|'admin';lease_id:string;recipients:string[];accepted:string[]};
export async function flushGazetteAccessMail(userId?:string,limit=4){
 const claim=await gazetteRest('rpc/claim_gazette_access_mail',{method:'POST',body:JSON.stringify({p_limit:limit,p_user:userId??null})});
 if(!claim.ok)throw new Error('Gazette mail SQL update required');
 const jobs:Job[]=await claim.json();let sent=0,pending=0;
 async function processJob(job:Job){let error='',ok=false;
  try{
   let recipients=job.recipients??[];let accepted=job.accepted??[];
   if(!recipients.length){recipients=job.audience==='user'?[job.email]:await routeEmailsServer('gazette');recipients=[...new Set(recipients.map(v=>v.trim().toLowerCase()).filter(v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&!v.endsWith('@members.mpcs.lk')))];
    if(!recipients.length)throw new Error('Configure Admin → Emails → Gazette Access recipients');
    const saved=await gazetteRest(`gazette_access_mail?id=eq.${encodeURIComponent(job.id)}&lease_id=eq.${job.lease_id}&cancelled_at=is.null`,{method:'PATCH',body:JSON.stringify({recipients})});if(!saved.ok)throw new Error('Recipient snapshot save failed');
   }
   const remaining=recipients.filter(v=>!accepted.includes(v));
   if(remaining.length){const mail=await sendMail({to:remaining,...gazetteMailContent(job),messageIdSeed:'gazette:'+job.id});
    accepted=[...new Set([...accepted,...mail.results.filter(r=>r.ok).map(r=>r.to)])];
    const saved=await gazetteRest(`gazette_access_mail?id=eq.${encodeURIComponent(job.id)}&lease_id=eq.${job.lease_id}&cancelled_at=is.null`,{method:'PATCH',body:JSON.stringify({accepted})});if(!saved.ok)throw new Error('SMTP acknowledgement save failed');
    // Do not store raw SMTP responses or credentials in the database/client UI.
    if(mail.failed.length)error='SMTP not accepted; retry pending';
   }
   ok=recipients.every(v=>accepted.includes(v));
  }catch{error='SMTP/configuration unavailable; retry pending';}
  const ack=await gazetteRest('rpc/finish_gazette_access_mail',{method:'POST',body:JSON.stringify({p_id:job.id,p_lease:job.lease_id,p_sent:ok,p_error:error})});if(!ack.ok)throw new Error('Mail lease acknowledgement failed');
  if(ok)sent++;else pending++;
 }
 // Two jobs at a time; each SMTP sender also bounds recipient concurrency.
 for(let i=0;i<jobs.length;i+=2)await Promise.all(jobs.slice(i,i+2).map(processJob));
 return {sent,pending,processed:jobs.length};
}
