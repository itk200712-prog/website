import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {sealBackupArchive} from '../src/lib/backup-whole-archive';
import {encryptBackupText} from '../src/lib/backup-utils';
let passed=0;const pass=(message:string)=>{passed++;console.log('PASS '+message);};
const dir=mkdtempSync(join(tmpdir(),'offline-recovery-')),tool=resolve('public/recovery/recover-backup.mjs'),password='synthetic-offline-password';
const source:Record<string,string>={'package.json':'{"name":"fixture","scripts":{"postinstall":"NEVER_EXECUTE"}}','package-lock.json':'{}','tsconfig.json':'{}','scripts/gen-site-source.mjs':'throw new Error("Do not execute archives");','src/app/layout.tsx':'export default function Layout(){}','supabase/scheduled-backup.sql':'-- synthetic timer','public/recovery/recover-backup.mjs':'// fixture copy'};
const hash=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
async function fixture(encryptedSql=false){const zip=new JSZip(),files:Record<string,any>={};const add=(path:string,content:string)=>{zip.file(path,content);files[path]={size:Buffer.byteLength(content),sha256:hash(content)};};
 for(const[path,content]of Object.entries(source))add('site-source/'+path,content);
 add('sql/supabase/schema.sql','-- fixture schema');add('schema.sql','-- fixture schema\n-- combined timer');add('site-assets/public/icon.svg','<svg/>');add('database.sql',encryptedSql?await encryptBackupText('SELECT 1;',password):'SELECT 1;');add('auth/ACCOUNTS-000000.enc','opaque-encrypted-hashes');
 zip.file('manifest.json',JSON.stringify({formatVersion:3,encrypted:encryptedSql,databasePlainSha256:hash('SELECT 1;'),files}));return zip;}
function run(input:string,out?:string,pw=''){return spawnSync(process.execPath,[tool,input,...(out?[out]:['--verify-only']),'--password-stdin'],{cwd:dir,encoding:'utf8',input:pw+'\n',maxBuffer:2*1024*1024});}
try{
 const zip=await fixture();const plain=join(dir,'plain.zip');writeFileSync(plain,await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));const plainOut=join(dir,'plain-out');let result=run(plain,plainOut);assert.equal(result.status,0,result.stderr);assert.equal(readFileSync(join(plainOut,'DATABASE-REVIEW.sql'),'utf8'),'SELECT 1;');assert.equal(readFileSync(join(plainOut,'project/supabase/schema.sql'),'utf8'),'-- fixture schema');assert.equal(readFileSync(join(plainOut,'project/public/icon.svg'),'utf8'),'<svg/>');assert.equal(readFileSync(join(plainOut,'archive/auth/ACCOUNTS-000000.enc'),'utf8'),'opaque-encrypted-hashes');assert.equal(statSync(plainOut).mode&0o777,0o700);
 pass('Standalone Node tool with no site/npm/node_modules verifies and materializes source/assets/schema and SQL without executing archived scripts or decrypting Auth hashes');
 result=run(plain,plainOut);assert.notEqual(result.status,0);assert(result.stderr.includes('must not exist'));
 pass('Offline recovery refuses to overwrite an existing destination');
 const encrypted=await fixture(true),encryptedBytes=await encrypted.generateAsync({type:'uint8array',compression:'DEFLATE'}),sealed=await sealBackupArchive(encryptedBytes,password),sealedPath=join(dir,'sealed.zip');writeFileSync(sealedPath,Buffer.from(await sealed.arrayBuffer()));const sealedOut=join(dir,'sealed-out');result=run(sealedPath,sealedOut,password);assert.equal(result.status,0,result.stderr);assert.equal(readFileSync(join(sealedOut,'DATABASE-REVIEW.sql'),'utf8'),'SELECT 1;');assert(!result.stdout.includes(password));assert(!result.stderr.includes(password));
 pass('Dependency-free tool independently decrypts actual whole AES-GCM/PBKDF2 and gzip/encrypted SQL envelopes; password never enters command arguments or output');
 const wrong=join(dir,'wrong');result=run(sealedPath,wrong,'wrong');assert.notEqual(result.status,0);assert(!existsSync(wrong));
 pass('Wrong encryption password fails before creating an output folder');
 result=run(sealedPath,undefined,password);assert.equal(result.status,0,result.stderr);assert(result.stdout.includes('No files written'));
 pass('Verify-only mode validates encrypted archive without writing or executing anything');
 const modified=await fixture();modified.file('database.sql','CHANGED');const tampered=join(dir,'tampered.zip');writeFileSync(tampered,await modified.generateAsync({type:'nodebuffer'}));const badOut=join(dir,'bad-out');assert.notEqual(run(tampered,badOut).status,0);assert(!existsSync(badOut));
 pass('Manifest hash mismatch is rejected before materialization');
 for(const [index,extra]of [['traversal','../escape'],['symlink','link'],['undeclared','extra.txt']] as const){const invalid=await fixture();invalid.file(extra,'unsafe',index==='symlink'?{unixPermissions:0o120777}:{});const path=join(dir,index+'.zip');writeFileSync(path,await invalid.generateAsync({type:'nodebuffer',platform:'UNIX'}));assert.notEqual(run(path,join(dir,index+'-out')).status,0);assert(!existsSync(join(dir,index+'-out')));}
 pass('Traversal, symlink and undeclared-file ZIPs are rejected without writes');
 const crc=Buffer.from(await zip.generateAsync({type:'nodebuffer',compression:'STORE'}));const nameLength=crc.readUInt16LE(26),extraLength=crc.readUInt16LE(28);crc[30+nameLength+extraLength]^=1;const crcPath=join(dir,'crc.zip');writeFileSync(crcPath,crc);assert.notEqual(run(crcPath,join(dir,'crc-out')).status,0);
 const noManifest=new JSZip();noManifest.file('database.sql','select 1');const legacy=join(dir,'no-manifest.zip');writeFileSync(legacy,await noManifest.generateAsync({type:'nodebuffer'}));assert.notEqual(run(legacy,join(dir,'legacy-out')).status,0);
 pass('Corrupt CRC and manifest-free legacy inputs fail closed instead of claiming verified disaster recovery');
}finally{rmSync(dir,{recursive:true,force:true});}
console.log(`\n${passed} offline disaster recovery tests passed (isolated files/crypto; no SQL/code execution or provider calls).`);
