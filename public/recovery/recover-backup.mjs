#!/usr/bin/env node
// Standalone offline recovery, Node.js 20+. Built-ins only; no npm, site or API required.
// ONLY verifies/decrypts/materializes files. NEVER executes archived JS, SQL, npm or shell.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { inflateRawSync, gunzipSync } from 'node:zlib';
import { createHash, pbkdf2Sync, createDecipheriv } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const MAX_FILE=256*1024*1024, MAX_TOTAL=1024*1024*1024;
const magic=Buffer.from('MPCS-WHOLE-ARCHIVE-V1\n');
const safe=name=>typeof name==='string' && !!name && !name.startsWith('/') && !/[\x00-\x1f\\:]/.test(name) && name.split('/').every(part=>part && part!=='.' && part!=='..');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function need(ok,message){if(!ok)throw new Error(message);}
const crcTable=Uint32Array.from({length:256},(_,value)=>{let crc=value;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);return crc>>>0;});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];return (crc^0xffffffff)>>>0;}

export function readZip(bytes){
  need(bytes.length>=22 && bytes.length<=MAX_TOTAL,'ZIP size outside recovery safety limits');
  let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50 && i+22+bytes.readUInt16LE(i+20)===bytes.length){end=i;break;}
  need(end>=0,'ZIP directory missing');
  const count=bytes.readUInt16LE(end+10), size=bytes.readUInt32LE(end+12), start=bytes.readUInt32LE(end+16);
  need(bytes.readUInt16LE(end+4)===0 && bytes.readUInt16LE(end+6)===0 && bytes.readUInt16LE(end+8)===count,'Multi-volume ZIP not supported');
  need(count<=20000 && start+size===end,'ZIP64/oversized/invalid directory not supported');
  const files=new Map();let at=start,total=0;
  for(let n=0;n<count;n++){
    need(at+46<=end && bytes.readUInt32LE(at)===0x02014b50,'Invalid ZIP entry');
    const flags=bytes.readUInt16LE(at+8), method=bytes.readUInt16LE(at+10), checksum=bytes.readUInt32LE(at+16), compressed=bytes.readUInt32LE(at+20), length=bytes.readUInt32LE(at+24), names=bytes.readUInt16LE(at+28), extra=bytes.readUInt16LE(at+30), comment=bytes.readUInt16LE(at+32), offset=bytes.readUInt32LE(at+42);
    need(at+46+names+extra+comment<=end,'Truncated ZIP directory');
    const rawName=bytes.subarray(at+46,at+46+names), name=rawName.toString('utf8'), dir=name.endsWith('/'), clean=dir?name.slice(0,-1):name;
    need(safe(clean) && !files.has(name),'Unsafe or duplicate ZIP path');
    need(((bytes.readUInt32LE(at+38)>>>16)&0xf000)!==0xa000,'ZIP symlinks are not allowed');
    need(!(flags&1) && (method===0 || method===8),'Unsupported ZIP encryption/compression');
    total+=length;need(length<=MAX_FILE && total<=MAX_TOTAL,'Expanded ZIP exceeds recovery safety limits');
    need(offset+30<=start && bytes.readUInt32LE(offset)===0x04034b50,'Invalid ZIP local header');
    const localNames=bytes.readUInt16LE(offset+26), localExtra=bytes.readUInt16LE(offset+28), data=offset+30+localNames+localExtra;
    need(bytes.readUInt16LE(offset+8)===method && bytes.readUInt16LE(offset+6)===flags && rawName.equals(bytes.subarray(offset+30,offset+30+localNames)) && data+compressed<=start,'ZIP headers disagree');
    const encoded=bytes.subarray(data,data+compressed), value=method===0?Buffer.from(encoded):inflateRawSync(encoded,{maxOutputLength:Math.min(MAX_FILE,Math.max(1,length))});
    need(value.length===length && crc32(value)===checksum,'ZIP CRC/size verification failed');
    need(!dir || value.length===0,'Invalid directory entry');
    files.set(name,{dir,bytes:value});at+=46+names+extra+comment;
  }
  need(at===end,'Unexpected ZIP directory bytes');return files;
}
function decrypt(cipher,password,salt,iv,aad){
  need(password,'Encryption password required');
  need(salt.length===16 && iv.length===12 && cipher.length>=16,'Invalid encryption envelope');
  const key=pbkdf2Sync(password,salt,150000,32,'sha256');
  try{const dec=createDecipheriv('aes-256-gcm',key,iv);if(aad)dec.setAAD(aad);dec.setAuthTag(cipher.subarray(-16));return Buffer.concat([dec.update(cipher.subarray(0,-16)),dec.final()]);}
  catch{throw new Error('Wrong password or corrupt encrypted backup');}finally{key.fill(0);}
}
function decryptSql(text,password){
  if(!text.startsWith('MPCS-ENCRYPTED-BACKUP'))return text;
  const lines=text.trim().split(/\r?\n/),parts=lines[1]?.split('.');need(['MPCS-ENCRYPTED-BACKUP v1','MPCS-ENCRYPTED-BACKUP v2'].includes(lines[0])&&parts?.length===3,'Invalid SQL envelope');
  const clear=decrypt(Buffer.from(parts[2],'base64'),password,Buffer.from(parts[0],'base64'),Buffer.from(parts[1],'base64'));
  return (lines[0]==='MPCS-ENCRYPTED-BACKUP v2'?gunzipSync(clear,{maxOutputLength:MAX_FILE}):clear).toString('utf8');
}
export function openAndVerify(input,password=''){
  let files=readZip(input);const envelope=files.get('FULL-BACKUP.enc');
  if(envelope){need([...files.values()].filter(file=>!file.dir).length===1,'Unexpected plaintext files beside encrypted archive');const payload=envelope.bytes;need(payload.length>=magic.length+44 && payload.subarray(0,magic.length).equals(magic),'Invalid whole-archive envelope');files=readZip(decrypt(payload.subarray(magic.length+28),password,payload.subarray(magic.length,magic.length+16),payload.subarray(magic.length+16,magic.length+28),magic));}
  const manifestFile=files.get('manifest.json');need(manifestFile && !manifestFile.dir,'Verified manifest required; legacy manifest-free backups need separate owner review');
  const manifest=JSON.parse(manifestFile.bytes.toString('utf8'));need(Number.isInteger(manifest.formatVersion)&&manifest.formatVersion>=1&&manifest.formatVersion<=3&&manifest.files&&typeof manifest.files==='object'&&!Array.isArray(manifest.files),'Invalid manifest');
  need(Object.hasOwn(manifest.files,'database.sql'),'Manifest must declare database.sql');
  let total=0;
  for(const [name,info] of Object.entries(manifest.files)){
    need(safe(name)&&name!=='manifest.json'&&info&&Number.isSafeInteger(info.size)&&info.size>=0&&info.size<=MAX_FILE&&/^[a-f0-9]{64}$/i.test(info.sha256),'Invalid manifest entry');total+=info.size;need(total<=MAX_TOTAL,'Manifest size limit exceeded');
    const file=files.get(name);need(file&&!file.dir&&file.bytes.length===info.size&&sha(file.bytes)===info.sha256.toLowerCase(),'Manifest integrity verification failed');
  }
  for(const [name,file]of files)if(!file.dir&&name!=='manifest.json'){need(Object.hasOwn(manifest.files,name),'Undeclared file in archive');need(!(manifest.encrypted===true&&name.startsWith('media/')),'Encrypted backup contains plaintext media');}
  return {files,manifest};
}
export function materializeBackup(input,password,destination){
  const {files,manifest}=openAndVerify(input,password),plan=new Map();
  const put=(path,bytes)=>{need(safe(path),'Unsafe destination path');if(plan.has(path))need(plan.get(path).equals(bytes),'Conflicting recovered project files');else plan.set(path,bytes);};
  for(const [name,file]of files){if(file.dir)continue;put('archive/'+name,file.bytes);if(name.startsWith('site-source/'))put('project/'+name.slice(12),file.bytes);if(name.startsWith('site-assets/public/'))put('project/public/'+name.slice(19),file.bytes);if(name.startsWith('sql/supabase/'))put('project/'+name.slice(4),file.bytes);}
  if(!plan.has('project/supabase/schema.sql')&&files.has('schema.sql'))put('project/supabase/schema.sql',files.get('schema.sql').bytes);
  const required=['package.json','package-lock.json','tsconfig.json','scripts/gen-site-source.mjs','src/app/layout.tsx','supabase/schema.sql','supabase/scheduled-backup.sql'];
  for(const path of required)need(plan.has('project/'+path),'Required project file missing: '+path);
  // The reviewed plaintext SQL stays separate. Auth hash packets remain encrypted.
  const plainSql=Buffer.from(decryptSql(files.get('database.sql').bytes.toString('utf8'),password));
  if(manifest.databasePlainSha256)need(sha(plainSql)===manifest.databasePlainSha256,'Decrypted SQL hash mismatch');
  put('DATABASE-REVIEW.sql',plainSql);
  for(const path of plan.keys()){let parent=path;while(parent.includes('/')){parent=parent.slice(0,parent.lastIndexOf('/'));need(!plan.has(parent),'Conflicting file/directory paths');}}
  need(!existsSync(destination),'Destination must not exist; recovery never overwrites an existing project');
  mkdirSync(destination,{mode:0o700});
  for(const [path,bytes]of plan){const target=resolve(destination,path);mkdirSync(dirname(target),{recursive:true,mode:0o700});writeFileSync(target,bytes,{flag:'wx',mode:0o600});}
  writeFileSync(resolve(destination,'RECOVERY-STATUS.json'),JSON.stringify({verified:true,files:plan.size,formatVersion:manifest.formatVersion,sourceMaterialized:true,sqlExecuted:false,codeExecuted:false,providerRestored:false,warning:'Decrypted private data present. Protect this folder. Read archive/recovery instructions; provider/env/root bootstrap remain owner tasks.'},null,2),{flag:'wx',mode:0o600});
  return {files:plan.size};
}
async function passwordInput(piped){
  if(piped)return readFileSync(0,'utf8').replace(/\r?\n$/,'');
  need(process.stdin.isTTY,'Use --password-stdin for a secure pipe; do not put passwords in command-line arguments');
  process.stderr.write('Backup password (hidden; Enter for plain ZIP): ');process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');process.stdin.resume();
  return new Promise((resolvePassword,reject)=>{let password='';const done=(error)=>{process.stdin.off('data',read);process.stdin.setRawMode(false);process.stdin.pause();process.stderr.write('\n');error?reject(error):resolvePassword(password);};const read=chunk=>{for(const char of chunk){if(char==='\u0003'){done(new Error('Cancelled'));return;}if(char==='\r'||char==='\n'){done();return;}if(char==='\u007f'||char==='\b')password=password.slice(0,-1);else password+=char;}};process.stdin.on('data',read);});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const args=process.argv.slice(2),piped=args.includes('--password-stdin'),verify=args.includes('--verify-only'),pos=args.filter(arg=>!arg.startsWith('--'));
    need(args.every(arg=>!arg.startsWith('--')||['--password-stdin','--verify-only'].includes(arg))&&pos.length===(verify?1:2),'Usage: node recover-backup.mjs BACKUP.zip NEW_FOLDER [--password-stdin] | BACKUP.zip --verify-only [--password-stdin]');
    need(statSync(pos[0]).size<=MAX_TOTAL,'Input exceeds recovery size limit');const input=readFileSync(pos[0]),password=await passwordInput(piped);
    if(verify){const result=openAndVerify(input,password);console.log('Archive verified; '+result.files.size+' entries. No files written, no code/SQL executed.');}
    else{const result=materializeBackup(input,password,resolve(pos[1]));console.log('Verified and recovered '+result.files+' files. WARNING: output contains private decrypted data. No code/SQL executed; provider/env/root setup still required.');}
  }catch(error){console.error('Recovery stopped: '+error.message);process.exitCode=1;}
}
