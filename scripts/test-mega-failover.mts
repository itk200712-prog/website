import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {NextRequest} from 'next/server';
import {MEGA_ACCOUNTS_KEY,readMegaAccounts,mergeMegaAccounts,accountViews,type MegaAccount} from '../src/lib/mega-accounts';
import {uploadMegaWithFailover,MegaFailoverError,type MegaNode,type MegaSession} from '../src/lib/mega-backup-server';
const a:MegaAccount={id:'a',email:'a@example.invalid',password:'  synthetic-secret-A  ',folder:'MPCS Backups',enabled:true};
const b:MegaAccount={...a,id:'b',email:'b@example.invalid',password:'synthetic-secret-B',folder:'Secondary'};
const c:MegaAccount={...b,id:'c',email:'c@example.invalid'};
let passed=0;const pass=(s:string)=>{passed++;console.log('PASS '+s);};
assert.deepEqual(readMegaAccounts([{key:'mega_email',value:' a@example.invalid '},{key:'mega_password',value:a.password}]),[{...a,id:'legacy'}]);
assert.deepEqual(readMegaAccounts([{key:MEGA_ACCOUNTS_KEY,value:'[]'},{key:'mega_email',value:a.email},{key:'mega_password',value:a.password}]),[]);
assert.throws(()=>readMegaAccounts([{key:MEGA_ACCOUNTS_KEY,value:'corrupt'}]));
assert.equal(mergeMegaAccounts([{...a,password:''}],[a])[0].password,a.password);
assert.equal(mergeMegaAccounts([{...a,password:' new password bytes '}],[a])[0].password,' new password bytes ');
assert.throws(()=>mergeMegaAccounts([{...a,email:b.email,password:''}],[a]));
assert.throws(()=>mergeMegaAccounts([a,{...b,email:a.email.toUpperCase()}],[]));
assert.throws(()=>mergeMegaAccounts([a,{...b,id:a.id}],[]));
assert.throws(()=>mergeMegaAccounts([{...a,folder:'../bad'}],[]));
assert.throws(()=>mergeMegaAccounts(Array.from({length:51},()=>a),[]));
assert(!JSON.stringify(accountViews([a])).includes(a.password));
pass('Legacy credentials preserved byte-for-byte; explicit empty overrides legacy; corrupt/duplicate/invalid configs fail closed; blank password retains only matching identity; GET view contains no secrets');
const zip=Buffer.from('Complete encrypted archive fixture — සියල්ල');
type Mode='ok'|'quota'|'login'|'upload'|'corrupt'|'size'|'verify'|'retention';
const opened:string[]=[],closed:string[]=[],uploads:{id:string;bytes:Buffer}[]=[],created:string[]=[],deleted:string[]=[];
function factory(modes:Record<string,Mode>,oldFiles=false){return async(account:MegaAccount):Promise<MegaSession>=>{
 opened.push(account.id);const mode=modes[account.id]??'ok';if(mode==='login')throw Error('login failed with '+account.password);
 const folder={name:account.folder,directory:true,children:[]} as unknown as MegaNode;
 if(oldFiles)folder.children=Array.from({length:4},(_,i)=>({name:'mpcs-full-backup-old-'+i,directory:false,timestamp:i,delete:async()=>{if(mode==='retention')throw Error('denied');deleted.push(account.id+':'+i);}})) as MegaNode[];
 folder.upload=(_opts,bytes)=>({complete:(async()=>{uploads.push({id:account.id,bytes});if(mode==='upload')throw Error('upload failed '+account.password);const n={name:_opts.name,directory:false,size:mode==='size'?0:bytes.length,download:()=>({async *[Symbol.asyncIterator](){if(mode==='verify')throw Error('verify denied');yield mode==='corrupt'?Buffer.alloc(bytes.length,1):bytes;}})} as unknown as MegaNode;folder.children!.push(n);return n;})()});
 const root={name:'root',directory:true,children:[],mkdir:async()=>{created.push(account.id);(root.children as MegaNode[]).push(folder);return folder;}} as unknown as MegaNode;
 return {root,getAccountInfo:async()=>({spaceUsed:mode==='quota'?1000:0,spaceTotal:1000}),close:async()=>{closed.push(account.id);}};
};}
function reset(){opened.length=closed.length=uploads.length=created.length=deleted.length=0;}
reset();const first=await uploadMegaWithFailover([a,b],null,'mpcs-full-backup-now.zip',zip,3,factory({a:'quota'}));assert.equal(first.accountId,'b');assert.deepEqual(opened,['a','b']);assert.deepEqual(created,['b']);assert.equal(first.attempts[0].reason,'storage_or_transfer_limit');assert.equal(first.sha256,createHash('sha256').update(zip).digest('hex'));assert.equal(uploads[0].bytes,zip);assert.deepEqual(closed,['a','b']);assert.equal(deleted.length,0);
pass('Full account fails before upload/delete; next account creates own folder, uploads the SAME complete ZIP and verifies SHA-256; sessions close');
reset();await uploadMegaWithFailover([a,b,c],first.accountId,'mpcs-full-backup-next.zip',zip,3,factory({}));assert.deepEqual(opened,['b']);
pass('Next scheduled run starts with last verified account, not known-full first account');
for(const mode of ['login','upload','corrupt','size','verify'] as Mode[]){reset();const r=await uploadMegaWithFailover([a,b],null,'mpcs-full-backup-test.zip',zip,3,factory({a:mode},true));assert.equal(r.accountId,'b');assert.equal(r.attempts[0].status,'failed');assert(!JSON.stringify(r.attempts).includes(a.password));assert(!deleted.some(id=>id.startsWith('a:')));if(uploads.length>1)assert(uploads.every(u=>u.bytes===zip));}
pass('Auth/upload/name-size/readback/hash failures fall through; no raw provider error/password leaks and no failed-account retention deletion');
reset();await assert.rejects(uploadMegaWithFailover([a,b],null,'mpcs-full-backup.zip',zip,3,factory({a:'quota',b:'quota'})),(e:unknown)=>e instanceof MegaFailoverError&&e.attempts.length===2);assert.deepEqual(opened,['a','b']);assert.equal(deleted.length,0);
reset();await assert.rejects(uploadMegaWithFailover([{...a,enabled:false}],null,'x',zip,3,factory({})),MegaFailoverError);assert.equal(opened.length,0);
reset();const cleanup=await uploadMegaWithFailover([a],null,'mpcs-full-backup-new.zip',zip,2,factory({a:'retention'},true));assert(cleanup.warnings.includes('retention_cleanup_failed'));assert.equal(cleanup.attempts[0].status,'success');
pass('All-full/disabled stop without cycles or false success; existing retention executes only after verified success and cleanup failure is visible');
// Isolated endpoint fixtures: no production requests or real MEGA accounts.
process.env.NEXT_PUBLIC_SUPABASE_URL='https://mega-fixture.invalid';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='fixture-anon';process.env.SUPABASE_SERVICE_ROLE_KEY='fixture-service';
const originalFetch=globalThis.fetch;let role='superadmin',status='active',dbFail=false;let stored=[{key:MEGA_ACCOUNTS_KEY,value:JSON.stringify([a,b])}],audit=0;
globalThis.fetch=(async(url:any,init?:RequestInit)=>{const u=new URL(String(url));assert.equal(u.origin,'https://mega-fixture.invalid','Unexpected outbound request');
 if(u.pathname==='/auth/v1/user')return Response.json({id:'11111111-1111-4111-8111-111111111111'});
 if(u.pathname==='/rest/v1/profiles')return Response.json([{role,status}]);
 if(u.pathname==='/rest/v1/system_settings')return Response.json([]);
 if(u.pathname==='/rest/v1/rpc/record_admin_activity'){audit++;return Response.json(true);}
 if(u.pathname==='/rest/v1/backup_secrets'){if(dbFail)return new Response('',{status:503});if(init?.method==='POST'){stored=JSON.parse(String(init.body));return new Response(null,{status:204});}return Response.json(stored);}
 throw Error('Unexpected fixture path '+u.pathname);
}) as typeof fetch;
try{
 const {GET,POST}=await import('../src/app/api/admin/mega-accounts/route');
 const req=(method='GET',body?:object,auth=true,origin='https://admin-fixture.invalid')=>new NextRequest('https://admin-fixture.invalid/api/admin/mega-accounts',{method,headers:{...(auth?{Authorization:'Bearer synthetic-user-token'}:{}),Origin:origin},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await GET(req('GET',undefined,false))).status,403);role='member';assert.equal((await GET(req())).status,403);role='admin';assert.equal((await GET(req())).status,403);role='superadmin';status='disabled';assert.equal((await GET(req())).status,403);status='active';
 const get=await GET(req());assert.equal(get.status,200);assert(get.headers.get('cache-control')?.includes('no-store'));const view=await get.json();assert(!JSON.stringify(view).includes(a.password));assert.equal(view.accounts[0].hasPassword,true);
 assert.equal((await POST(req('POST',{revision:view.revision,accounts:[]},true,'https://evil.invalid'))).status,403);
 assert.equal((await POST(req('POST',{revision:'stale',accounts:[]}))).status,409);
 assert.equal((await POST(req('POST',{revision:view.revision,accounts:[{...a,email:b.email,password:''}]}))).status,400);
 const saved=await POST(req('POST',{revision:view.revision,accounts:[{...b,password:''},{...a,password:''}]}));assert.equal(saved.status,200);assert(!JSON.stringify(await saved.json()).includes(a.password));assert.equal(readMegaAccounts(stored)[1].password,a.password);assert.equal(audit,1);
 dbFail=true;assert.equal((await GET(req())).status,503);dbFail=false;
 pass('Real settings endpoint rejects unauthenticated/member/admin/inactive/cross-origin/stale/invalid saves; superadmin can reorder with blank-password preservation, no secret echoes, Activities recorded, DB errors fail closed');
}finally{globalThis.fetch=originalFetch;}
console.log(`\n${passed} MEGA failover/config/security behavioral groups passed; no live uploads or database writes.`);
