import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { REGISTRATION_AREAS, isRegistrationArea, filterRegisteredAccounts, registrationAreaCounts, UNSPECIFIED_AREA } from '../src/lib/registration-areas';
import { loadRegisteredAccounts } from '../src/lib/registered-accounts';
import { registerMember } from '../src/lib/auth';
let passed=0;const pass=(name:string)=>{passed++;console.log('PASS '+name);};
assert.equal(REGISTRATION_AREAS.length,52);assert.equal(new Set(REGISTRATION_AREAS).size,52);
assert(REGISTRATION_AREAS.every(name=>!/^\d/.test(name)));assert.equal(REGISTRATION_AREAS[0],'පඬුවස්නුවර');assert.equal(REGISTRATION_AREAS.at(-1),'දෙමළදොර');
assert(REGISTRATION_AREAS.includes('කුරු/කඩවලගෙදර'));assert(REGISTRATION_AREAS.includes('කුලි/කඩවලගෙදර'));
pass('All 52 exact area names are unique, keep source order and do not contain source serial numbers');
for(const value of ['',null,undefined,'1 පඬුවස්නුවර','unknown','පඬුවස්නුවර '])assert.equal(isRegistrationArea(value),false);
assert(REGISTRATION_AREAS.every(isRegistrationArea));pass('Only exact listed names are valid; blanks, numbered and invented names are rejected');
const accounts=Array.from({length:2513},(_,i)=>({id:String(i),full_name:'Member '+i,nic:String(i),phone:'0771234567',area:i%3===0?REGISTRATION_AREAS[0]:i%3===1?REGISTRATION_AREAS[1]:null}));
const counts=registrationAreaCounts(accounts);assert.equal([...counts.values()].reduce((n,c)=>n+c,0),2513);
assert.equal(filterRegisteredAccounts(accounts,'',REGISTRATION_AREAS[0]).length,838);
assert.equal(filterRegisteredAccounts(accounts,'',UNSPECIFIED_AREA).length,837);
assert.equal(filterRegisteredAccounts(accounts,'Member 10',REGISTRATION_AREAS[1]).every(r=>r.area===REGISTRATION_AREAS[1]&&r.full_name.includes('Member 10')),true);
assert.equal(filterRegisteredAccounts(accounts,'දෙමළදොර','').length,0);
pass('Area counts and combined name/NIC/phone/area search remain exact without deleting or duplicating accounts');
function paged({truncate=false,repeat=false,denied=false}={}){let start=0;return {from:()=>{const q:any={select:()=>q,order:()=>q,range:(a:number)=>{start=a;return q;},then:(resolve:any)=>resolve(denied?{error:{message:'permission denied'},data:null,count:null}:{error:null,data:accounts.slice(repeat?0:start,(repeat?0:start)+(truncate?500:1000)),count:accounts.length})};return q;}};}
assert.equal((await loadRegisteredAccounts(paged() as any)).length,2513);pass('Admin directory loads beyond PostgREST 1,000-row default with stable complete pagination');
await assert.rejects(loadRegisteredAccounts(paged({truncate:true}) as any),/truncated/);
await assert.rejects(loadRegisteredAccounts(paged({repeat:true}) as any),/Duplicate/);
await assert.rejects(loadRegisteredAccounts(paged({denied:true}) as any),/permission denied/);
pass('Truncated/repeated/denied account pages fail explicitly instead of displaying false area totals');
const input={full_name:'Maduranga',nic:'123456789V',phone:'0771234567',password:['Fixture','password8'].join('!'),area:REGISTRATION_AREAS[0],notification_email:'member@example.com'};
function fake({ready=true,readyError=false,signupError=false,session=true,saveError=false,obfuscated=false,noUser=false,wrongArea=false,emailRequiredReady=true,emailRequiredError=false}={}){
 const calls:any[]=[];const sb:any={calls,rpc:async(name:string)=>{calls.push(['rpc',name]);return {data:name==='member_registration_email_required_ready'?emailRequiredReady:ready,error:(name==='member_registration_email_required_ready'?emailRequiredError:readyError)?{message:'not installed'}:null};},auth:{signUp:async(payload:any)=>{calls.push(['signup',payload]);return {error:signupError?{message:'account creation denied'}:null,data:{user:noUser?null:{id:'fixture-user',identities:obfuscated?[]:[{id:'identity'}]},session:session?{access_token:'fixture',refresh_token:'fixture'}:null}};}},from:(name:string)=>{const q:any={update:(payload:any)=>{calls.push(['update',name,payload]);return q;},eq:()=>q,select:()=>q,single:async()=>({error:saveError?{message:'write denied'}:null,data:{id:'fixture-user',area:wrongArea?REGISTRATION_AREAS[1]:input.area}})};return q;}};return sb;
}
let emailClient=fake();assert.equal((await registerMember({...input,notification_email:' Real.Member@Example.com '},emailClient)).error,null);
assert.equal(emailClient.calls.find((c:any)=>c[0]==='signup')[1].options.data.notification_email,'real.member@example.com');
assert.equal(emailClient.calls.find((c:any)=>c[0]==='signup')[1].email,'123456789v@members.mpcs.lk');
for(const notification_email of [undefined,null,'','   ','\t','invalid','user@members.mpcs.lk','a\r\nb@example.com','a'.repeat(255)+'@example.com']){emailClient=fake();assert((await registerMember({...input,notification_email} as any,emailClient)).error);assert.equal(emailClient.calls.length,0);}
pass('Required registration email rejects missing/NULL/blank/invalid/synthetic/oversized input before any RPC/Auth call; normalized real email stays separate from NIC login');
let sb=fake();assert((await registerMember({...input,area:''},sb)).error);assert.equal(sb.calls.length,0);pass('Invalid/missing area is rejected before readiness, auth or profile writes');
for(const options of [{ready:false},{readyError:true}]){sb=fake(options);assert((await registerMember(input,sb)).error);assert(!sb.calls.some((c:any)=>c[0]==='signup'));}
pass('Missing SQL setup blocks signup before an orphan auth account can be created');
for(const options of [{emailRequiredReady:false},{emailRequiredError:true}]){sb=fake(options);const result=await registerMember(input,sb);assert(result.error?.includes('registration SQL'));assert(sb.calls.some((c:any)=>c[0]==='rpc'&&c[1]==='member_registration_email_required_ready'));assert(!sb.calls.some((c:any)=>c[0]==='signup'));}
pass('An older optional-email database or required-email readiness error blocks Auth signup before any account can be created');

sb=fake();assert.equal((await registerMember(input,sb)).error,null);const payload=sb.calls.find((c:any)=>c[0]==='signup')[1];
assert.equal(payload.options.data.area,input.area);assert.equal(payload.options.data.registration_source,'public-member-v2');assert.equal(payload.options.data.nic,'123456789V');assert(!JSON.stringify(payload.options.data).includes(input.password));assert(!('password_display' in payload.options.data));assert(!('role' in payload.options.data));
pass('Successful signup sends exact area to atomic capture; user metadata contains neither passwords nor privileged role');
sb=fake({session:false});const pending=await registerMember(input,sb);assert.equal(pending.error,null);assert.equal(pending.confirmationRequired,true);assert(!sb.calls.some((c:any)=>c[0]==='update'));
pass('Email-confirmation signup uses captured profile/area without attempting anonymous profile writes');
for(const options of [{signupError:true},{saveError:true},{wrongArea:true},{obfuscated:true},{noUser:true}]){sb=fake(options);assert((await registerMember(input,sb)).error);}
pass('Auth errors, unverified/missing profile and obfuscated existing users cannot produce a false registration success');
const schema=readFileSync('supabase/schema.sql','utf8');const sql=schema.split('-- MEMBER REGISTRATION AREAS MIGRATION START')[1].split('-- MEMBER REGISTRATION AREAS MIGRATION END')[0];
const listed=[...sql.matchAll(/^  '([^']+)'/gm)].map(m=>m[1]);assert.deepEqual(listed,[...REGISTRATION_AREAS]);pass('Canonical SQL validation allowlist matches every UI area name and order exactly');
const db=new PGlite();const legacy='10000000-0000-4000-8000-000000000001',member='10000000-0000-4000-8000-000000000002',admin='10000000-0000-4000-8000-000000000003';
try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
 create function auth.uid() returns uuid language sql as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 create table public.profiles(id uuid primary key references auth.users(id),full_name text,nic text unique,phone text,auth_email text,role text default 'member',status text default 'active',password_display text default '');
 create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role in ('admin','superadmin'))$$;
 alter table public.profiles enable row level security;
 create policy profiles_read on public.profiles for select using(id=auth.uid() or public.is_admin());
 create policy profiles_insert on public.profiles for insert with check(id=auth.uid() or public.is_admin());
 create policy profiles_update on public.profiles for update using(id=auth.uid() or public.is_admin());
 grant usage on schema public,auth to anon,authenticated,service_role;
 grant select,insert,update on public.profiles to authenticated;grant select on public.profiles to anon;grant all on public.profiles,auth.users to service_role;
 insert into auth.users(id,email) values('${legacy}','legacy@members.mpcs.lk'),('${admin}','admin@mpcs.lk');
 insert into public.profiles(id,nic,full_name,role) values('${legacy}','legacy','Existing member','member'),('${admin}','admin','Administrator','superadmin');`);
 await db.exec(sql);await db.exec(sql);assert.equal((await db.query(`select area,notification_email from public.profiles where id='${legacy}'`)).rows[0].area,null);assert.equal((await db.query(`select notification_email from public.profiles where id='${legacy}'`)).rows[0].notification_email,null);
 pass('Migration executes twice in real PostgreSQL and preserves existing accounts with NULL area');
 await db.exec('set role anon');assert.equal((await db.query('select public.member_registration_ready() as ready')).rows[0].ready,true);assert.equal((await db.query('select * from public.profiles')).rows.length,0);await db.exec('reset role');
 pass('Public setup preflight reveals no account rows or area-registration counts');
 const metadata={...input,notification_email:'real.member@example.com',password:undefined,role:'superadmin',is_root_admin:true,registration_source:'public-member-v2'};
 await db.query(`insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3::jsonb)`,[member,'123456789v@members.mpcs.lk',JSON.stringify(metadata)]);
 const row=(await db.query(`select * from public.profiles where id='${member}'`)).rows[0];assert.equal(row.notification_email,'real.member@example.com');assert.equal(row.auth_email,'123456789v@members.mpcs.lk');assert.equal(row.area,input.area);assert.equal(row.role,'member');assert.equal(row.password_display,'');
 pass('Auth INSERT atomically captures member profile/area, ignores forged admin metadata and stores no password metadata');
 for(const notification_email of [undefined,null,'',' ','\t','bad','member@members.mpcs.lk','a\r\nb@example.com','a'.repeat(255)+'@example.com']){
  const bad='21000000-0000-4000-8000-000000000001';
  await assert.rejects(db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3::jsonb)',[bad,'123456789v@members.mpcs.lk',JSON.stringify({...metadata,notification_email})]),/valid registration email is required/);
  assert.equal((await db.query('select id from auth.users where id=$1',[bad])).rows.length,0);
  assert.equal((await db.query('select id from public.profiles where id=$1',[bad])).rows.length,0);
 }
 pass('Real PostgreSQL rejects missing/NULL/blank/invalid/synthetic/oversized email in marked signup and rolls back both Auth and profile inserts');
 const trimmed='22000000-0000-4000-8000-000000000001';
 await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3::jsonb)',[trimmed,'987654321v@members.mpcs.lk',JSON.stringify({...metadata,nic:'987654321V',notification_email:' Normalized.Member@Example.com '})]);
 assert.equal((await db.query('select notification_email from public.profiles where id=$1',[trimmed])).rows[0].notification_email,'normalized.member@example.com');
 // Remove only this synthetic success fixture so existing directory-count assertions remain exact.
 await db.query('delete from public.profiles where id=$1',[trimmed]);await db.query('delete from auth.users where id=$1',[trimmed]);
 pass('Database capture normalizes a required real email without changing synthetic NIC authentication');

 for(const area of ['',null,'unknown','1 පඬුවස්නුවර']){const bad='20000000-0000-4000-8000-000000000001';await assert.rejects(db.query(`insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3::jsonb)`,[bad,'123456789v@members.mpcs.lk',JSON.stringify({...metadata,area})]),/valid registration area/);assert.equal((await db.query(`select * from auth.users where id='${bad}'`)).rows.length,0);}
 pass('Missing/invalid/numbered area aborts entire marked signup transaction, leaving no orphan auth user');
 await db.exec(`set role authenticated;select set_config('request.jwt.claims','{"sub":"${member}"}',false);`);
 assert.equal((await db.query('select area from public.profiles')).rows.length,1);
 await assert.rejects(db.exec(`update public.profiles set notification_email=null where id='${member}'`),/valid registration email is required/);
 await assert.rejects(db.exec(`update public.profiles set notification_email='invalid' where id='${member}'`),/valid registration email is required/);

 await assert.rejects(db.exec(`update public.profiles set area=null where id='${member}'`),/valid registration area/);
 await assert.rejects(db.exec(`update public.profiles set area='unknown' where id='${member}'`),/profiles_area_allowed|valid registration area/);
 assert.equal((await db.query(`update public.profiles set area='${REGISTRATION_AREAS[1]}' where id='${legacy}' returning id`)).rows.length,0);await db.exec('reset role');
 pass('Member can see only own area, cannot clear/bypass allowed values or alter another account');
 await db.exec(`set role authenticated;select set_config('request.jwt.claims','{"sub":"${admin}"}',false);`);
 assert.equal((await db.query('select * from public.profiles')).rows.length,3);
 await db.exec(`update public.profiles set area='${REGISTRATION_AREAS[1]}' where id='${legacy}';reset role;`);
 assert.equal((await db.query(`select area from public.profiles where id='${legacy}'`)).rows[0].area,REGISTRATION_AREAS[1]);
 pass('Existing admin RLS can view directory and assign/correct legacy member areas without changing role policies');
 await db.exec(`select set_config('request.jwt.claims','{}',false);set role service_role;insert into auth.users(id,email) values('30000000-0000-4000-8000-000000000001','restored@members.mpcs.lk');insert into public.profiles(id,nic,area) values('30000000-0000-4000-8000-000000000001','restore',null);reset role;`);
 pass('Legacy SQL login reconstruction/admin creation without public signup marker still works; NULL legacy restore is preserved');
 const direct='40000000-0000-4000-8000-000000000001';await db.exec(`insert into auth.users(id,email) values('${direct}','direct@members.mpcs.lk');set role authenticated;select set_config('request.jwt.claims','{"sub":"${direct}"}',false);`);
 await assert.rejects(db.exec(`insert into public.profiles(id,nic) values('${direct}','direct')`),/valid registration area/);await db.exec('reset role');
 pass('Direct self-profile insertion cannot bypass area selection by omitting the public form marker');
 await db.exec(`set role authenticated;select set_config('request.jwt.claims','{"sub":"${direct}"}',false);`);
 for(const email of [null,'','invalid'])await assert.rejects(db.query('insert into public.profiles(id,nic,area,notification_email) values($1,$2,$3,$4)',[direct,'direct',REGISTRATION_AREAS[0],email]),/valid registration email is required/);
 await db.exec('reset role');
 pass('Direct self-profile insertion with a valid area cannot bypass mandatory email by omitting the public signup marker');
 await db.exec(`set role authenticated;select set_config('request.jwt.claims','{"sub":"${legacy}"}',false);update public.profiles set full_name='Existing member updated' where id='${legacy}';reset role;`);
 assert.equal((await db.query('select notification_email from public.profiles where id=$1',[legacy])).rows[0].notification_email,null);
 pass('Existing members with NULL email can still update unrelated profile fields; legacy access and admin/backup NULL restores remain preserved');

 const restored=REGISTRATION_AREAS.map((area,index)=>({id:`50000000-0000-4000-8000-${String(index).padStart(12,'0')}`,nic:`restore-area-${String(index).padStart(3,'0')}`,area}));
 for(const item of restored)await db.query('insert into auth.users(id,email) values($1,$2)',[item.id,item.nic+'@members.mpcs.lk']);
 await db.exec(`set role authenticated;select set_config('request.jwt.claims','{"sub":"${admin}"}',false);`);
 for(let round=0;round<2;round++)for(const item of restored)await db.query('insert into public.profiles(id,nic,area) values($1,$2,$3) on conflict(id) do update set area=excluded.area',[item.id,item.nic,item.area]);
 const recovered=(await db.query("select area from public.profiles where nic like 'restore-area-%' order by nic")).rows.map(row=>row.area);
 assert.deepEqual(recovered,[...REGISTRATION_AREAS]);await db.exec('reset role');
 pass('Real PostgreSQL authenticated-admin restore/upsert stores all 52 exact areas twice without duplicate accounts');

} finally {await db.close();}
const form=readFileSync('src/app/register/page.tsx','utf8');
assert(/name="notification_email"[^>]*type="email"[^>]*required/.test(form));assert(form.includes('Email address (required)'));assert(!form.includes('Email address (optional)'));
const knowledge=readFileSync('src/lib/knowledge.ts','utf8');assert(knowledge.includes('A valid real email address is required'));assert(!knowledge.includes('A real email address is optional'));
pass('Registration UI accessibility/required field and Sinhala/English chatbot guidance agree that email is mandatory');
console.log(`\n${passed} registration area tests passed (isolated PostgreSQL/auth/directory fixtures; no production writes).`);
