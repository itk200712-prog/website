// Pure, bounded retry metadata only. Never expose provider messages, project IDs or keys.
export function geminiRetryAfterMs(header:string|null,payload:unknown,now=Date.now()):number {
 const delays:number[]=[];
 if(header){const seconds=Number(header);const delay=Number.isFinite(seconds)&&header.trim()!==''?seconds*1000:Date.parse(header)-now;if(Number.isFinite(delay)&&delay>0)delays.push(delay);}
 const details=(payload as {error?:{details?:unknown}}|null)?.error?.details;
 if(Array.isArray(details))for(const detail of details){
  if(!detail||typeof detail!=='object')continue;
  const value=detail as Record<string,unknown>;
  if(value['@type']!=='type.googleapis.com/google.rpc.RetryInfo')continue;
  const match=typeof value.retryDelay==='string'?/^(\d+(?:\.\d+)?)s$/.exec(value.retryDelay):null;
  if(match){const delay=Number(match[1])*1000;if(Number.isFinite(delay)&&delay>0)delays.push(delay);}
 }
 return Math.min(86400000,Math.max(1000,delays.length?Math.max(...delays):60000));
}
