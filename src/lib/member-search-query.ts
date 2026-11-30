// PostgREST .or() expects the expression WITHOUT an extra outer pair of ().
// User input is reduced to literal Unicode letter/number tokens, never syntax.
export function memberSearchFilter(raw:string):string|null {
 const terms=(raw.normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu)??[]).slice(0,8).map(t=>t.slice(0,64));
 if(!terms.length)return null;
 const group=(t:string)=>`or(full_name.ilike.*${t}*,nic.ilike.*${t}*,member_no.ilike.*${t}*)`;
 return terms.length===1?group(terms[0]).slice(3,-1):`and(${terms.map(group).join(',')})`;
}
export function memberSearchRetry(si:boolean,unavailable=false){return {
 bold:si?(unavailable?'සෙවීම තාවකාලිකව ලබාගත නොහැක':'ගැළපෙන සාමාජිකයෙකු හමු නොවීය'):(unavailable?'Search temporarily unavailable':'No matching member found'),
 text:si?'කරුණාකර නම හෝ හැඳුනුම්පත් අංකය පරීක්ෂා කර නැවත උත්සාහ කරන්න.':'Please check the name or NIC and try again.',
 chips:[si?'නැවත උත්සාහ කරන්න':'Try again'],
};}
