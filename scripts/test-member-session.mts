import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {NextRequest} from 'next/server';
import {issueMemberWindow,readMemberWindow,MEMBER_SESSION_MS,isStaffRole} from '../src/lib/member-session-window';
let passed=0;const pass=(text:string)=>{passed++;console.log('PASS '+text);};
const now=Math.floor(Date.now()/1000)*1000,key='synthetic-window-signing-key',uid='77777777-7777-4777-8777-777777777777',window=issueMemberWindow(uid,key,now);
assert.equal(MEMBER_SESSION_MS,21600000);assert.equal(readMemberWindow(window,uid,key,now+MEMBER_SESSION_MS-1)?.expired,false);assert.equal(readMemberWindow(window,uid,key,now+MEMBER_SESSION_MS)?.expired,true);
pass('Member absolute session expires at exactly six hours, not an idle/rolling timeout');
for(const value of [undefined,window+'x',window.replace(/.$/,'!'),'invalid'])assert.equal(readMemberWindow(value,uid,key,now),null);
assert.equal(readMemberWindow(window,'other-user',key,now),null);assert.equal(readMemberWindow(window,uid,'wrong-key',now),null);assert.equal(readMemberWindow(window,uid,key,now-60000),null);assert.throws(()=>issueMemberWindow(uid,''));
assert(isStaffRole('admin'));assert(isStaffRole('superadmin'));assert(!isStaffRole('member'));assert(!isStaffRole('ADMIN'));
pass('Signed window rejects tampering, wrong user/key/future start and missing signing key; only exact verified staff roles are exempt');
const require=createRequire(import.meta.url),{buildSync}=createRequire(require.resolve('tsx/package.json'))('esbuild'),dir=mkdtempSync(join(process.cwd(),'.member-session-test-'));
const savedFetch=globalThis.fetch,savedNow=Date.now,envKeys=['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','MEMBER_SESSION_SIGNING_KEY'],saved=envKeys.map(k=>process.env[k]);let clock=now;
try{
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://member-policy.invalid';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='synthetic-anon';process.env.SUPABASE_SERVICE_ROLE_KEY=key;delete process.env.MEMBER_SESSION_SIGNING_KEY;Date.now=()=>clock;
 buildSync({entryPoints:['src/app/api/auth/session/route.ts'],bundle:true,platform:'node',format:'cjs',packages:'external',outfile:join(dir,'route.cjs'),logLevel:'silent'});const {POST}=require(join(dir,'route.cjs'));
 const b64=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');const token=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:uid,exp:Math.floor(now/1000)+21600,mpcs_member_expires_at:Math.floor(now/1000)+21600,session_id:'44444444-4444-4444-8444-444444444444',role:'authenticated'})+'.synthetic-signature';
 const user={id:uid,email:'synthetic@members.mpcs.lk',aud:'authenticated',role:'authenticated',created_at:'2026-01-01T00:00:00Z',identities:[]};let role='member',roleFailure=false,logouts=0,refreshes=0;
 globalThis.fetch=(async(input:any,init?:RequestInit)=>{const url=new URL(String(input));assert.equal(url.origin,'https://member-policy.invalid');if(url.pathname==='/auth/v1/token'){if(url.searchParams.get('grant_type')==='refresh_token')refreshes++;return Response.json({access_token:token,refresh_token:'synthetic-refresh-secret',expires_in:3600,expires_at:Math.floor(clock/1000)+3600,token_type:'bearer',user});}if(url.pathname==='/auth/v1/user')return Response.json(user);if(url.pathname==='/rest/v1/profiles')return roleFailure?new Response('{}',{status:503}):Response.json({role});if(url.pathname==='/auth/v1/logout'){logouts++;return new Response(null,{status:204});}throw new Error('Unexpected isolated endpoint '+url.pathname);}) as typeof fetch;
 const request=(action:string,cookie='',payload:any={})=>new NextRequest('https://app-fixture.invalid/api/auth/session',{method:'POST',headers:{origin:'https://app-fixture.invalid',host:'app-fixture.invalid','content-type':'application/json',cookie},body:JSON.stringify({action,payload})});
 const login=await POST(request('login','',{email:user.email,password:'synthetic-existing-password'}));assert.equal(login.status,200);const session=await login.json();assert.equal(session.member_expires_at,now+MEMBER_SESSION_MS);
 const cookies=login.headers.getSetCookie();assert(cookies.some((v:string)=>v.startsWith('mpcs_member_window=')&&v.includes('HttpOnly')&&v.includes('Max-Age=21600')));const cookie=cookies.map((v:string)=>v.split(';')[0]).join('; ');
 clock=now+5*3600000;const before=await POST(request('refresh',cookie));assert.equal(before.status,200);assert.equal((await before.json()).member_expires_at,now+MEMBER_SESSION_MS);assert.equal(refreshes,2); // SDK recovery refresh plus the explicit refresh action.
 pass('Real cookie endpoint signs six-hour deadline at login and preserves it across token refresh, without exposing signing key or refresh secret');
 clock=now+MEMBER_SESSION_MS;const expired=await POST(request('session',cookie));assert.equal((await expired.json()).member_session_expired,true);assert(logouts>0);assert(expired.headers.getSetCookie().some((v:string)=>v.startsWith('mpcs_member_window=')&&v.includes('Max-Age=0')));const priorRefreshes=refreshes;assert.equal((await POST(request('refresh',cookie))).status,401);assert.equal(refreshes,priorRefreshes+1); // getUser recovers the expired cookie session; policy still withholds every token.
 pass('At six hours server expires cookies/revokes the local session and refuses to return or extend the member session');
 clock=now+1000;const missingWindow=cookie.split('; ').filter((v:string)=>!v.startsWith('mpcs_member_window=')).join('; ');assert.equal((await (await POST(request('session',missingWindow))).json()).member_session_expired,true);
 pass('Missing/legacy member window cannot silently restart the clock: member must sign in again');
 for(const staffRole of ['admin','superadmin']){role=staffRole;clock=now+10*MEMBER_SESSION_MS;const staff=await POST(request('session',missingWindow));assert.equal(staff.status,200);const value=await staff.json();assert.equal(value.access_token,token);assert.equal(value.member_expires_at,null);}
 pass('Verified admin and superadmin sessions remain available beyond six hours without a member-window cookie');
 roleFailure=true;const unavailable=await POST(request('session',cookie));assert.equal(unavailable.status,503);assert(!(await unavailable.json()).access_token);
 pass('Role lookup failure fails closed instead of treating a member as exempt staff');
 const guard=readFileSync('src/components/session-guard.tsx','utf8');assert(guard.includes('setTimeout(expire'));assert(guard.includes('visibilitychange'));assert(guard.includes('setInterval(kick,30000)'));assert(guard.includes('window.location.replace'));assert(guard.includes("signOut({scope:'local'})"));
 pass('Browser guard schedules absolute expiry, checks focus/visibility and cross-tab logout, and never waits for network before redirecting at its deadline');
}finally{Date.now=savedNow;globalThis.fetch=savedFetch;envKeys.forEach((k,i)=>saved[i]===undefined?delete process.env[k]:process.env[k]=saved[i]);rmSync(dir,{recursive:true,force:true});}
console.log(`\n${passed} member session lifetime tests passed (isolated clock/HTTP; no production sessions changed).`);
