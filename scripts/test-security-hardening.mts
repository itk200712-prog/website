import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { NextRequest } from 'next/server';
import { PGlite } from '@electric-sql/pglite';
import JSZip from 'jszip';
import { newPasswordError } from '../src/lib/password-policy';
import { sealBackupArchive, openBackupArchive, WHOLE_ARCHIVE_PATH } from '../src/lib/backup-whole-archive';
import { sha256Hex } from '../src/lib/backup-utils';
let passed=0; const pass=(name:string)=>{passed++; console.log('PASS '+name);};
assert(newPasswordError('short')); assert(newPasswordError('password123456')); assert(newPasswordError('a'.repeat(12)));assert(newPasswordError('සි'.repeat(30)));
assert.equal(newPasswordError('A long unique fixture passphrase!'),null);
pass('New passwords require 12 characters, reject weak patterns/control characters and enforce bcrypt UTF-8 byte limits');
const authSource=readFileSync('src/lib/auth.ts','utf8'), clientSource=readFileSync('src/lib/supabase/client.ts','utf8');
assert(!authSource.includes('encodePw'));assert(!authSource.includes('decodePw'));assert(!authSource.includes('password_display:'));
assert(!clientSource.includes('localStorage.setItem'));assert(clientSource.includes('refresh_token')&&clientSource.includes('sessionFetch'));assert(!readFileSync('src/app/signin/page.tsx','utf8').includes('mpcs_at'));
for(const path of ['src/app/admin/profile/page.tsx','src/app/dashboard/page.tsx','src/app/admin/members/page.tsx'])assert(!/decodePw|encodePw|currentPw/.test(readFileSync(path,'utf8')));
pass('App no longer writes/displays reversible passwords or persists access/refresh tokens in localStorage');
const pg=new PGlite();try{
 await pg.exec(`create table public.profiles(id text primary key,password_display text,full_name text);insert into profiles values('legacy','b2xkIHBhc3N3b3Jk','Legacy');`);
 const migration=readFileSync('supabase/schema.sql','utf8').split('-- PASSWORD PRIVACY HARDENING START')[1].split('-- PASSWORD PRIVACY HARDENING END')[0];
 await pg.exec(migration);await pg.exec(migration);
 assert.equal((await pg.query('select password_display from profiles')).rows[0].password_display,'');
 await pg.exec(`insert into profiles values('imported','bGVnYWN5IGltcG9ydA==','Imported');update profiles set password_display='cmVpbnRyb2R1Y2Vk',full_name='Updated' where id='legacy';`);
 const rows=(await pg.query('select * from profiles')).rows;assert.equal(rows.length,2);assert(rows.every(row=>row.password_display===''));assert(rows.some(row=>row.full_name==='Updated'));
 pass('Owner SQL is idempotent: clears legacy password copies, blocks reintroduction by old restores, and preserves account rows/unrelated updates');
}finally{await pg.close();}
const inner=new JSZip();const payload='INSERT INTO public.system_settings(key,value) VALUES (\'fixture\',\'private\');';
inner.file('database.sql',payload);inner.file('Members-Register.csv','private fixture NIC');inner.file('schema.sql','private schema fixture');
const files:Record<string,any>={};for(const [name,entry]of Object.entries(inner.files)){const bytes=await entry.async('uint8array');files[name]={size:bytes.length,sha256:await sha256Hex(bytes)};}
inner.file('manifest.json',JSON.stringify({formatVersion:3,encrypted:false,files}));
const sealed=await sealBackupArchive(await inner.generateAsync({type:'uint8array'}),'fixture-only-passphrase');
const outer=await JSZip.loadAsync(await sealed.arrayBuffer());assert.deepEqual(Object.keys(outer.files),[WHOLE_ARCHIVE_PATH]);
await assert.rejects(openBackupArchive(sealed),/password/i);await assert.rejects(openBackupArchive(sealed,'wrong'),/password|corrupt/);
const reopened=await openBackupArchive(sealed,'fixture-only-passphrase');assert.equal(await reopened.file('Members-Register.csv')!.async('string'),'private fixture NIC');
assert.equal(await reopened.file('schema.sql')!.async('string'),'private schema fixture');
pass('Whole-archive encryption hides register extracts, schema and manifest; correct password recovers exact bytes, missing/wrong password fails');
const altered=await outer.file(WHOLE_ARCHIVE_PATH)!.async('uint8array');altered[altered.length-1]^=1;outer.file(WHOLE_ARCHIVE_PATH,altered);
await assert.rejects(openBackupArchive(await outer.generateAsync({type:'uint8array'}),'fixture-only-passphrase'),/password|corrupt/);
pass('Tampered whole-archive ciphertext fails authentication before any restore');
outer.file('Members-Register.csv','plaintext leak');await assert.rejects(openBackupArchive(await outer.generateAsync({type:'uint8array'}),'fixture-only-passphrase'),/plaintext/);
pass('Unexpected plaintext siblings beside whole-archive ciphertext are rejected');
const require=createRequire(import.meta.url);const {buildSync}=createRequire(require.resolve('tsx/package.json'))('esbuild');const dir=mkdtempSync(join(process.cwd(),'.hardening-test-'));
const previousFetch=globalThis.fetch;const envKeys=['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','NODE_ENV','SUPABASE_SERVICE_ROLE_KEY'];const saved=envKeys.map(key=>process.env[key]);
try{
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://auth-fixture.invalid';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='synthetic-anon';process.env.NODE_ENV='production';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-session-signing-key';
 buildSync({entryPoints:['src/app/api/auth/session/route.ts'],bundle:true,platform:'node',format:'cjs',packages:'external',outfile:join(dir,'route.cjs'),logLevel:'silent'});
 const {POST}=require(join(dir,'route.cjs'));
 const id='77777777-7777-4777-8777-777777777777';const b64=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const token=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:id,exp:Math.floor(Date.now()/1000)+3600,mpcs_member_expires_at:Math.floor(Date.now()/1000)+21600,session_id:'44444444-4444-4444-8444-444444444444',role:'authenticated'})+'.fixture-signature';
 const realRefresh=['fixture','refresh','secret'].join('-');const user={id,email:'fixture@members.mpcs.lk',aud:'authenticated',role:'authenticated',created_at:'2026-01-01T00:00:00Z',identities:[]};
 let calls=0,seenPassword='';globalThis.fetch=(async(input:any,init?:RequestInit)=>{
  const url=new URL(String(input));assert.equal(url.origin,'https://auth-fixture.invalid','Unexpected outbound network');calls++;
  if(url.pathname==='/auth/v1/token'){const body=JSON.parse(String(init?.body));if(body.password)seenPassword=body.password;return Response.json({access_token:token,refresh_token:realRefresh,expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user});}
  if(url.pathname==='/auth/v1/user'){if(init?.method==='PUT')return Response.json(user);return Response.json(user);}
  if(url.pathname==='/rest/v1/profiles')return Response.json({role:'member'});
  if(url.pathname==='/auth/v1/logout')return new Response(null,{status:204});
  throw new Error('Unexpected fixture URL '+url.pathname);
 }) as typeof fetch;
 const request=(action:string,payload:any={},cookie='',origin='https://app-fixture.invalid')=>new NextRequest('https://app-fixture.invalid/api/auth/session',{method:'POST',headers:{origin,host:'app-fixture.invalid','content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify({action,payload})});
 assert.equal((await POST(request('login',{email:'fixture',password:'existing-short'},'','https://evil.invalid'))).status,403);assert.equal(calls,0);
 assert.equal((await POST(new NextRequest('https://app-fixture.invalid/api/auth/session',{method:'POST',body:'{}'}))).status,403);
 pass('Credential endpoint denies cross-origin and missing-origin requests before Auth side effects');
 for(const action of ['signup','update'])assert.equal((await POST(request(action,{email:'fixture',password:'short'}))).status,400);assert.equal(calls,0);
 pass('Server credential endpoint rejects weak new/reset passwords before upstream writes');
 const login=await POST(request('login',{email:'fixture@members.mpcs.lk',password:'existing-short'}));assert.equal(login.status,200);
 const body=await login.json();assert.equal(seenPassword,'existing-short');assert.equal(body.access_token,token);assert.notEqual(body.refresh_token,realRefresh);assert(!JSON.stringify(body).includes(realRefresh));
 const setCookies=login.headers.getSetCookie();assert(setCookies.length);assert(setCookies.every((value:string)=>/HttpOnly/i.test(value)&&/Secure/i.test(value)&&/SameSite=lax/i.test(value)));
 const cookie=setCookies.map((value:string)=>value.split(';')[0]).join('; ');
 pass('Existing short-password login remains supported; real refresh secret goes only into HttpOnly/Secure/SameSite cookies, never JSON');
 const reload=await POST(request('session',{},cookie));const session=await reload.json();assert.equal(reload.status,200);assert.equal(session.user.id,id);assert.equal(session.refresh_token,'server-managed-http-only');
 const refreshed=await POST(request('refresh',{},cookie));assert.equal(refreshed.status,200);assert.equal((await refreshed.json()).refresh_token,'server-managed-http-only');
 pass('Page reload and refresh recover a verified session from server cookies without any browser-persisted refresh secret');
 const changed=await POST(request('update',{password:'A new long fixture passphrase!'},cookie));assert.equal(changed.status,200);
 const loggedOut=await POST(request('logout',{},cookie));assert.equal(loggedOut.status,200);assert(loggedOut.headers.getSetCookie().some((value:string)=>/Max-Age=0/i.test(value)));
 pass('Strong password update and logout work through cookie auth; logout expires server session cookies');
}finally{globalThis.fetch=previousFetch;envKeys.forEach((key,i)=>saved[i]===undefined?delete process.env[key]:process.env[key]=saved[i]);rmSync(dir,{recursive:true,force:true});}
console.log(`\n${passed} security hardening tests passed (isolated fixtures; no production writes).`);
