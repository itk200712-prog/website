import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { hash, compare } from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { openAuthRecovery, sealAuthRecovery, validateAuthRecovery, restoreMissingAuthUsers, type AuthRecoveryUser } from '../src/lib/backup-auth-recovery';
let passed=0;const pass=(name:string)=>{passed++;console.log('PASS '+name);};
const first='77777777-7777-4777-8777-777777777777',second='88888888-8888-4888-8888-888888888888';
const oldPassword=['old','fixture','passphrase'].join('-'), currentPassword=['current','fixture','passphrase'].join('-');
const oldHash=await hash(oldPassword,4),currentHash=await hash(currentPassword,4);
const users:AuthRecoveryUser[]=[{id:first,email:'777777777v@members.mpcs.lk',password_hash:oldHash,email_confirmed:true,mfa_enabled:false,banned_until:null},{id:second,email:'888888888v@members.mpcs.lk',password_hash:oldHash,email_confirmed:false,mfa_enabled:false,banned_until:'2090-01-01T00:00:00Z'}];
const envelope=await sealAuthRecovery(users,'fixture-archive-password');assert(!envelope.includes(oldHash));assert(!envelope.includes(oldPassword));assert.deepEqual((await openAuthRecovery(envelope,'fixture-archive-password')).users,users);
await assert.rejects(openAuthRecovery(envelope,'wrong-password'));pass('Password hashes/IDs round-trip only inside authenticated encryption; plaintext passwords never enter the package');
for(const changes of [{password_hash:oldPassword},{password_hash:''},{role:'superadmin'},{id:'bad-id'},{email:'not an email'}])assert.throws(()=>validateAuthRecovery({format:'mpcs-auth-hashes-v1',users:[{...users[0],...changes}]}));
assert.throws(()=>validateAuthRecovery({format:'mpcs-auth-hashes-v1',users:[users[0],users[0]]}));pass('Plaintext/reversible passwords, missing/unsupported hashes, privilege fields and duplicate/invalid identities are rejected');
const accounts=new Map<string,any>([[first,{id:first,email:users[0].email,password_hash:currentHash}]]);const calls:{path:string;method:string;body?:any}[]=[];
const transport=async(path:string,init:RequestInit={})=>{const method=init.method??'GET',body=init.body?JSON.parse(String(init.body)):undefined;calls.push({path,method,body});assert(!['PUT','PATCH','DELETE'].includes(method));if(method==='GET'){const id=path.split('/').at(-1)!;return accounts.has(id)?{status:200,data:accounts.get(id)}:{status:404,data:{}};}assert.equal(path,'/auth/v1/admin/users');assert(!('password' in body));accounts.set(body.id,body);return {status:200,data:body};};
let result=await restoreMissingAuthUsers(users,transport);assert.deepEqual(result,{created:1,preserved:1});assert(await compare(oldPassword,accounts.get(second).password_hash));assert(await compare(currentPassword,accounts.get(first).password_hash));assert(!(await compare(oldPassword,accounts.get(first).password_hash)));assert(accounts.get(second).ban_duration);assert.equal(accounts.get(second).email_confirm,false);
pass('Missing-account import preserves ID/hash and old-password verification; existing account keeps its newer password, confirmation and ban state preserved on create');
result=await restoreMissingAuthUsers(users,transport);assert.deepEqual(result,{created:0,preserved:2});assert.equal(calls.filter(c=>c.method==='POST').length,1);pass('Retry/re-import is idempotent: no duplicate creation, password reset, account update or deletion');
await assert.rejects(restoreMissingAuthUsers(users,async()=>({status:200,data:{id:first,email:'conflict@example.invalid'}})),/conflict/);
await assert.rejects(restoreMissingAuthUsers(users,async()=>({status:503,data:null})),/lookup failed/);pass('Conflicting existing identities and Auth lookup failures stop before profile import or overwrite');
await assert.rejects(restoreMissingAuthUsers([{...users[1],mfa_enabled:true}],async()=>({status:404,data:null})),/MFA/);pass('Missing MFA-enabled users are never silently recreated without MFA; owner-managed Auth/MFA recovery is required');
const pg=new PGlite();try{
 await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.mfa_factors(user_id uuid,status text);create table public.profiles(id uuid primary key);create table auth.users(id uuid primary key,email varchar(255),encrypted_password varchar(255),email_confirmed_at timestamptz,banned_until timestamptz);`);
 await pg.query('insert into public.profiles values($1),($2)',[first,second]);await pg.query('insert into auth.users values($1,$2,$3,now(),null)',[first,users[0].email,oldHash]);
 const sql=readFileSync('supabase/schema.sql','utf8').split('-- ENCRYPTED AUTH RECOVERY SETUP START')[1].split('-- ENCRYPTED AUTH RECOVERY SETUP END')[0];await pg.exec(sql);await pg.exec(sql);
 for(const role of ['anon','authenticated']){await pg.exec('set role '+role);await assert.rejects(pg.query('select * from public.backup_auth_hash_page(0,500)'),/permission denied/);await pg.exec('reset role');}
 await pg.exec('set role service_role');const rows=(await pg.query('select * from public.backup_auth_hash_page(0,1)')).rows;assert.equal(rows.length,1);assert.equal(rows[0].password_hash,oldHash);const missing=(await pg.query('select * from public.backup_auth_hash_page(1,1)')).rows[0];assert.equal(missing.id,second);assert.equal(missing.password_hash,null);assert.throws(()=>validateAuthRecovery({format:'mpcs-auth-hashes-v1',users:[missing]}));await pg.exec('reset role');
 pass('Real PostgreSQL owner SQL installs idempotently; anon/authenticated cannot read hashes, service role can paginate, missing Auth accounts remain visible as errors');
}finally{await pg.close();}
const require=createRequire(import.meta.url),{buildSync,build}=createRequire(require.resolve('tsx/package.json'))('esbuild');const dir=mkdtempSync(join(process.cwd(),'.auth-backup-test-'));const originalFetch=globalThis.fetch;const keys=['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','NEXT_PUBLIC_SUPABASE_ANON_KEY'];const saved=keys.map(key=>process.env[key]);
try{
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://auth-backup.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-service-key';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='synthetic-public-key';
 buildSync({entryPoints:['src/app/api/backup/auth/route.ts'],bundle:true,platform:'node',format:'cjs',packages:'external',outfile:join(dir,'route.cjs'),logLevel:'silent'});const {POST}=require(join(dir,'route.cjs'));
 let root=true,missingSql=false,active=true,mfa=false,exportUsers=users;const target=new Map<string,any>([[first,{...users[0],password_hash:currentHash}]]);let upstream=0;
 globalThis.fetch=(async(input:any,init:RequestInit={})=>{const url=new URL(String(input));assert.equal(url.origin,'https://auth-backup.invalid');upstream++;if(url.pathname==='/auth/v1/user')return Response.json({id:first,...(mfa?{factors:[{status:'verified'}]}:{})});if(url.pathname==='/rest/v1/rpc/is_root_admin')return Response.json(root);if(url.pathname==='/rest/v1/profiles')return Response.json([{role:'superadmin',status:active?'active':'inactive'}]);if(url.pathname==='/rest/v1/backup_secrets')return Response.json([{value:'synthetic-cron-secret'}]);if(url.pathname==='/rest/v1/rpc/backup_auth_hash_page')return missingSql?new Response('{}',{status:404}):Response.json(exportUsers.slice(JSON.parse(String(init.body)).page_offset,JSON.parse(String(init.body)).page_offset+500));
 if(url.pathname.startsWith('/auth/v1/admin/users/')){const id=url.pathname.split('/').at(-1)!;return target.has(id)?Response.json(target.get(id)):new Response('{}',{status:404});}
 if(url.pathname==='/auth/v1/admin/users'&&init.method==='POST'){const body=JSON.parse(String(init.body));assert(!('password' in body));target.set(body.id,body);return Response.json(body);}
 if(url.pathname==='/rest/v1/rpc/record_admin_activity'){const event=JSON.parse(String(init.body));assert.equal(event.p_action,'AUTH_RESTORE_MISSING');assert(!JSON.stringify(event).includes(oldHash));return Response.json(true);}
 throw new Error('Unexpected fixture request '+url.pathname);
 }) as typeof fetch;
 const request=(body:any,headers:Record<string,string>={Authorization:'Bearer synthetic-root'})=>new NextRequest('https://app-fixture.invalid/api/backup/auth',{method:'POST',headers:{host:'app-fixture.invalid',origin:'https://app-fixture.invalid','content-type':'application/json',...headers},body:JSON.stringify(body)});
 assert.equal((await POST(request({action:'export',password:'fixture-archive-password'},{Authorization:''}))).status,401);assert.equal(upstream,0);
 root=false;assert.equal((await POST(request({action:'export',password:'fixture-archive-password'}))).status,403);root=true;
 pass('Auth endpoint denies anonymous and non-root callers before retrieving credentials');
 active=false;assert.equal((await POST(request({action:'export',password:'fixture-archive-password'}))).status,403);active=true;
 mfa=true;assert.equal((await POST(request({action:'export',password:'fixture-archive-password'}))).status,403);mfa=false;
 pass('Inactive root accounts and MFA-enrolled root sessions without verified AAL2 cannot export or restore Auth credentials');
 const exported=await POST(request({action:'export',password:'fixture-archive-password'}));assert.equal(exported.status,200);const value=await exported.json();assert.equal(value.count,2);assert(!JSON.stringify(value).includes(oldHash));assert(!JSON.stringify(value).includes(oldPassword));assert.equal((await openAuthRecovery(value.envelope,'fixture-archive-password')).users[0].password_hash,oldHash);assert(exported.headers.get('cache-control')?.includes('no-store'));
 pass('Verified root export returns encrypted hashes only, exact IDs/counts and private no-store headers');
 missingSql=true;assert.equal((await POST(request({action:'export',password:'fixture-archive-password'}))).status,409);missingSql=false;
 assert.equal((await POST(request({action:'export',password:'fixture-archive-password'},{'x-backup-secret':'wrong'}))).status,401);
 const cronExport=await POST(request({action:'export',password:'fixture-archive-password'},{'x-backup-secret':'synthetic-cron-secret'}));assert.equal(cronExport.status,200);
 assert.equal((await POST(request({action:'restore-missing',password:'fixture-archive-password'},{'x-backup-secret':'synthetic-cron-secret'}))).status,403);
 pass('Missing SQL stops full Auth export; exact cron secret can export but can never restore');
 const restore={action:'restore-missing',confirm:'RESTORE_MISSING_AUTH_ONLY',password:'fixture-archive-password',envelope:value.envelope,profileIds:users.map(u=>u.id),offset:0};
 assert.equal((await POST(request({...restore,confirm:'NO'}))).status,400);assert.equal((await POST(request({...restore,password:'wrong'}))).status,409);assert.equal(target.size,1);
 const imported=await POST(request(restore));assert.equal(imported.status,200);assert.deepEqual(await imported.json(),{created:1,preserved:1,auditRecorded:true,total:2,nextOffset:null});assert(await compare(oldPassword,target.get(second).password_hash));assert(await compare(currentPassword,target.get(first).password_hash));
 const repeat=await POST(request(restore));assert.equal((await repeat.json()).created,0);
 pass('Real restore endpoint uses explicit confirmation, rejects wrong password before writes, restores missing hashed credentials and preserves existing passwords on repeat');
 await build({entryPoints:['src/lib/backup-auth-client.ts'],bundle:true,platform:'node',format:'cjs',packages:'external',outfile:join(dir,'client.cjs'),logLevel:'silent',plugins:[{name:'fixture-session',setup(build:any){build.onResolve({filter:/lib\/supabase\/client$/},()=>({path:'fixture-session',namespace:'fixture'}));build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export async function authedClient(){return {auth:{getSession:async()=>({data:{session:{access_token:"synthetic-root"}}})}}}'}));}}]});
 const client=require(join(dir,'client.cjs'));const upstreamFetch=globalThis.fetch;
 globalThis.fetch=(async(input:any,init:RequestInit={})=>{if(String(input).includes('/api/backup/auth'))return POST(request(JSON.parse(String(init.body)),Object.fromEntries(new Headers(init.headers))));return upstreamFetch(input,init);}) as typeof fetch;
 const packets=await client.exportAuthPackets('fixture-archive-password',users.map(u=>u.id),'https://app-fixture.invalid','synthetic-cron-secret');assert.equal(packets.length,1);
 assert.deepEqual(await client.restoreAuthPackets(packets,'fixture-archive-password',users.map(u=>u.id)),{created:0,preserved:2});
 pass('Browser export/import helpers traverse real encrypted server endpoints with matching profile coverage and missing-only recovery, without reading plaintext hashes');
 exportUsers=Array.from({length:503},(_,i)=>({...users[0],id:`70000000-0000-4000-8000-${String(i).padStart(12,'0')}`,email:`fixture-${i}@members.mpcs.lk`}));
 const large=await client.exportAuthPackets('fixture-archive-password',exportUsers.map(u=>u.id),'https://app-fixture.invalid','synthetic-cron-secret');assert.equal(large.length,2);assert.equal(large[0].ids.length,500);assert.equal(large[1].ids.length,3);
 const largeRestore=await client.restoreAuthPackets(large,'fixture-archive-password',exportUsers.map(u=>u.id));assert.equal(largeRestore.created,503);assert.equal(largeRestore.preserved,0);
 pass('503 Auth users cross 500-user encrypted export packets and 20-user server import batches with exact recovery counts');
 // Each synthetic user has a distinct original password/hash. This verifies hashes,
 // not a real hosted GoTrue session or external provider behavior.
 const hundredPasswords=Array.from({length:100},(_,i)=>`synthetic-original-${i}-password`);
 exportUsers=await Promise.all(hundredPasswords.map(async(password,i)=>({...users[0],id:`71000000-0000-4000-8000-${String(i).padStart(12,'0')}`,email:`hundred-${i}@members.mpcs.lk`,password_hash:await hash(password,4)})));
 const hundredPackets=await client.exportAuthPackets('fixture-archive-password',exportUsers.map(u=>u.id),'https://app-fixture.invalid','synthetic-cron-secret');
 assert.deepEqual(await client.restoreAuthPackets(hundredPackets,'fixture-archive-password',exportUsers.map(u=>u.id)),{created:100,preserved:0});
 for(let i=0;i<100;i++){const recovered=target.get(exportUsers[i].id);assert.equal(recovered.id,exportUsers[i].id);assert.equal(recovered.email,exportUsers[i].email);assert(await compare(hundredPasswords[i],recovered.password_hash));assert(!(await compare('synthetic-wrong-password',recovered.password_hash)));}
 pass('100 distinct missing users traverse encrypted export + real restore endpoint; all 100 original passwords verify and wrong passwords fail (isolated, not hosted login)');
 assert.deepEqual(await client.restoreAuthPackets(hundredPackets,'fixture-archive-password',exportUsers.map(u=>u.id)),{created:0,preserved:100});
 pass('Second 100-user import preserves every existing account with zero duplicate creates or password changes');

}finally{globalThis.fetch=originalFetch;keys.forEach((key,i)=>saved[i]===undefined?delete process.env[key]:process.env[key]=saved[i]);rmSync(dir,{recursive:true,force:true});}
console.log(`\n${passed} Auth backup/restore tests passed (isolated SQL/HTTP/bcrypt; no production accounts read or changed).`);
