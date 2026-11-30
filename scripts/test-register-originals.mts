import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { preserveRegisterOriginal, MAX_REGISTER_ORIGINAL_BYTES } from '../src/lib/register-originals';
import { verifyRegisterOriginals } from '../src/lib/register-originals-backup';
import { separateBackupSqlSources, buildExternalRecoveryInventory } from '../src/lib/backup-sql-files';
let passed=0;const pass=(message:string)=>{passed++;console.log('PASS '+message);};
const workbook=new File([new Uint8Array([80,75,3,4,0,255,17,12])],'Original සිංහල.xlsm',{type:'application/vnd.ms-excel.sheet.macroEnabled.12'});
const stored=new Map<string,Uint8Array>();let uploads=0,fail=false;
const client={storage:{from:(bucket:string)=>{assert.equal(bucket,'register-originals');return {
 upload:async(key:string,file:Blob,opts:any)=>{uploads++;assert.equal(opts.upsert,true);if(fail)return {error:{message:'denied'}};stored.set(key,new Uint8Array(await file.arrayBuffer()));return {error:null};},
 getPublicUrl:(key:string)=>({data:{publicUrl:'https://originals.invalid/storage/v1/object/public/'+bucket+'/'+key}}),
};}}};
const metadata=await preserveRegisterOriginal(client,workbook,'member');assert.equal(metadata.original_file_name,workbook.name);assert.equal(metadata.original_file_size,workbook.size);assert.match(metadata.original_sha256,/^[a-f0-9]{64}$/);assert(metadata.original_file_url.includes('/object/authenticated/register-originals/member/'));assert(!metadata.original_file_url.includes('?'));assert.deepEqual([...stored.values()][0],new Uint8Array(await workbook.arrayBuffer()));
pass('Original workbook name, exact bytes/size/hash and durable private locator are preserved without parsing/reconstructing the file');
assert.deepEqual(await preserveRegisterOriginal(client,workbook,'member'),metadata);assert.equal(stored.size,1);
pass('Repeated identical original upload uses a content-addressed key without duplicate objects');
for(const file of [new File([],'empty.xlsx'),new File(['bad'],'code.html'),new File([new Uint8Array(MAX_REGISTER_ORIGINAL_BYTES+1)],'large.xlsx')])await assert.rejects(preserveRegisterOriginal(client,file,'member'),/at most/);
assert.equal(uploads,2);fail=true;await assert.rejects(preserveRegisterOriginal(client,workbook,'voter'),/existing register rows have not been cleared/);fail=false;
pass('Unsupported, empty and oversized originals fail before upload; storage failure stops the caller before register deletion');
const media=[...stored].map(([key,bytes])=>({path:'site-buckets/register-originals/'+key,b64:Buffer.from(bytes).toString('base64')}));
await verifyRegisterOriginals([metadata],media);await verifyRegisterOriginals([{original_file_url:null}],[]);await verifyRegisterOriginals([{}],[]);
await assert.rejects(verifyRegisterOriginals([metadata],[]),/missing/);await assert.rejects(verifyRegisterOriginals([{...metadata,original_sha256:'0'.repeat(64)}],media),/hash mismatch/);await assert.rejects(verifyRegisterOriginals([{...metadata,original_file_size:1}],media),/hash mismatch/);await assert.rejects(verifyRegisterOriginals([{...metadata,original_file_url:metadata.original_file_url.replace('register-originals','site-images')}],media),/metadata/);
pass('Original metadata is checked against actual bytes/hash before restore; missing/tampered originals fail while legacy uploads remain supported');
const schema=readFileSync('supabase/schema.sql','utf8');const block=schema.slice(schema.indexOf('-- Private workbook storage:'),schema.indexOf('-- system settings\n'));
const pg=new PGlite();try{
 await pg.exec(`create role authenticated; create role anon; create schema storage;create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(id text,bucket_id text);alter table storage.objects enable row level security;grant usage on schema storage,public to authenticated,anon;grant select,insert,update,delete on storage.objects to authenticated,anon;create function public.is_admin() returns boolean language sql stable as $$select coalesce(current_setting('fixture.admin',true),'no')='yes'$$;`);
 await pg.exec(block);await pg.exec(block);assert.equal((await pg.query("select public from storage.buckets where id='register-originals'")).rows[0].public,false);
 await pg.exec("insert into storage.objects values('private-workbook','register-originals');set role anon;");assert.equal((await pg.query('select * from storage.objects')).rows.length,0);await pg.exec('reset role;set role authenticated');assert.equal((await pg.query('select * from storage.objects')).rows.length,0);await pg.exec("select set_config('fixture.admin','yes',false)");assert.equal((await pg.query('select * from storage.objects')).rows.length,1);await pg.exec("insert into storage.objects values('admin-upload','register-originals')");
 await pg.exec("reset role;create table public.data_files(id text primary key)");const alters=schema.slice(schema.indexOf('-- PRIVATE REGISTER ORIGINALS'),schema.indexOf('create table if not exists public.data_imports'));await pg.exec(alters);await pg.exec(alters);await pg.query('select original_file_url,original_file_name,original_file_size,original_sha256 from public.data_files');
}finally{await pg.close();}
pass('Canonical private bucket policies deny anonymous/ordinary-member reads and allow admins; bucket/column upgrade is idempotent in real embedded PostgreSQL');
const a='-- canonical\nselect 1;\n',b='-- timer\nselect 2;\n';const combined=a+'\n\n-- BEGIN BACKUP SQL SOURCE: supabase/timer.sql\n'+b+'\n-- END BACKUP SQL SOURCE: supabase/timer.sql\n';
assert.deepEqual(separateBackupSqlSources(combined),[{path:'supabase/schema.sql',content:a},{path:'supabase/timer.sql',content:b}]);assert.deepEqual(separateBackupSqlSources(a),[{path:'supabase/schema.sql',content:a}]);
for(const invalid of [combined.replaceAll('supabase/timer.sql','supabase/../timer.sql'),combined+'unmarked',combined.replace('-- END BACKUP SQL SOURCE:','-- wrong:'),combined+combined.slice(a.length)])assert.throws(()=>separateBackupSqlSources(invalid));
pass('Individual SQL archive extraction preserves exact original bytes and rejects traversal, duplicate sources and malformed boundaries without executing SQL');
const inventory=buildExternalRecoveryInventory();assert.equal(inventory.automaticExecution,false);assert.equal(inventory.manualOnly.find(item=>item.item==='hosting-environment')?.included,false);assert.equal(inventory.manualOnly.find(item=>item.item==='domain-dns-tls')?.included,false);
pass('External-service recovery inventory truthfully flags unavailable provider/env/DNS objects rather than claiming they were exported');
const page=readFileSync('src/app/admin/data/page.tsx','utf8');const start=page.indexOf('async function upload()');assert(page.indexOf('await preserveRegisterOriginal',start)<page.indexOf('Clearing existing list',start));assert(page.includes('...original'));assert(page.includes('original_file_url,original_file_name,original_file_size,original_sha256'));
pass('Manual register importer preserves originals and checks target columns before destructive replacement; original metadata is saved with the register');
console.log(`\n${passed} original workbook / separate SQL recovery tests passed (isolated; no live storage/database writes).`);
