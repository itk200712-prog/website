// Use the actual incoming Host, not Next's internal 0.0.0.0/localhost bind URL.
// Browsers cannot override Host; an untrusted x-forwarded-host must not authorize a different origin.
export function sameRequestOrigin(req:{headers:Headers;nextUrl:{host:string}},allowMissing=true):boolean{
 if(req.headers.get('sec-fetch-site')==='cross-site')return false;
 const source=req.headers.get('origin')||req.headers.get('referer');
 if(!source)return allowMissing;
 try{const url=new URL(source),host=(req.headers.get('host')||req.nextUrl.host).trim().toLowerCase();return /^https?:$/.test(url.protocol)&&url.host.toLowerCase()===host;}catch{return false;}
}
