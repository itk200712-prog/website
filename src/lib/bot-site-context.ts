// Server-only, bounded read of allowlisted PUBLIC website content. No arbitrary URLs,
// member/voter rows, profiles, secrets or private documents are read or sent to AI.
import {SITE} from './seed';
export const PUBLIC_BOT_SOURCES=[
 'business_units?select=slug,name_en,name_si,desc_en,desc_si&active=eq.true&limit=40',
 'business_services?select=business_slug,title_en,title_si,desc_en,desc_si,features_en,features_si,business_units!inner(active)&business_units.active=eq.true&active=eq.true&limit=100',
 'business_contacts?select=business_slug,name,role_en,role_si,phone,business_units!inner(active)&business_units.active=eq.true&limit=100',
 'business_branches?select=business_slug,name,manager,phone,location,business_units!inner(active)&business_units.active=eq.true&limit=100',
 'board_members?select=name_en,name_si,position_en,position_si&limit=40',
 'news?select=id,title_en,title_si,desc_en,desc_si,date&published=eq.true&limit=20',
] as const;
let cached:{at:number;rows:unknown[];available:number}|null=null;
export function contextExcerpt(question:string,rows:unknown[],available:number){
 const terms=(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)??[]).slice(0,16);
 const ranked=rows.map(row=>{const text=JSON.stringify(row).replace(/<[^>]*>/g,' ').replace(/[\x00-\x1f]/g,' ');return {text,score:terms.reduce((n,t)=>n+(text.toLowerCase().includes(t)?1:0),0)};}).sort((a,b)=>b.score-a.score);
 return JSON.stringify({source:'Current published public website records; refresh interval 30 seconds',availableSources:available,headOffice:{name:SITE.short_en,address:SITE.address_en,map:'https://maps.app.goo.gl/YTEjg9isUKuZNhjU9'},records:ranked.slice(0,12).map(r=>r.text.slice(0,900))}).slice(0,10500);
}
export async function loadPublicBotContext(question:string):Promise<string>{
 const base=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').replace(/\/$/,''),key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!base||!key)return contextExcerpt(question,[],0);
 if(!cached||Date.now()-cached.at>30000){const rows=await Promise.all(PUBLIC_BOT_SOURCES.map(async path=>{try{const res=await fetch(base+'/rest/v1/'+path,{headers:{apikey:key,Authorization:'Bearer '+key},cache:'no-store',signal:AbortSignal.timeout(2500)});if(!res.ok)return null;const value=await res.json();return Array.isArray(value)?value:null;}catch{return null;}}));cached={at:Date.now(),available:rows.filter(Boolean).length,rows:rows.flatMap(r=>r??[])};}
 return contextExcerpt(question,cached.rows,cached.available);
}
