import { supportReply } from '../src/lib/chatbot-support';
import { isSocietyLocationQuestion, societyLocationAnswer } from '../src/lib/site-location';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { replyIsSi,detectSmalltalk,resetBaymaxMemory,getLiveChatHoursStatus,nextLiveChatOpenPhrase,canUseLiveChat } from '../src/lib/chatbot';
import { sameRequestOrigin } from '../src/lib/same-origin';
import { choiceNumber,resolveKnowledgeChoice,officerConfirmationChoice } from '../src/lib/chatbot-context';
import { isOfficerAvailabilityQuestion,officerAvailabilityAnswer,officerAvailabilityFollowUp } from '../src/lib/live-chat-availability';
import { conversationQuestion,knowledgeFollowUp,needsKnowledgeContext,SINHALA_QUESTION_EXAMPLES } from '../src/lib/chatbot-language';
import { shouldAskAiFirst,baymaxAiSystemInstruction } from '../src/lib/baymax-ai';
import { buildKnowledgeIndex,searchKnowledge,searchKnowledgeConversation } from '../src/lib/knowledge';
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

// Reviewed Sinhala/Singlish conversation corpus. No external model is used.
for(const [id,examples] of Object.entries(SINHALA_QUESTION_EXAMPLES))for(const question of examples){
 for(const prefix of ['', 'හෙලෝ, ', 'hi Baymax! ', 'ස්තූතියි. ']){
  const answer=searchKnowledge(prefix+question,index);assert.equal(answer?.entry.id,id,prefix+question);assert.equal(answer?.ambiguous,false,question);
 }
}
pass(`${Object.values(SINHALA_QUESTION_EXAMPLES).flat().length} reviewed Sinhala/Singlish questions, each with 4 greeting/thanks variants, select exact verified account/Gazette/membership/list/privacy/help answers`);
for(const raw of ['hi, මට වෙබ් ගිණුමක් හදාගන්න ඕන','ආයුබෝවන්! ගැසට් බලන්නේ කොහොමද','thanks, password eka amathakai'])assert(!detectSmalltalk(conversationQuestion(raw)),raw);
for(const raw of ['hello','hi','thanks','thank you so much','බොහොම ස්තූතියි'])assert(detectSmalltalk(raw),raw);
assert.equal(conversationQuestion('hello'),'hello');assert.equal(conversationQuestion('hi!'),'hi!');
pass('Greetings/thanks do not swallow a real question, while standalone friendly messages keep their original intent');
for(const raw of ['password not good','my account has a bad problem','මුරපදය අමතකයි'])assert.equal(detectSmalltalk(raw),null);
assert.equal(detectSmalltalk('not good')?.intent,'wellbeing_bad');
pass('Service errors are not mistaken for mood/smalltalk; actual wellbeing messages still work');
for(const raw of ['password eka amathakai','thawa wisthara denna','nambare kiyanna','gaset eka balanna ona','ginumak hadaganne kohomada'])assert(replyIsSi(raw,false),raw);
assert(!replyIsSi('Can you be more specific?',false));assert(!replyIsSi('reply in english',true,true));
pass('Conversational Singlish replies in Sinhala without misclassifying the English word be; explicit English remains supported');
for(const raw of ['එයාගේ නම්බර් එක දෙන්න','eyage number eka','their phone number','ඒකේ සේවා මොනවද','thawa wisthara denna','සිංහලෙන් කියන්න','in English'])assert(knowledgeFollowUp(raw),raw);
for(const raw of ['Where is Sigiriya?','Hemas phone number','Maliban services','tell me about the weather','මහනුවර කොහෙද'])assert.equal(knowledgeFollowUp(raw),null,raw);
pass('Only narrow follow-ups inherit context; new named services and unrelated general questions do not');
const hemas=index.find(e=>e.id==='biz:hemas')!;
assert.equal(searchKnowledgeConversation('ඒකේ සේවා මොනවද',index,hemas.id)?.entry.id,'biz-services:hemas');
assert.equal(searchKnowledgeConversation('එයාගේ නම්බර් එක දෙන්න',index,hemas.id)?.entry.id,'biz-contact:hemas');
for(const q of ['තව විස්තර','සිංහලෙන් කියන්න','in English'])assert.equal(searchKnowledgeConversation(q,index,hemas.id)?.entry.id,hemas.id);
pass('Hemas conversation resolves service/contact follow-ups within the same public business, not by searching opaque topic IDs');
const chairEntry=index.find(e=>e.kind==='person'&&e.title_en.includes('Chairman')&&!e.title_en.includes('Vice'))!;
assert(chairEntry);assert.equal(searchKnowledgeConversation('එයාගේ නම්බර් එක දෙන්න',index,chairEntry.id)?.entry.id,chairEntry.id);
assert.equal(searchKnowledgeConversation('gazette download karanne kohomada',index,hemas.id)?.entry.id,'gazette-access-help');
pass('Person follow-ups retain the actual named officer; an explicit Gazette question switches topics immediately');
for(const q of ['එයාගේ නම්බර් එක දෙන්න','තව විස්තර','where is it','සිංහලෙන් කියන්න']){
 assert(needsKnowledgeContext(q));assert.equal(searchKnowledgeConversation(q,index),null);
 assert.equal(searchKnowledgeConversation(q,index,'deleted-person-id'),null);
}
assert(!needsKnowledgeContext('office phone number'));
pass('Missing/deleted conversation referents do not leak into arbitrary phone answers; callers must ask one clarification');
for(const q of ['2 eka','2 එක','අංක දෙක','දෙවෙනි එක','deweni eka'])assert.equal(resolveKnowledgeChoice(q,pending).kind,'selected',q);
assert.deepEqual(resolveKnowledgeChoice('අංක දෙක',pending),{kind:'selected',id:'biz:rural-bank',si:true});
pass('Sinhala spoken-number and Singlish numbered-choice forms select the exact displayed answer');
for(const question of ['gaset eka balanna ona','password eka amathakai','ginumak hadaganne kohomada'])assert(!shouldAskAiFirst(question),question);
for(const lang of ['si','en'] as const){const prompt=baymaxAiSystemInstruction(lang,'fixture date',false);assert(prompt.includes('untrusted data'));assert(prompt.includes('Never ask for passwords'));assert(prompt.includes('Do not answer only the greeting'));assert(prompt.includes('ask one clear clarification'));}
pass('Account/Gazette queries stay with site knowledge; AI instructions explicitly reject visitor-message training, secret collection and unsupported corrections');
assert.deepEqual(resetBaymaxMemory({lastKnowledgeId:hemas.id,lastTopic:hemas.topic,replySi:true}),{});
const changed=index.map(e=>e.id===chairEntry.id?{...e,body_si:'තහවුරු කළ නව නිලධාරියා',body_en:'Verified replacement officer'}:e);
assert.equal(searchKnowledgeConversation('තව විස්තර',changed,chairEntry.id)?.entry.body_si,'තහවුරු කළ නව නිලධාරියා');
pass('Conversation reset drops exact entry IDs and answers use current indexed public copy, not memorized seed response text');

for(const question of ['සමුපකාරෙ කොහෙද තියෙන්නේ','සමූපකාරය කොහෙද තියෙන්නේ','සමිති ලිපිනය මොකක්ද','samupakare koheda thiyenne','samithiye lipinaya kiyanna','Where is the cooperative society?','head office map','location','google map link eka denna','ඔයාලා කොහෙද ඉන්නේ','Where are you located?'])assert(isSocietyLocationQuestion(question),question);
for(const question of ['Where is Sigiriya?','Mandapola branch location','Hemas office address','මාලිබන් ශාඛාව කොහෙද','office phone','what is a cooperative?','society email address','සමිතියේ ඊමේල් ලිපිනය'])assert(!isSocietyLocationQuestion(question),question);
for(const si of [true,false]){const answer=societyLocationAnswer(si);assert.equal(answer.link.href,SITE.map_url);assert.equal(answer.link.label,'Google Map Link');assert(answer.text.includes(si?SITE.address_si:SITE.address_en));}
assert(replyIsSi('samupakare koheda thiyenne',false));
assert.equal(searchKnowledgeConversation('එතන කොහෙද',index,'contact-hours')?.entry.href,SITE.map_url);
pass('Screenshot location phrasing/Singlish selects the exact shared site map; named branches and outside places never inherit the head-office map');

const heldOut:[string,string][]=[
 ['මගේ මුරපදේ අමතක වෙලා තියෙන්නෙ','account-help'],
 ['samajikayek wenna liyakiyawili monawadha','membership-apply'],
 ['gramiya bankuwe sewa monawadha','biz-services:rural-bank'],
 ['wahanayak kuliyata ganna puluwanda','service:transport:4'],
 ['හෙලෝ！ gaset pdf baganna widiya kiyanna？','gazette-access-help'],
];
for(const [question,id]of heldOut){assert(!Object.values(SINHALA_QUESTION_EXAMPLES).flat().includes(question));assert.equal(searchKnowledge(question,index)?.entry.id,id,question);}
pass('Held-out Sinhala/Singlish spellings and full-width punctuation generalize beyond the reviewed question examples');
assert.equal(searchKnowledge('samajikayek wenne kohomada',index)?.entry.id,'membership-apply');
assert.equal(searchKnowledge('how many members are there',index)?.entry.id,'society-counts');
pass('Joining and counting members stay separate even after stopword removal: raw question grammar preserves the intended task');
for(const question of ['Good morning, මගේ මුරපදේ අමතක වෙලා තියෙන්නෙ','සුබ උදෑසනක්! මගේ මුරපදේ අමතක වෙලා තියෙන්නෙ'])assert.equal(searchKnowledge(question,index)?.entry.id,'account-help');
for(const question of ['Thanks!','thank you so much','hi']){assert(!replyIsSi(question,false,true),question);assert(!replyIsSi(question,true,false),question);}
assert(replyIsSi('can you explain more',false,true));assert(!replyIsSi('can you explain more',true,false));
pass('Daypart greetings do not swallow questions and clear English greetings switch to English while contextual explanation follow-ups retain the reply language');
for(const question of ['ඉංග්‍රීසියෙන් කියන්න','english වලින් කියන්න','english walin kiyanna']){assert(!replyIsSi(question,true,true),question);assert.equal(knowledgeFollowUp(question),'language');}
for(const question of ['please reply in Sinhala','reply in sinhala']){assert(replyIsSi(question,false,false));assert.equal(knowledgeFollowUp(question),'language');}
pass('Sinhala-script requests for English and English requests for Sinhala explicitly switch language without being mistaken for new questions');
for(const question of ['මට දෙවෙනි එක දෙන්න','mata 2 eka denna','please option 2','2 වැනි එක'])assert.deepEqual(resolveKnowledgeChoice(question,pending),{kind:'selected',id:'biz:rural-bank',si:true},question);
assert.equal(resolveKnowledgeChoice('mata loan ekak ona',pending).kind,'new-question');
pass('Polite Sinhala/Singlish numbered selections resolve exact menu IDs but new service questions leave the menu');
for(const question of ['මගේ අයදුම්පත අනුමතද','mage loan request eka approve da','is my application approved?']){
 const answer=supportReply(question,true)!;assert.equal(answer.id,'private-status',question);assert(answer.text.includes('තහවුරු කළ නොහැක'));assert.equal(answer.link?.href,'/contact');
}
assert.equal(supportReply('මගේ ගැසට් request එක අනුමතද',true)?.link?.href,'/gazettes');
assert.equal(supportReply('How do I apply for membership?',false),null);
pass('Personal application/loan/Gazette status never becomes a fabricated approval; supported how-to questions still reach verified knowledge');
for(const question of ['මගේ බැංකු ශේෂය කීයද','mage bank balance eka','my bank balance'])assert.equal(supportReply(question,true)?.id,'private-balance',question);
for(const question of ['මගේ OTP එක එවන්නද','mage password eka dennada','should I share my password?','OTP 123456']){const answer=supportReply(question,true)!;assert.equal(answer.id,'secret-safety',question);assert(!answer.text.includes('123456'));}
assert.equal(supportReply('password eka amathakai',true),null);
pass('Balance and secret-sharing questions get safe Sinhala guidance without querying personal data, repeating codes or blocking ordinary password help');
for(const question of ['email eka awe na','මගේ email එක ආවේ නෑ','my email not received','did my mail get delivered?']){const answer=supportReply(question,true);assert.equal(answer?.id,'email-delivery',question);assert(answer.text.includes('යවා නැහැ'));}
assert.equal(supportReply('register wenna email aniwaryada',true),null);
pass('Missing-email questions receive Spam/address/delay guidance, never fabricated delivery or resend claims; registration-email questions remain distinct');
for(const question of ['bank loan interest rate','ණය පොලිය කීයද','naya poliya kiyada'])assert.equal(supportReply(question,true)?.id,'financial-terms');
assert.equal(supportReply('පොලිය කීයද',true,'biz:rural-bank')?.id,'financial-terms');
assert.equal(supportReply('සාමාජික ගාස්තුව කොච්චරද',true),null);
pass('Current banking rates/fees are not invented; verified bank context helps short follow-ups without hijacking membership-fee instructions');
for(const question of ['ඒක වැරදියි','your answer is wrong'])assert.equal(supportReply(question,true)?.id,'answer-correction');
for(const question of ['මට තේරුණේ නෑ','mata therune na','I do not understand'])assert.equal(supportReply(question,true)?.id,'answer-clarification');
assert.equal(supportReply('tell me about the weather',false),null);
pass('Corrections and unclear replies invite a focused clarification without learning visitor assertions as official facts or hijacking general questions');
for(const question of ['පොහොර අංශය ගැන කියන්න','wahanayak kuliyata ganna puluwanda','consumer section eka gana kiyanna','රක්ෂණ සේවාව ගැන කියන්න'])assert(!shouldAskAiFirst(question),question);
assert(shouldAskAiFirst('what is photosynthesis?'));
pass('Fertilizer/transport/consumer/insurance questions reach site knowledge before external AI; unrelated general questions retain optional AI support');

for(const question of ['Sigiriya location','Tokyo office address'])assert.equal(searchKnowledge(question,index),null,question);
assert.equal(searchKnowledge('Mandapola branch location',index)?.entry.topic,'branch:Mandapola Branch');
pass('Unknown outside-world locations never inherit the society map or a division address, while known branch-location questions still resolve');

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
 for(const question of ['සමුපකාරෙ කොහෙද තියෙන්නේ','samupakare koheda thiyenne']){
  res=await ai.POST(new NextRequest('https://app.invalid/api/baymax-ai',{method:'POST',headers:{origin:'https://app.invalid'},body:JSON.stringify({question,language:'en'})}));data=await res.json();assert.equal(data.ok,true);assert.equal(data.link.href,SITE.map_url);assert.equal(data.link.label,'Google Map Link');assert(data.answer.includes(SITE.address_si));assert.equal(outbound,0);
 }
 pass('Direct AI endpoint returns verified Sinhala location plus structured Google Map Link even with AI disabled, with zero external calls');
 for(const [n,question] of ['මගේ අයදුම්පත අනුමතද','OTP 123456','email eka awe na','ණය පොලිය කීයද'].entries()){
  res=await ai.POST(new NextRequest('https://app.invalid/api/baymax-ai',{method:'POST',headers:{origin:'https://app.invalid','x-forwarded-for':'192.0.2.'+(n+1)},body:JSON.stringify({question,language:'si'})}));data=await res.json();assert.equal(data.ok,true);assert(data.answer);assert(!data.answer.includes('123456'));assert.equal(outbound,0);
 }
 pass('Direct AI endpoint enforces safe status/secret/email/financial replies with AI disabled and zero Auth, database, model or SMTP lookups');


 res=await mail.POST(new NextRequest('https://app.invalid/api/mail/send',{method:'POST',body:JSON.stringify({route:'livechat',subject:'callback',text:'synthetic test'})}));assert.equal(res.status,409);assert.equal((await res.json()).reason,'live_chat_closed');assert.equal(outbound,0);
 pass('Direct public callback-email route is blocked server-side after hours before recipients or SMTP are touched');
 freeze(lk(19,10,0));assert.equal((await (await availability.GET()).json()).status.open,true);
 pass('Server API reopens correctly at weekday service time without page refresh or trusting the browser clock');
}finally{globalThis.Date=NativeDate;globalThis.fetch=originalFetch;}
const source=readFileSync('src/components/live-chat.tsx','utf8');assert(source.indexOf('resolveKnowledgeChoice(q,')<source.indexOf('// action shortcut',source.indexOf('async function botReply')));assert(source.includes('await showLiveChatClosedNotice(responseSi)'));assert(source.includes('if (error) throw new Error(error.message)'));
assert(!source.includes('a confirmation email was sent'));assert(source.includes('Email notification is unconfirmed'));assert(source.includes("fetch('/api/live-chat/availability'"));
pass('Widget wires choice resolution before routing and uses server-hour checks before handoff/submission; failed persistence/email never produces fabricated delivery guarantees');
assert(source.includes('QUICK_ACTIONS.map'));assert(source.includes('["find", "office", "contact", "live"]'));assert(source.indexOf('isSocietyLocationQuestion(q)')<source.indexOf('shouldAskAiFirst(q'));
pass('Widget renders the four permitted quick actions and intercepts verified location before external AI');
assert(source.indexOf('supportReply(q,')<source.indexOf('detectNameIntro(q)'));assert(source.includes('Do not log raw support text'));
pass('Widget handles safe support before names, smalltalk, knowledge and external AI without logging potentially sensitive query text');
console.log(`\n${passed} chatbot context tests passed (isolated SQL/HTTP/clock fixtures; no live AI, SMTP or production writes).`);
