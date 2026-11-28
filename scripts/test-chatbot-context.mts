import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { replyIsSi,resetBaymaxMemory,getLiveChatHoursStatus,nextLiveChatOpenPhrase,canUseLiveChat } from '../src/lib/chatbot';
import { sameRequestOrigin } from '../src/lib/same-origin';
import { choiceNumber,resolveKnowledgeChoice,officerConfirmationChoice } from '../src/lib/chatbot-context';
import { isOfficerAvailabilityQuestion,officerAvailabilityAnswer,officerAvailabilityFollowUp } from '../src/lib/live-chat-availability';
import { buildKnowledgeIndex,searchKnowledge } from '../src/lib/knowledge';
import { SITE,SETTINGS,BUSINESSES,BOARD,RURAL_BANK_BRANCHES,NEWS,GALLERY } from '../src/lib/seed';
let passed=0;const pass=(s:string)=>{passed++;console.log('PASS '+s);};
const NativeDate=Date;const lk=(day:number,h:number,m:number)=>new NativeDate(NativeDate.UTC(2026,9,day,h,m)-330*60000);
for(const [day,h,m,open] of [[24,8,29,false],[24,8,30,true],[24,13,29,true],[24,13,30,false],[24,13,40,false],[19,8,29,false],[19,8,30,true],[19,17,29,true],[19,17,30,false],[18,10,0,false]] as const){assert.equal(getLiveChatHoursStatus(lk(day,h,m)).open,open);}
pass('Sri Lanka boundaries: Saturday 13:30 and 13:40 are closed; weekdays close exactly at 17:30, Sunday stays closed');
for(const q of ['1.30n passe officer kenek contact karanna ahakida','Saturday 1:40 PM can I contact an officer?','සෙනසුරාදා ප.ව. 1.40ට නිලධාරියෙක් සම්බන්ධ කරගන්න පුළුවන්ද?','office hours','is live chat available now?','officer kenek dan puluwanda'])assert(isOfficerAvailabilityQuestion(q),q);
for(const q of ['office phone number','rural bank loan interest','what is photosynthesis','office contact number'])assert(!isOfficerAvailabilityQuestion(q),q);
pass('Screenshot Singlish and Sinhala/English officer-time questions are recognized without hijacking phone-number/general questions');
const saturday=lk(24,13,40);
for(const q of ['1.30n passe officer kenek contact karanna ahakida','Saturday 1:40 PM can I contact an officer?','සෙනසුරාදා ප.ව. 1.40ට නිලධාරියෙක් සම්බන්ධ කරගන්න පුළුවන්ද?']){const a=officerAvailabilityAnswer(q,true,saturday);assert.equal(a.open,false);assert(a.text.includes('ලබාගත නොහැක'));assert(a.text.includes('සඳුදා'));}
pass('Screenshot regression: Saturday 1:40 PM/after 1:30 gets explicit unavailable Sinhala answer and next Monday, never callback instructions');
assert.equal(officerAvailabilityAnswer('Monday 1:40 PM officer contact?',false,saturday).open,true);
assert.equal(officerAvailabilityAnswer('Monday 1:40 AM officer contact?',false,saturday).open,false);
assert.equal(officerAvailabilityAnswer('Monday 12:30am officer available?',false,saturday).open,false);
assert.equal(officerAvailabilityAnswer('Monday 1.40 officer sambanda karanna',true,saturday).open,true);
assert.equal(officerAvailabilityAnswer('Saturday 13:40 officer available?',false,lk(19,10,0)).open,false);
assert.equal(officerAvailabilityAnswer('Monday 29:70 officer?',true,saturday).open,false);
pass('Explicit day/time, AM/PM, 24-hour format and invalid times are interpreted deterministically; Singlish sambanda is not an AM marker');
assert.equal(officerAvailabilityAnswer('before 8:30 AM Monday officer available?',false,saturday).open,false);
assert.equal(officerAvailabilityAnswer('after 5:30 PM Monday officer available?',false,saturday).open,false);
assert(officerAvailabilityAnswer('Saturday office hours',false,lk(19,10,0)).text.includes('1:30 PM'));
assert(officerAvailabilityAnswer('Sunday office hours',true,saturday).text.includes('ඉරිදා නිලධාරි සේවය වසා ඇත'));
assert.equal(officerAvailabilityAnswer(officerAvailabilityFollowUp('ehenam 1.40ta?','Saturday officer contact 1.20 PM?')!,true,saturday).open,false);
assert.equal(officerAvailabilityFollowUp('weather now','Saturday officer?'),null);
pass('Before-opening, after-closing and named-day-only questions get schedule answers rather than an invented available agent');
assert(nextLiveChatOpenPhrase(true,saturday).includes('සඳුදා'));assert(nextLiveChatOpenPhrase(false,lk(23,17,30)).includes('Saturday'));assert(canUseLiveChat('joined'));
assert(officerAvailabilityAnswer('officer available now?',false,lk(19,10,0)).text.includes('not guaranteed'));assert(officerAvailabilityAnswer('office hours',true,saturday).text.includes('රජයේ නිවාඩු'));
pass('Next-opening/weekend rollovers, joined-chat continuity and honest holiday/agent-availability caveats are retained');
for(const q of ['ahakida','passe','meka mokadda','sinhala kiyanna','1.30n passe officer kenek contact karanna ahakida'])assert(replyIsSi(q,false));
assert(replyIsSi('1',false,true));assert(replyIsSi('more details',false,true));assert(!replyIsSi('1',true,false));assert(!replyIsSi('reply in English please',true,true));
pass('Sinhala/Singlish reply language survives numeric and short follow-ups on the English site; explicit English preference remains respected');
const pending={ids:['contact-hours','biz:rural-bank','branch:wellawa'],labels:['Contact, address & hours','Rural Bank','Wellawa Branch — Rural Bank'],si:true};
for(const q of ['1','1.','option 1','අංක 1','first','one','１'])assert.deepEqual(resolveKnowledgeChoice(q,pending),{kind:'selected',id:'contact-hours',si:true});
assert.deepEqual(resolveKnowledgeChoice('3',pending),{kind:'selected',id:'branch:wellawa',si:true});assert.deepEqual(resolveKnowledgeChoice('Rural Bank',pending),{kind:'selected',id:'biz:rural-bank',si:true});
pass('Numbers/number words/full-width digits and displayed chip labels resolve exact stored IDs in the displayed order, preserving Sinhala');
for(const q of ['0','4','99'])assert.equal(resolveKnowledgeChoice(q,pending).kind,'invalid');assert.equal(resolveKnowledgeChoice('new membership question',pending).kind,'new-question');
assert.equal(officerConfirmationChoice('1'),'yes');assert.equal(officerConfirmationChoice('2'),'no');assert.equal(officerConfirmationChoice('ඔව්'),'yes');assert.equal(officerConfirmationChoice('එපා'),'no');
pass('Out-of-range choices reprompt instead of AI fallback; unrelated questions leave the menu; typed yes/no and 1/2 drive officer confirmation');
assert.deepEqual(resetBaymaxMemory({name:'Member',lastTopic:'contact-hours',replySi:true,pendingKnowledge:pending,officerConfirmation:true}),{name:'Member'});
pass('Closing/clearing chat drops pending choices, reply language and officer confirmation along with all conversation context');
const index=buildKnowledgeIndex({businesses:BUSINESSES,board:BOARD,ruralBranches:RURAL_BANK_BRANCHES,news:NEWS,gallery:GALLERY,settings:SETTINGS});
assert(index.find(e=>e.id==='gazette-access-help')?.body_si.includes('තත්පර 60'));assert(index.find(e=>e.id==='account-help')?.body_en.includes('Area'));
const contact=index.find(e=>e.id==='contact-hours')!;assert(contact.body_si.includes(SITE.phones[0]));assert(!index.find(e=>e.id==='officer-contact-process')?.body_en.includes('within a few minutes'));
assert(searchKnowledge('gazette access',index));
pass('Verified knowledge covers current registration Area/email and Gazette access/download rules; contact entries retain actual published details');

// Real PostgreSQL function boundaries, no production DB access.
const schema=readFileSync('supabase/schema.sql','utf8');const section=(name:string)=>{const a=schema.indexOf('create or replace function public.'+name+'(');const b=schema.indexOf('grant execute on function public.'+name+'(',a);return schema.slice(a,schema.indexOf(';',b)+1);};
const pg=new PGlite();try{
 await pg.exec('create role anon;create role authenticated;create role service_role;');
 for(const name of ['chat_sessions','chat_messages']){const table=schema.match(new RegExp('create table if not exists public\\.'+name+' \\([\\s\\S]*?\\n\\);'))![0];await pg.exec(table);}
 await pg.exec(section('live_officer_service_open'));await pg.exec(section('chat_identify'));await pg.exec(section('chat_send'));
 for(const [day,h,m,open] of [[24,13,29,true],[24,13,30,false],[24,13,40,false],[19,17,30,false],[18,10,0,false],[19,8,30,true]] as const){const value=(await pg.query('select public.live_officer_service_open($1::timestamptz) as open',[lk(day,h,m).toISOString()])).rows[0] as any;assert.equal(value.open,open);}
 pass('Canonical SQL schedule executes in PostgreSQL and agrees with JavaScript at Saturday/weekday/Sunday boundaries');
 await pg.exec("create or replace function public.live_officer_service_open(p_at timestamptz default now()) returns boolean language sql as $$select false$$;set role anon;");
 await assert.rejects(pg.query("select public.chat_identify('fixture-session','Member','0771234567','callback')"),/live_chat_closed/);await pg.exec('reset role');assert.equal((await pg.query('select * from public.chat_sessions')).rows.length,0);
 pass('Direct anonymous callback RPC fails closed before any session/message write when database office-hours check is closed (clock dependency stubbed)');
 await pg.exec("create or replace function public.live_officer_service_open(p_at timestamptz default now()) returns boolean language sql as $$select true$$;set role anon;select public.chat_identify('fixture-session','Member','0771234567','callback');reset role;");assert.equal((await pg.query('select * from public.chat_sessions')).rows.length,1);
 await pg.exec("update public.chat_sessions set status='joined';create or replace function public.live_officer_service_open(p_at timestamptz default now()) returns boolean language sql as $$select false$$;set role anon;select public.chat_send('fixture-session','continuing joined chat','Member');reset role;");assert.equal((await pg.query('select * from public.chat_messages')).rows.length,2);
 pass('Open-hours callback saves successfully; an already joined conversation is not interrupted at closing time');
}finally{await pg.close();}

process.env.NEXT_PUBLIC_SUPABASE_URL='https://chat-fixture.invalid';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='fixture-anon';process.env.SUPABASE_SERVICE_ROLE_KEY='fixture-service';
const {NextRequest}=await import('next/server');const availability=await import('../src/app/api/live-chat/availability/route');const ai=await import('../src/app/api/baymax-ai/route');const mail=await import('../src/app/api/mail/send/route');
const originalFetch=globalThis.fetch;let outbound=0;
const freeze=(now:Date)=>{const fixed=now.getTime();globalThis.Date=class extends NativeDate{constructor(value?:any){super(value??fixed);}static now(){return fixed;}} as DateConstructor;};
try{
 globalThis.fetch=(async()=>{outbound++;throw new Error('No real network allowed');}) as typeof fetch;freeze(saturday);
 let res=await availability.GET();let data=await res.json();assert.equal(data.status.open,false);assert.equal(data.serverNow,saturday.toISOString());assert(res.headers.get('cache-control')?.includes('no-store'));
 res=await availability.POST(new NextRequest('https://app.invalid/api/live-chat/availability',{method:'POST',body:JSON.stringify({question:'1.30n passe officer kenek contact karanna ahakida',language:'si'})}));data=await res.json();assert(data.answer.text.includes('ලබාගත නොහැක'));assert.equal(outbound,0);
 pass('Availability API uses fresh server time and deterministic Sinhala schedule answers, with no database/model/SMTP calls');
 res=await availability.POST(new NextRequest('https://app.invalid/api/live-chat/availability',{method:'POST',headers:{origin:'https://evil.invalid'},body:'{}'}));assert.equal(res.status,403);
 res=await availability.POST(new NextRequest('https://app.invalid/api/live-chat/availability',{method:'POST',body:'invalid'}));assert.equal(res.status,400);
 assert(sameRequestOrigin({headers:new Headers({host:'preview.example.com',origin:'https://preview.example.com'}),nextUrl:{host:'0.0.0.0:3000'}}));
assert(!sameRequestOrigin({headers:new Headers({host:'preview.example.com',origin:'https://evil.invalid','x-forwarded-host':'evil.invalid'}),nextUrl:{host:'0.0.0.0:3000'}}));
pass('Availability API rejects cross-origin writes and malformed JSON');
 res=await ai.POST(new NextRequest('https://app.invalid/api/baymax-ai',{method:'POST',headers:{origin:'https://app.invalid'},body:JSON.stringify({question:'Saturday 1:40 PM officer contact karanna ahakida',language:'en'})}));data=await res.json();assert.equal(data.ok,true);assert(data.answer.includes('ලබාගත නොහැක'));assert.equal(outbound,0);
 pass('Direct AI endpoint cannot hallucinate officer availability: Singlish overrides an English language hint and bypasses external AI/config even when AI is off');
 res=await mail.POST(new NextRequest('https://app.invalid/api/mail/send',{method:'POST',body:JSON.stringify({route:'livechat',subject:'callback',text:'synthetic test'})}));assert.equal(res.status,409);assert.equal((await res.json()).reason,'live_chat_closed');assert.equal(outbound,0);
 pass('Direct public callback-email route is blocked server-side after hours before recipients or SMTP are touched');
 freeze(lk(19,10,0));assert.equal((await (await availability.GET()).json()).status.open,true);
 pass('Server API reopens correctly at weekday service time without page refresh or trusting the browser clock');
}finally{globalThis.Date=NativeDate;globalThis.fetch=originalFetch;}
const source=readFileSync('src/components/live-chat.tsx','utf8');assert(source.indexOf('resolveKnowledgeChoice(q,')<source.indexOf('// action shortcut',source.indexOf('async function botReply')));assert(source.includes('await showLiveChatClosedNotice(responseSi)'));assert(source.includes('if (error) throw new Error(error.message)'));
assert(!source.includes('a confirmation email was sent'));assert(source.includes('Email notification is unconfirmed'));assert(source.includes("fetch('/api/live-chat/availability'"));
pass('Widget wires choice resolution before routing and uses server-hour checks before handoff/submission; failed persistence/email never produces fabricated delivery guarantees');
console.log(`\n${passed} chatbot context tests passed (isolated SQL/HTTP/clock fixtures; no live AI, SMTP or production writes).`);
