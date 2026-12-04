// PostgREST .or() expects no extra outer parentheses. Identity lookups are
// exact; only name searches use substring matching. Never tokenize 21/34.
export type MemberSearchPlan={kind:'identifier';value:string}|{kind:'name';terms:string[]};
export function memberSearchPlan(raw:string):MemberSearchPlan|null{
 const value=raw.normalize('NFKC').trim().replace(/\s*([/-])\s*/g,'$1');
 if(!value||value.length>256)return null;
 if(/\p{N}/u.test(value)&&/^[\p{L}\p{N}]+(?:[/-][\p{L}\p{N}]+)*$/u.test(value))return {kind:'identifier',value};
 // Malformed numbers must not silently become broad name searches.
 if(!/\p{L}/u.test(value)||/^[\d\s/.-]+[vVxX]?$/.test(value))return null;
 const terms=(value.match(/[\p{L}\p{M}\p{N}]+/gu)??[]);
 if(!terms.length||terms.length>8||terms.some(t=>t.length>64))return null;
 return {kind:'name',terms};
}
export function memberSearchFilter(raw:string):string|null{
 const plan=memberSearchPlan(raw);if(!plan)return null;
 if(plan.kind==='identifier')return `member_no.eq.${plan.value},nic.ilike.${plan.value}`;
 return plan.terms.length===1?`full_name.ilike.*${plan.terms[0]}*`:`and(${plan.terms.map(t=>`full_name.ilike.*${t}*`).join(',')})`;
}
export function memberSearchMatches(row:{member_no?:string|null;nic?:string|null;full_name?:string|null},raw:string){
 const plan=memberSearchPlan(raw);if(!plan)return false;
 if(plan.kind==='identifier')return row.member_no===plan.value||(row.nic??'').toLowerCase()===plan.value.toLowerCase();
 const name=(row.full_name??'').normalize('NFKC').toLowerCase();return plan.terms.every(t=>name.includes(t.toLowerCase()));
}
export type MemberSearchRow={id:string;member_no?:string;nic?:string;full_name?:string;address?:string;postal_address?:string;gender?:string;file_name?:string};
type MemberSearchClient={from:(table:'member_rows')=>{select:(fields:string)=>{or:(filter:string)=>{order:(field:string,options:{ascending:boolean})=>{range:(from:number,to:number)=>PromiseLike<{data:MemberSearchRow[]|null;error:unknown}>}}}}};
/** Read all matching names in stable bounded pages; never show unrelated fallback rows. */
export async function loadMemberSearch(client:MemberSearchClient,raw:string,cancelled:()=>boolean=()=>false):Promise<MemberSearchRow[]>{
 const filter=memberSearchFilter(raw);if(!filter)return [];
 const result:MemberSearchRow[]=[],seen=new Set<string>();const pageSize=250;
 for(let offset=0;;offset+=pageSize){
  if(cancelled())throw new DOMException('Aborted','AbortError');
  const page=await client.from('member_rows').select('id,member_no,full_name,nic,address,postal_address,gender,file_name').or(filter).order('id',{ascending:true}).range(offset,offset+pageSize-1);
  if(cancelled())throw new DOMException('Aborted','AbortError');
  if(page.error||!Array.isArray(page.data))throw Error('Member search unavailable');
  for(const row of page.data){if(!row.id||seen.has(row.id))throw Error('Invalid member search page');seen.add(row.id);if(memberSearchMatches(row,raw))result.push(row);}
  if(page.data.length<pageSize)return result;
 }
}
export function memberSearchRetry(si:boolean,unavailable=false){return {
 bold:si?(unavailable?'සෙවීම තාවකාලිකව ලබාගත නොහැක':'ගැළපෙන සාමාජිකයෙකු හමු නොවීය'):(unavailable?'Search temporarily unavailable':'No matching member found'),
 text:si?'කරුණාකර නම, සාමාජික අංකය හෝ හැඳුනුම්පත් අංකය පරීක්ෂා කර නැවත උත්සාහ කරන්න.':'Please check the name, member number or NIC and try again.',
 chips:[si?'නැවත උත්සාහ කරන්න':'Try again'],
};}
