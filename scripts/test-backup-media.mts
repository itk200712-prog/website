import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import JSZip from 'jszip';
import { sealAuthRecovery, openAuthRecovery } from '../src/lib/backup-auth-recovery';
import { readAuthPackets } from '../src/lib/backup-auth-client';
import { openBackupArchive, WHOLE_ARCHIVE_PATH } from '../src/lib/backup-whole-archive';
// Keep each real PostgreSQL WASM allocation out of the large ZIP test process.
// The worker performs actual SQL; it is not a mocked database.
import {fork} from 'node:child_process';
class PGlite {
 private child:ReturnType<typeof fork>;
 private next=0;private pending=new Map<number,{resolve:(value:any)=>void;reject:(error:Error)=>void}>();
 constructor(){globalThis.gc?.();this.child=fork(resolve('scripts/fixture-postgres-worker.cjs'),[],{execArgv:['--max-old-space-size=128'],stdio:['ignore','ignore','inherit','ipc']});this.child.on('error',error=>{for(const p of this.pending.values())p.reject(error);this.pending.clear();});this.child.on('message',(message:any)=>{const p=this.pending.get(message.id);if(!p)return;this.pending.delete(message.id);message.error?p.reject(new Error(message.error)):p.resolve(message.value);});this.child.on('exit',(code,signal)=>{for(const p of this.pending.values())p.reject(new Error('PostgreSQL fixture worker exited: '+code+' '+signal));this.pending.clear();});}
 private call(method:string,...args:any[]):Promise<any>{return new Promise((resolve,reject)=>{const id=++this.next;this.pending.set(id,{resolve,reject});this.child.send({id,method,args});});}
 exec(sql:string){return this.call('exec',sql);}
 query(sql:string,params:any[]=[]){return this.call('query',sql,params);}
 async close(){if(!this.child.connected)return;const exited=new Promise<void>(resolve=>this.child.once('exit',()=>resolve()));await this.call('close');await exited;globalThis.gc?.();}
}
import { verifyBackupArchive } from '../src/lib/backup-archive-security';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://backup-source.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'dummy-anon';
const { generateBackupSql, generateBackupZip, restoreBackup, verifyRestore, BACKUP_TABLES, auditLoginRecovery } = await import('../src/lib/backup');
const { parseBackupSql, readBackupTableCounts, decryptBackupText, encryptBackupText, sha256Hex, remapGalleryCommentItems } = await import('../src/lib/backup-utils');
const { scanMediaReferences, rewriteMediaValue, storageMediaRef, listStoragePaths, MEDIA_INDEX_PATH } = await import('../src/lib/backup-media');
const { publicMediaAddress, readRemoteMedia, validRemoteMediaUrl } = await import('../src/lib/backup-media-server');
const { NextRequest } = await import('next/server');
const { POST: mediaPost } = await import('../src/app/api/backup/media/route');
const { ENCRYPTED_MEDIA_PATH, decryptMediaPackage, verifyMediaPackageMatchesSql } = await import('../src/lib/backup-encrypted-media');
const { inspectBackupMedia, capturedMediaType } = await import('../src/lib/backup-media-audit');
const { PUBLIC_ASSET_FILES } = await import('../src/lib/public-assets.generated');
const { SITE_SOURCE_FILES, SITE_PACKAGE_VERSION } = await import('../src/lib/site-source.generated');
const { BACKUP_SQL_SUPPLEMENTS } = await import('../src/lib/backup-sql-supplements.generated');
const combinedSchema = readFileSync('supabase/schema.sql','utf8') + BACKUP_SQL_SUPPLEMENTS.map(file => `\n\n-- BEGIN BACKUP SQL SOURCE: ${file.path}\n${file.content}\n-- END BACKUP SQL SOURCE: ${file.path}\n`).join('');
const { REGISTRATION_AREAS, registrationAreaCounts, UNSPECIFIED_AREA } = await import('../src/lib/registration-areas');
const volumeOnly=process.argv.includes('--volume-only');
const FIXTURE_ROWS=volumeOnly?52_013:2_003;
let passed = 0;
const pass = (name: string) => { passed++; console.log(`PASS ${name}`); };
type Row = Record<string, any>;
const imageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 255]);
const encodedKey = 'board/අධ්‍යක්ෂ X #1.png';
const encodedUrl = 'https://backup-source.invalid/storage/v1/object/public/site-images/' + encodedKey.split('/').map(encodeURIComponent).join('/');
const externalUrl = 'https://photos.example/director-avatar';
const signedUrl = 'https://backup-source.invalid/storage/v1/object/sign/site-images/board/signed.png?token=not-a-real-token';
const relativeUrl = '/storage/v1/object/authenticated/site-images/board/signed.png';
let httpFailure = '', schemaFailure = false, snapshotFailure = false, mockRole = 'member';
const originalFetch = globalThis.fetch;
// Isolated fixtures: any unexpected network call fails the test.
globalThis.fetch = (async (url: any, init?: RequestInit) => {
  const u = new URL(String(url), 'https://fixture-site.invalid');
  assert(['fixture-site.invalid', 'backup-source.invalid'].includes(u.hostname), `Unexpected HTTP request ${u.hostname}`);
  if (u.pathname === '/rest/v1/') return Response.json({ definitions: {} });
  if (u.pathname === '/api/backup/auth') {
    const body=JSON.parse(String(init?.body));assert.equal(body.action,'export');
    const profiles=source.tables.get('profiles')!.slice(body.offset,body.offset+500);
    const users=profiles.map(row=>({id:row.id,email:String(row.id)+'@members.mpcs.lk',password_hash:'$2b$10$'+'a'.repeat(53),email_confirmed:true,mfa_enabled:false,banned_until:null}));
    return Response.json({envelope:await sealAuthRecovery(users,body.password),ids:users.map(u=>u.id),count:users.length,nextOffset:users.length===500?body.offset+500:null});
  }
  if (u.pathname === '/api/backup/schema') return schemaFailure ? new Response('denied', { status: 403 }) : new Response(combinedSchema);
  if (u.pathname === '/api/backup/site-source') return Response.json({ version: SITE_PACKAGE_VERSION, files: snapshotFailure ? [] : SITE_SOURCE_FILES });
  if (u.pathname === '/auth/v1/user') return Response.json({ id: '12345678-1234-1234-1234-123456789abc' });
  if (u.pathname === '/rest/v1/profiles') return Response.json([{ role: mockRole }]);
  assert(PUBLIC_ASSET_FILES.includes(decodeURIComponent(u.pathname.slice(1))), `Unexpected fixture asset ${u.pathname}`);
  if (u.pathname === httpFailure) return new Response('not found', { status: 404 });
  const assetPath = decodeURIComponent(u.pathname.slice(1));
  const assetBytes = ['images/mail-approved.png', 'images/mail-notification.png', 'recovery/recover-backup.mjs', 'fonts/IskoolaPota-Regular.ttf', 'fonts/IskoolaPota-NOTICE.txt'].includes(assetPath)
    ? new Uint8Array(readFileSync('public/' + assetPath)) : imageBytes;
  return new Response(assetBytes, { headers: { 'Content-Type': 'image/png' } });
}) as typeof fetch;

class FakeDB {
  tables = new Map<string, Row[]>(BACKUP_TABLES.map((t: any) => [t.name, []]));
  files = new Map<string, { bytes: Uint8Array; type: string }>();
  downloads: string[] = [];
  uploads: string[] = [];
  deletes: string[] = [];
  missingTables = new Set<string>();
  timeoutAbove = new Map<string,number>();
  pageReads:{table:string;from:number;size:number}[]=[];
  failTable = ''; failList = false; failDownload = ''; failUpload = ''; failWrite = ''; truncateTable = '';
  restoreAllowed = true; areaSchemaReady = true; gazetteAccessReady = true; notificationEmailReady = true; rpcCalls: string[] = [];
  rpc = async (name:string) => {
    this.rpcCalls.push(name);
    assert(['can_restore_gazettes','member_registration_ready','gazette_access_ready','member_notification_email_ready'].includes(name));
    return {data:name==='can_restore_gazettes'?this.restoreAllowed:name==='gazette_access_ready'?this.gazetteAccessReady:name==='member_notification_email_ready'?this.notificationEmailReady:this.areaSchemaReady,error:null};
  };
  auth = { getUser: async () => ({ data: { user: null } }), getSession: async () => ({ data: { session: null } }) };
  constructor(readonly origin: string) {}
  from = (table: string) => {
    const db = this;
    let mode = 'select', payload: Row[] = [], pk = 'id', from = 0, end = Infinity, head = false;
    const filters: [string, unknown][] = [];
    let countRequested = false;
    const query: any = {
      select: (_cols: string, options?: any) => { head = !!options?.head; countRequested = options?.count === 'exact'; return query; },
      order: () => query,
      range: (a: number, b: number) => { from = a; end = b; return query; },
      limit: (n: number) => { end = n - 1; return query; },
      eq: (k: string, v: unknown) => { filters.push([k, v]); return query; },
      not: () => query,
      in: () => query,
      delete: () => { mode = 'delete'; return query; },
      upsert: (rows: Row[] | Row, options: any = {}) => { mode = 'upsert'; payload = Array.isArray(rows) ? rows : [rows]; pk = options.onConflict ?? 'id'; return query; },
      then: (resolve: any, reject: any) => Promise.resolve().then(() => {
        if (db.missingTables.has(table)) return { data: null, count: null, error: { code: 'PGRST205', message: 'fixture table missing' } };
        if (table === db.failTable || (mode === 'upsert' && table === db.failWrite)) return { data: null, count: null, error: { message: 'fixture permission denied' } };
        if(mode==='select'&&db.timeoutAbove.has(table)){
          db.pageReads.push({table,from,size:end-from+1});
          if(end-from+1>db.timeoutAbove.get(table)!)return {data:null,count:null,error:{code:'57014',message:'canceling statement due to statement timeout'}};
        }
        let rows = db.tables.get(table) ?? [];
        if (mode === 'delete') { db.deletes.push(table); db.tables.set(table, []); return { error: null, data: [] }; }
        if (mode === 'upsert') {
          if (table === 'gallery_comments' && payload.some((row) => row.parent_id != null && !rows.some((r) => r.id === row.parent_id) && !payload.some((r) => r.id === row.parent_id))) return { error: { message: 'foreign key parent missing' } };
          rows = [...rows];
          for (const row of payload) {
            const index = rows.findIndex((r) => r[pk] === row[pk]);
            if (index < 0) rows.push(structuredClone(row)); else rows[index] = structuredClone(row);
          }
          db.tables.set(table, rows); return { data: [], error: null };
        }
        rows = rows.filter((r) => filters.every(([k, v]) => r[k] === v));
        const total = rows.length;
        const sliced = rows.slice(from, Math.min(end + 1, table === db.truncateTable ? from + 999 : Infinity));
        return { data: head ? null : structuredClone(sliced), count: countRequested ? total : null, error: null };
      }).then(resolve, reject),
    };
    return query;
  };
  storage = { from: (bucket: string) => ({
    list: async (prefix: string, options: any) => {
      if (this.failList) return { data: null, error: { message: 'listing denied' } };
      const children = new Map<string, any>();
      for (const path of this.files.keys()) {
        if (!path.startsWith(`${bucket}/`)) continue;
        const key = path.slice(bucket.length + 1);
        if (prefix && !key.startsWith(prefix + '/')) continue;
        const rest = key.slice(prefix ? prefix.length + 1 : 0), name = rest.split('/')[0];
        children.set(name, { name, id: rest.includes('/') ? null : 'file-' + name, metadata: rest.includes('/') ? null : { size: 12 } });
      }
      return { data: [...children.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(options.offset, options.offset + options.limit), error: null };
    },
    download: async (key: string) => {
      const path = `${bucket}/${key}`; this.downloads.push(path);
      const file = this.files.get(path);
      return file && key !== this.failDownload ? { data: new Blob([file.bytes as any], { type: file.type }), error: null } : { data: null, error: { message: 'download denied' } };
    },
    upload: async (key: string, blob: Blob) => {
      const path = `${bucket}/${key}`; this.uploads.push(path);
      if (key === this.failUpload) return { error: { message: 'upload denied' } };
      this.files.set(path, { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type }); return { error: null };
    },
    getPublicUrl: (key: string) => ({ data: { publicUrl: `${this.origin}/storage/v1/object/public/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}` } }),
    createSignedUrl: async (key: string) => ({ data: { signedUrl: `${this.origin}/storage/v1/object/sign/${bucket}/${key}?token=fixture-new` }, error: null }),
  }) };
}
const progress = () => {};
async function reexport(db: FakeDB) {
 const previous=process.env.NEXT_PUBLIC_SUPABASE_URL;
 process.env.NEXT_PUBLIC_SUPABASE_URL=db.origin;
 try{return await generateBackupSql(progress,db as any,'https://fixture-site.invalid');}
 finally{process.env.NEXT_PUBLIC_SUPABASE_URL=previous;}
}

const source = new FakeDB('https://backup-source.invalid');
// Synthetic only: passwords deliberately resemble media URLs/JSON/inline data.
const multiMegaFixture=[{id:'legacy',email:'fixture1@example.invalid',password:'  synthetic-only-password  ',enabled:true,folder:'MPCS Primary'},{id:'fallback',email:'fixture2@example.invalid',password:'fixture-not-real-2',enabled:true,folder:'MPCS Fallback'}];
const secretRows = [
 {key:'mega_accounts_v1',value:JSON.stringify(multiMegaFixture)},
 {key:'mega_rotation_v1',value:JSON.stringify({activeId:'fallback',attempts:[]})},
 {key:'mega_email',value:'synthetic-mega@example.invalid'},
 {key:'mega_password',value:'  https://secrets-never-fetch.invalid/password.png  '},
 {key:'smtp_host',value:'smtp.example.invalid'}, {key:'smtp_port',value:'587'},
 {key:'smtp_user',value:'synthetic-smtp@example.invalid'}, {key:'smtp_pass',value:externalUrl},
 {key:'smtp_from_name',value:'Synthetic Sender'}, {key:'smtp_from_email',value:'sender@example.invalid'}, {key:'smtp_secure',value:'false'},
 {key:'backup_encryption_password',value:encodedUrl},
 {key:'backup_import_password',value:JSON.stringify({image:relativeUrl})},
 {key:'backup_download_password',value:'data:image/png;base64,'+Buffer.from(imageBytes).toString('base64')},
 {key:'backup_cron_secret',value:'synthetic-cron-value'},
 {key:'unknown_future_secret',value:"සිංහල O'Brien \n \\ \"quoted\""},
];
source.tables.set('backup_secrets',structuredClone(secretRows));
const {parseScheduleSettings,parseScheduleSecrets,scheduleSettingsRows} = await import('../src/lib/scheduled-backup');
const scheduleFixture={enabled:true,intervalHours:1,anchorDate:'2026-10-18',savedAt:'2026-10-18T04:00:00Z',toSupabase:true,toMega:true,keepCount:350,megaFolder:'Synthetic Backups',encrypt:true};
const seedFile = (key: string, bytes = imageBytes, bucket = 'site-images') => source.files.set(`${bucket}/${key}`, { bytes, type: 'image/png' });
seedFile(encodedKey); source.files.get(`site-images/${encodedKey}`)!.type = 'application/octet-stream'; seedFile('empty.bin', new Uint8Array()); seedFile('board/signed.png'); seedFile('a/b/c/d/e/f/g/h/deep.png'); seedFile('private.pdf', new Uint8Array([37, 80, 68, 70, 45]), 'private-docs');
source.tables.set('profiles',[...REGISTRATION_AREAS.map((area,index)=>({id:index===0?'77777777-7777-4777-8777-777777777777':`70000000-0000-4000-8000-${String(index).padStart(12,'0')}`,full_name:`Area backup fixture ${index}`,nic:String(123456789000+index),phone:'0771234567',role:'member',area})),{id:'88888888-8888-4888-8888-888888888888',full_name:'Legacy fixture',nic:'123456789012',phone:'0771234567',role:'member',area:null}]);
source.tables.set('board_members', [
  { id: 'board-1', name_si: 'මධුරංග', name_en: 'Maduranga', email: 'director@example.com', photo: encodedUrl },
  { id: 'board-2', name_si: 'අධ්‍යක්ෂ', name_en: 'Director Two', email: 'second@example.com', photo: externalUrl },
]);
source.tables.set('system_settings', [{ key: 'hero_images', value: JSON.stringify([{ url: signedUrl }, { photo: relativeUrl }]) }]);
source.tables.set('membership_applications', [{ id: 'app-1', document: 'https://backup-source.invalid/storage/v1/object/sign/private-docs/private.pdf?token=old' }]);
seedFile('chat/avatar.webp');
const templateSettings: Record<string, any> = {};
for (let i = 0; i < 14; i++) {
  const bg = `animation-bg/bg-${i}.webp`; seedFile(bg);
  const products = Array.from({ length: 4 }, (_, j) => { const key = `animation-products/p-${i}-${j}.webp`; seedFile(key); return `https://backup-source.invalid/storage/v1/object/public/site-images/${key}`; });
  templateSettings[`unit-${i}`] = { bgImage: `https://backup-source.invalid/storage/v1/object/public/site-images/${bg}`, products };
}
source.tables.get('system_settings')!.push({ key: 'chat_bot_avatar', value: 'https://backup-source.invalid/storage/v1/object/public/site-images/chat/avatar.webp' }, { key: 'business_animation_settings', value: JSON.stringify(templateSettings) });
const gazetteId='11111111-1111-4111-8111-111111111111';
const gazettePath=`${gazetteId}/22222222-2222-4222-8222-222222222222.pdf`;
const gazetteBytes=new TextEncoder().encode('%PDF-1.7\nbackup fixture\n%%EOF');
source.files.set(`gazettes/${gazettePath}`, { bytes: gazetteBytes, type:'application/pdf' });
source.tables.set('gazettes',[{id:gazetteId,title:'ගැසට් පත්‍රය',description:'සිංහල Gazette backup fixture',issue_date:'2026-10-18',language:'si',storage_path:gazettePath,file_url:`https://backup-source.invalid/storage/v1/object/authenticated/gazettes/${gazettePath}`,file_name:'Gazette.pdf',file_size:gazetteBytes.length,published:true,download_enabled:false,views:7,downloads:2}]);
source.tables.get('profiles')![0].notification_email='member@example.com';
source.tables.get('system_settings')!.push({key:'gazette_schema_version',value:'3'},{key:'gazette_access_required',value:'1'},{key:'mail_route_gazette_1',value:'admin@example.com'});
source.tables.set('gazette_access_requests',[{user_id:source.tables.get('profiles')![0].id,request_id:gazetteId,email:'member@example.com',status:'approved',requested_at:'2026-10-18T00:00:00Z',available_at:'2026-10-18T00:01:00Z',approved_at:'2026-10-18T00:01:00Z',revoked_at:null}]);
source.tables.set('gazette_access_mail',[{id:gazetteId+':approved:admin',user_id:source.tables.get('profiles')![0].id,request_id:gazetteId,event:'approved',audience:'admin',email:'member@example.com',recipients:['admin@example.com','second@example.com'],accepted:['admin@example.com'],sent_at:null,cancelled_at:null,attempts:2,next_attempt_at:'2026-10-18T00:02:00Z',lease_id:null,lease_until:null,last_error:'Retry pending'}]);
source.tables.set('gazette_events',[{id:'usage-fixture',gazette_id:gazetteId,kind:'view',day:'2026-10-18'}]);
const secondMember=source.tables.get('profiles')![1].id,thirdMember=source.tables.get('profiles')![2].id;
source.tables.get('gazette_access_requests')!.push(
 {user_id:secondMember,request_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'pending@example.com',status:'pending',requested_at:'2026-10-18T01:00:00Z',available_at:'2026-10-18T01:01:00Z',approved_at:null,revoked_at:null},
 {user_id:thirdMember,request_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',email:'revoked@example.com',status:'revoked',requested_at:'2026-10-18T02:00:00Z',available_at:'2026-10-18T02:01:00Z',approved_at:'2026-10-18T02:01:00Z',revoked_at:'2026-10-18T03:00:00Z'});
source.tables.get('gazette_access_mail')!.push(
 {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa:requested:user',user_id:secondMember,request_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',event:'requested',audience:'user',email:'pending@example.com',recipients:['pending@example.com'],accepted:['pending@example.com'],sent_at:'2026-10-18T01:00:02Z',cancelled_at:null,attempts:1,next_attempt_at:'2026-10-18T01:00:00Z',lease_id:null,lease_until:null,last_error:''},
 {id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb:approved:admin',user_id:thirdMember,request_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',event:'approved',audience:'admin',email:'revoked@example.com',recipients:['admin@example.com'],accepted:[],sent_at:null,cancelled_at:'2026-10-18T03:00:00Z',attempts:0,next_attempt_at:'2026-10-18T02:01:00Z',lease_id:null,lease_until:null,last_error:''});
source.tables.set('admin_sidebar_signals',[{section:'gallery',revision:3,updated_at:'2026-10-18T01:00:00.000Z'}]);
source.tables.set('backup_file_runs',[{id:'aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa',created_at:'2026-10-18T01:00:00Z',updated_at:'2026-10-18T01:30:00Z',actor_id:null,actor:'Synthetic root',action:'import',backup_name:'සිංහල-backup.zip',phase:'partial',revision:3,files:[{id:'embedded:photo.png',name:'සිංහල photo.png',path:'photo.png',mediaPath:'photo.png',expected:{bytes:42,sha256:'a'.repeat(64)},kind:'media',state:'restored'},{id:'ref:future.xlsx',name:'future.xlsx',path:'site-source/future.xlsx',kind:'reference',state:'reference'}]}]);
source.tables.set('admin_activity_logs',[{id:'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',actor:'Synthetic Admin',actor_role:'superadmin',action:'BACKUP_IMPORT',detail:'{"status":"success","rows":23}',created_at:'2026-10-18T01:00:00Z'}]);
source.tables.set('bot_usage_sessions',[{id:'11111111-aaaa-4aaa-8aaa-111111111111',first_seen:'2026-10-18T00:00:00Z',last_seen:'2026-10-18T01:00:00Z',active_until:'2099-01-01T00:00:00Z'}]);
source.tables.set('bot_usage_events',[{id:'22222222-aaaa-4aaa-8aaa-222222222222',session_id:'11111111-aaaa-4aaa-8aaa-111111111111',language:'si',created_at:'2026-10-18T01:00:00Z'}]);
source.tables.set('bot_api_attempts',[{id:'33333333-aaaa-4aaa-8aaa-333333333333',request_id:'22222222-aaaa-4aaa-8aaa-222222222222',key_slot:'key5',model:'fixture-model',status:200,elapsed_ms:55,prompt_tokens:42,output_tokens:17,outcome:'accepted',created_at:'2026-10-18T01:00:00Z'}]);
const chatSessionId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
source.tables.set('chat_sessions',[{id:chatSessionId,session_key:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',visitor_name:'සිංහල visitor',visitor_phone:'0771234567',status:'joined',agent_id:source.tables.get('profiles')![0].id,agent_name:'Officer',last_message:'අංක 1 තෝරන්න',last_at:'2026-10-18T03:00:00Z',unread_admin:2,unread_visitor:1,page:'/si',created_at:'2026-10-18T02:00:00Z'}]);
source.tables.set('chat_messages',[{id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',session_key:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',sender:'visitor',sender_name:'සිංහල visitor',body:'1.30n passe officer kenek contact karanna ahakida?\nඅංක 1',seen:true,created_at:'2026-10-18T02:00:01Z'}]);
source.tables.set('live_chat_events',[{id:'ffffffff-ffff-4fff-8fff-ffffffffffff',event_type:'knowledge_ambiguous',query:'කාර්යාල දුරකථන',matched:3,session_id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',created_at:'2026-10-18T02:00:00Z'}]);
source.tables.get('system_settings')!.push({key:'chat_ai_enabled',value:'1'},{key:'chat_bot_name',value:'Baymax'},{key:'mail_route_livechat_1',value:'officer@example.com'});
source.tables.get('system_settings')!.push(...scheduleSettingsRows(scheduleFixture));
const assertWorkflowData=(db:FakeDB)=>{for(const name of ['gazette_access_requests','gazette_access_mail','chat_sessions','chat_messages','live_chat_events','bot_usage_events','bot_api_attempts'])assert.deepEqual(db.tables.get(name),source.tables.get(name),name+' changed during round trip');};
source.tables.set('site_images_backup', [{ path: encodedKey, data_base64: btoa('STALE-CACHE-IMAGE'), content_type: 'image/png' }]);
const {preserveRegisterOriginal}=await import('../src/lib/register-originals');
const originalWorkbookBytes=new Uint8Array([80,75,3,4,0,255,17,12,10,13]);
const originalMetadata=await preserveRegisterOriginal(source as any,new File([originalWorkbookBytes],'Original-Member-Workbook.xlsm',{type:'application/vnd.ms-excel.sheet.macroEnabled.12'}),'member');
source.tables.set('data_files',[{id:'original-file-fixture',file_name:'Original-Member-Workbook',kind:'member',rows:FIXTURE_ROWS,...originalMetadata}]);
source.tables.set('member_rows', Array.from({ length: FIXTURE_ROWS }, (_, i) => ({ id: i + 1, member_no: String(i + 1), full_name: 'Maduranga', nic: '123456789V', address: 'Negombo', postal_address: 'Negombo', gender: 'M', file_name: 'Register.xlsx' })));
const serviceFeatures=['සිංහල සේවාව',`O'Brien, \"quoted\"`, 'back\\slash', '', 'NULL', null, 'line one\nline two', '{braces}', 'emoji 🏦'];
source.tables.set('business_units',[{slug:'bank',name_en:'Rural Bank',active:true}]);
source.tables.set('business_services',[{id:'99999999-9999-4999-8999-999999999999',business_slug:'bank',title_en:'Services',features_en:serviceFeatures,features_si:[],active:true}]);
const remoteReads: string[] = [];
const reader = async (url: string) => { remoteReads.push(url); assert.equal(url, externalUrl); return { b64: btoa('EXTERNAL-BOARD-PHOTO'), type: 'image/png' }; };

try {
  const secretsOnly=new FakeDB('https://backup-source.invalid');secretsOnly.tables.set('backup_secrets',structuredClone(secretRows));
  const isolatedSecrets=await generateBackupSql(progress,secretsOnly as any,'https://fixture-site.invalid',{readMedia:async()=>assert.fail('Credential must never trigger a remote read')});
  assert.equal(isolatedSecrets.mediaAudit.totalFiles,PUBLIC_ASSET_FILES.length);assert(isolatedSecrets.mediaAudit.verified);
  const secretInspection=await inspectBackupMedia(parseBackupSql(isolatedSecrets.sql),PUBLIC_ASSET_FILES);assert.equal(secretInspection.media.length,PUBLIC_ASSET_FILES.length);assert(secretInspection.audit.groups.every(g=>g.references===0));
  const secretTarget=new FakeDB('https://secret-target.invalid');secretTarget.tables.set('backup_secrets',[{key:'target-only',value:'preserve-me'}]);
  await restoreBackup(parseBackupSql(isolatedSecrets.sql),progress,{client:secretTarget as any,onlyTables:['backup_secrets']});
  assert.deepEqual(secretTarget.tables.get('backup_secrets'),[{key:'target-only',value:'preserve-me'},...secretRows]);assert.equal(secretTarget.uploads.length,0);assert.equal(secretTarget.deletes.length,0);
  pass('Credential URL/JSON/inline strings are opaque during export, preview audit and secret-only import: zero remote reads/uploads/wipes, exact values and existing keys retained');
  assert.equal(capturedMediaType({ path: 'hash-without-extension', b64: Buffer.from(imageBytes).toString('base64'), type: 'application/octet-stream' }), 'image/png');
  assert.equal(capturedMediaType({ path: 'animation-products/photo.webp', b64: btoa('fixture'), type: 'application/octet-stream' }), 'image/webp');
  pass('Generic object-store MIME headers no longer hide Board/template images from preview');
  const nested = scanMediaReferences({ value: JSON.stringify({ images: [encodedUrl, signedUrl, relativeUrl] }) });
  assert.equal(nested.length, 3); assert.equal(nested[0].key, encodedKey); pass('Encoded Unicode/space/hash, signed, authenticated-relative, nested JSON discovery');
  assert.equal(storageMediaRef('/storage/v1/render/image/public/site-images/board/signed.png?width=128')?.key, 'board/signed.png'); pass('Transformed Supabase image URLs resolve original object bytes');
  assert.equal(scanMediaReferences({ facebook_url: 'https://facebook.com/director', photo: externalUrl }).length, 1); pass('External photo field is captured without treating ordinary website links as files');
  assert.throws(() => scanMediaReferences({ photo: 'blob:old-upload' }), /Unpersisted/); pass('Unpersisted blob photos cannot silently produce a complete backup');
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '100.100.100.200', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1', '2001:db8::1', '2002:7f00:1::']) assert.equal(publicMediaAddress(ip), false, ip);
  assert(publicMediaAddress('8.8.8.8')); assert(publicMediaAddress('2606:4700:4700::1111')); pass('SSRF guard blocks private/reserved/mapped/transition IPs and permits public IPs');
  for (const url of ['file:///etc/passwd', 'http://user:pass@example.com/a', 'http://example.com:2375/a']) assert.throws(() => validRemoteMediaUrl(url));
  await assert.rejects(readRemoteMedia('http://127.0.0.1/private'), /Private/); pass('Protocol/credential/port/local-address checks happen before socket requests');
  const denied = await mediaPost(new NextRequest('https://fixture-site.invalid/api/backup/media', { method: 'POST', body: JSON.stringify({ url: externalUrl }) }));
  assert.equal(denied.status, 401); pass('Unauthenticated users cannot use the external-media proxy');
  // Source URL role fixture is a member, so the proxy must reject it as well.
  const memberDenied = await mediaPost(new NextRequest('https://fixture-site.invalid/api/backup/media', { method: 'POST', headers: { Authorization: 'Bearer member-fixture' }, body: JSON.stringify({ url: externalUrl }) }));
  assert.equal(memberDenied.status, 403); pass('Ordinary members cannot fetch media through the superadmin backup proxy');
  mockRole = 'admin';
  assert.equal((await mediaPost(new NextRequest('https://fixture-site.invalid/api/backup/media', { method: 'POST', headers: { Authorization: 'Bearer admin-fixture' }, body: JSON.stringify({ url: externalUrl }) }))).status, 403);
  pass('Non-superadmin admins cannot use the media proxy');
  mockRole = 'superadmin';
  const blockedRoot = await mediaPost(new NextRequest('https://fixture-site.invalid/api/backup/media', { method: 'POST', headers: { Authorization: 'Bearer superadmin-fixture' }, body: JSON.stringify({ url: 'http://127.0.0.1/private' }) }));
  assert.equal(blockedRoot.status, 422); assert.match((await blockedRoot.json()).error, /Private/);
  pass('Even an authenticated superadmin cannot use the media proxy for SSRF');
  const large = await listStoragePaths(async (prefix, offset) => prefix ? [] : Array.from({ length: Math.max(0, Math.min(100, 10_123 - offset)) }, (_, i) => ({ name: `image-${offset + i}`, id: 'file' })));
  assert.equal(large.length, 10_123); pass('Storage paginator captures beyond the old 5,000/10,000 limits');
  await assert.rejects(listStoragePaths(async () => Array.from({ length: 100 }, (_, i) => ({ name: `file-${i}`, id: 'file' }))), /pagination repeated/);
  pass('A server ignoring storage offsets fails instead of looping or duplicating files');
  await assert.rejects(listStoragePaths(async () => { throw new Error('storage down'); }), /storage down/); pass('Storage listing errors are not reported as zero files');

  const snapshotMap=new Map(SITE_SOURCE_FILES.map(file=>[file.path,file.content]));
  for(const path of ['src/app/globals.css','src/app/news/page.tsx','src/components/news-client.tsx','src/components/site-footer.tsx','src/components/gazette-library.tsx','src/components/gazette-reader.tsx','src/lib/gazettes-server.ts','src/lib/gazettes-admin-server.ts','src/app/admin/gazettes/page.tsx','src/app/api/gazettes/[id]/file/route.ts','src/app/register/page.tsx','src/components/registration-area-picker.tsx','src/lib/registration-areas.ts','src/lib/registered-accounts.ts','src/lib/auth.ts','src/lib/chatbot-context.ts','src/lib/live-chat-availability.ts','src/app/api/live-chat/availability/route.ts','src/components/live-chat.tsx','scripts/test-chatbot-context.mts','src/app/admin/members/page.tsx','src/lib/backup.ts'])assert.equal(snapshotMap.get(path),readFileSync(path,'utf8'),`Current release source missing/stale: ${path}`);
  for(const file of SITE_SOURCE_FILES)assert.equal(file.content,readFileSync(file.path,'utf8'),file.path+' snapshot mismatch');
  pass('Actual generated source snapshot matches current release files, including Gazette/glass styles, News language fix, WhatsApp and signup area/admin features');
  const slice=new Uint8Array([99,1,2,3,88]).subarray(1,4);assert.equal(await sha256Hex(slice),await sha256Hex(new Uint8Array([1,2,3])));
  pass('SHA-256 hashes only the requested typed-array view, not unrelated backing-buffer bytes');
  const incomplete=[{id:'one',auth_email:'fixture@example.invalid',password_display:btoa('fixture-only')},{id:'two',auth_email:'missing@example.invalid'},{id:'three',auth_email:'broken@example.invalid',password_display:'not base64!'}];
  assert.deepEqual(auditLoginRecovery(incomplete),{profiles:3,recoverable:0,missingCredentials:3,browserImportCreatesAuthUsers:false,scope:'reset-or-auth-backup-required'});
  pass('Login recovery audits missing/invalid profile credentials rather than claiming a full Auth backup');
  const generated = await generateBackupSql(progress, source as any, 'https://fixture-site.invalid', { readMedia: reader });
  const parsedService=parseBackupSql(generated.sql).find((row:any)=>row.table==='business_services')!;
  assert.deepEqual(parsedService.values[parsedService.cols.indexOf('features_en')],serviceFeatures);assert.deepEqual(parsedService.values[parsedService.cols.indexOf('features_si')],[]);
  const verifyRequiredEmailRestore=async(sqlPayload:string,schemaPayload:string)=>{
    const pg=new PGlite();
    const ids=['77777777-7777-4777-8777-777777777777','88888888-8888-4888-8888-888888888888'];
    try{
      await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
        create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
        create function auth.uid() returns uuid language sql as $$select null::uuid$$;
        create function public.is_admin() returns boolean language sql as $$select true$$;
        create table public.profiles(id uuid primary key references auth.users(id),full_name text,nic text unique,phone text,auth_email text,role text default 'member',status text default 'active',password_display text default '');`);
      const migration=schemaPayload.split('-- MEMBER REGISTRATION AREAS MIGRATION START')[1].split('-- MEMBER REGISTRATION AREAS MIGRATION END')[0];
      await pg.exec(migration);await pg.exec(migration);
      const privacy=schemaPayload.split('-- PASSWORD PRIVACY HARDENING START')[1].split('-- PASSWORD PRIVACY HARDENING END')[0];
      await pg.exec(privacy);await pg.exec(privacy);
      for(const id of ids)await pg.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@members.mpcs.lk']);
      await pg.query('insert into public.profiles(id,notification_email) values($1,null)',[ids[1]]);
      const targetPg=new FakeDB('https://pg-email-restore.invalid');
      targetPg.rpc=async(name:string)=>{assert(['member_registration_ready','member_notification_email_ready'].includes(name));return {data:(await pg.query('select public.'+name+'() as ready')).rows[0].ready as boolean,error:null};};
      targetPg.from=((name:string)=>{
        assert.equal(name,'profiles');let payload:Row[]|null=null,offset=0,end=999;
        const query:any={upsert:(rows:Row[])=>{payload=rows;return query;},select:()=>query,range:(a:number,b:number)=>{offset=a;end=b;return query;},delete:()=>assert.fail('Profile restore must never delete accounts'),then:(resolve:any,reject:any)=>(async()=>{
          if(payload?.length){const cols=Object.keys(payload[0]);assert(cols.every(c=>/^[a-z_]+$/.test(c)));const list=cols.map(c=>'"'+c+'"').join(',');await pg.query('insert into public.profiles ('+list+') select '+list+' from jsonb_populate_recordset(null::public.profiles,$1::jsonb) on conflict(id) do update set '+cols.filter(c=>c!=='id').map(c=>'"'+c+'"=excluded."'+c+'"').join(','),[JSON.stringify(payload)]);return {error:null,data:[]};}
          return {error:null,data:(await pg.query('select id from public.profiles order by id limit $1 offset $2',[end-offset+1,offset])).rows};
        })().then(resolve,reject)};return query;
      }) as any;
      const profileInserts=parseBackupSql(sqlPayload).filter(row=>row.table==='profiles'&&ids.includes(String(row.values[row.cols.indexOf('id')])));
      assert.equal(profileInserts.length,2);
      for(let round=0;round<2;round++){
        const result=await restoreBackup(profileInserts,progress,{client:targetPg as any,onlyTables:['profiles']});assert.deepEqual(result.errors,[]);
        const rows=(await pg.query('select id,area,notification_email from public.profiles order by id')).rows;
        assert.equal(rows.length,2);assert.equal(rows[0].notification_email,'member@example.com');assert.equal(rows[0].area,REGISTRATION_AREAS[0]);assert.equal(rows[1].notification_email,null);assert.equal(rows[1].area,null);
        assert((await pg.query("select password_display from public.profiles")).rows.every(row=>row.password_display===''));
      }
      const missing='99999999-9999-4999-8999-999999999999';
      await assert.rejects(pg.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3::jsonb)',[missing,'123456789000@members.mpcs.lk',JSON.stringify({registration_source:'public-member-v2',nic:'123456789000',full_name:'Fixture signup',phone:'0771234567',area:REGISTRATION_AREAS[0]})]),/valid registration email is required/);
      assert.equal((await pg.query('select id from auth.users where id=$1',[missing])).rows.length,0);
    }finally{await pg.close();globalThis.gc?.();}
  };
  await verifyRequiredEmailRestore(generated.sql,combinedSchema);
  const postgres=new PGlite();
  try{
    await postgres.exec('create table business_services(id uuid primary key,business_slug text,title_en text,features_en text[],features_si text[],active boolean)');
    // Feature text deliberately contains a newline; use a matching tuple boundary, not line splitting.
    const begin=generated.sql.indexOf('INSERT INTO public.business_services '),end=generated.sql.indexOf(';\n',begin);
    await postgres.exec(generated.sql.slice(begin,end+1));
    const stored=(await postgres.query('select features_en,features_si from business_services')).rows[0];assert.deepEqual(stored.features_en,serviceFeatures);assert.deepEqual(stored.features_si,[]);
  }finally{await postgres.close();globalThis.gc?.();}
  pass('Exported business feature arrays execute in real PostgreSQL with exact Sinhala, quotes, backslashes, NULL elements, empty arrays and newlines');
  const legacyArray=parseBackupSql(`INSERT INTO public.business_services (id, features_en, features_si) VALUES ('legacy', '["old","සිංහල"]', '[]');`)[0];assert.deepEqual(legacyArray.values.slice(1),[['old','සිංහල'],[]]);
  pass('Older JSON-encoded feature-array backups decode correctly without converting JSON-looking TEXT settings');
  const {SCHEMA_STRUCTURED_COLUMNS}=await import('../src/lib/backup-catalog.generated');
  const {serializeBackupValue}=await import('../src/lib/backup-column-values');
  const types=SCHEMA_STRUCTURED_COLUMNS as Record<string,Record<string,string>>;types.future_codec={metadata:'jsonb',tags:'text[]'};
  const codecDb=new PGlite();try{
    await codecDb.exec('create table future_codec(id text primary key,metadata jsonb,tags text[])');
    for(const [index,metadata] of [{nested:[true,2,'සිංහල']},['JSON array'],true,42,'plain JSON string'].entries()){
      const tags=[['a','b'],['c','d']];const sql=`INSERT INTO public.future_codec (id,metadata,tags) VALUES ('${index}',${serializeBackupValue(metadata,'future_codec','metadata')},${serializeBackupValue(tags,'future_codec','tags')});`;
      await codecDb.exec(sql);const parsed=parseBackupSql(sql)[0];assert.deepEqual(parsed.values,[String(index),metadata,tags]);
      const row=(await codecDb.query('select metadata,tags from future_codec where id=$1',[String(index)])).rows[0];assert.deepEqual(row.metadata,metadata);assert.deepEqual(row.tags,tags);
    }
    assert.equal(parseBackupSql(`INSERT INTO public.system_settings(key,value) VALUES ('json-text','{"text":true}');`)[0].values[1],'{"text":true}');
    assert.throws(()=>parseBackupSql(`INSERT INTO public.business_services(id,features_en) VALUES ('bad','{broken');`),/Invalid text\[\]/);
  }finally{delete types.future_codec;await codecDb.close();globalThis.gc?.();}
  pass('Schema-typed future JSON objects/arrays/scalars and multidimensional text arrays round-trip in real PostgreSQL; TEXT JSON stays text and corrupt arrays reject early');


  assert.equal(generated.tableCounts.member_rows, FIXTURE_ROWS); assert.equal(generated.registerRows.members.length, FIXTURE_ROWS); pass(`All ${FIXTURE_ROWS.toLocaleString('en-US')} register rows survive stable paginated export`);
  const inserts = parseBackupSql(generated.sql);
  const workflowPg=new PGlite();
  const workflowTables=['gazette_access_requests','gazette_access_mail','chat_sessions','chat_messages','live_chat_events'];
  try{
    await workflowPg.exec('create table public.profiles(id uuid primary key)');
    for(const profile of source.tables.get('profiles')!)await workflowPg.query('insert into public.profiles values($1)',[profile.id]);
    const canonical=readFileSync('supabase/schema.sql','utf8');
    for(const name of workflowTables){const ddl=canonical.match(new RegExp('create table if not exists public\\.'+name+' \\([\\s\\S]*?\\n\\);'))?.[0];assert(ddl,name+' canonical DDL missing');await workflowPg.exec(ddl);}
    for(const name of workflowTables){let offset=0,count=0;for(;;){const begin=generated.sql.indexOf('INSERT INTO public.'+name+' ',offset);if(begin<0)break;const end=generated.sql.indexOf(';\n',begin);assert(end>begin);await workflowPg.exec(generated.sql.slice(begin,end+1));offset=end+2;count++;}assert(count>0,name+' exported SQL absent');}
    const checkPg=async()=>{for(const name of workflowTables){const rows=(await workflowPg.query('select * from public.'+name)).rows as Row[];const expected=source.tables.get(name)!;const pk=BACKUP_TABLES.find(t=>t.name===name)!.pk;assert.equal(rows.length,expected.length,name);for(const wanted of expected){const actual=rows.find(r=>r[pk]===wanted[pk])!;assert(actual,name+' missing PK');for(const [field,value]of Object.entries(wanted)){if(value&&/(?:_at|lease_until)$/.test(field))assert.equal(new Date(actual[field]).toISOString(),new Date(value as string).toISOString(),name+'.'+field);else assert.deepEqual(actual[field],value,name+'.'+field);}}}};
    await checkPg();
    pass('Exported Gazette request/outbox and Sinhala chat SQL executes against actual PostgreSQL types, foreign keys, status constraints, timestamps and recipient arrays');
    const pgClient=new FakeDB('https://real-pg-target.invalid');
    pgClient.from=((name:string)=>{
      assert(workflowTables.includes(name));let mode='delete',payload:Row[]=[],pk='id';
      const query:any={delete:()=>{mode='delete';return query;},not:()=>query,upsert:(rows:Row[],options:{onConflict:string})=>{mode='upsert';payload=rows;pk=options.onConflict;return query;},then:(resolve:any,reject:any)=>(async()=>{
        if(mode==='delete')await workflowPg.exec('delete from public.'+name);
        else if(payload.length){const cols=Object.keys(payload[0]);assert(cols.every(c=>/^[a-z_]+$/.test(c)));const list=cols.map(c=>'"'+c+'"').join(',');await workflowPg.query('insert into public.'+name+' ('+list+') select '+list+' from jsonb_populate_recordset(null::public.'+name+',$1::jsonb) on conflict ('+pk+') do update set '+cols.filter(c=>c!==pk).map(c=>'"'+c+'"=excluded."'+c+'"').join(','),[JSON.stringify(payload)]);}
        return {error:null,data:[]};
      })().then(resolve,reject)};return query;
    }) as any;
    // The production Browser Import engine performs the deletes/upserts here;
    // only the HTTP transport is replaced by real local PostgreSQL statements.
    for(let round=0;round<2;round++){const result=await restoreBackup(inserts,progress,{client:pgClient as any,onlyTables:workflowTables});assert.deepEqual(result.errors,[]);await checkPg();}
    pass('Actual Browser Import engine restores and re-restores workflow rows into real PostgreSQL without duplicates or changes to revocations, mail acknowledgements or chat text');
  }finally{await workflowPg.close();globalThis.gc?.();}
  const imageInserts = inserts.filter((r: any) => r.table === 'site_images_backup');
  const photoRows = imageInserts.filter((r: any) => r.values[r.cols.indexOf('path')] === encodedKey);
  assert.equal(photoRows.length, 1); assert.equal(photoRows[0].values[photoRows[0].cols.indexOf('data_base64')], Buffer.from(imageBytes).toString('base64'));
  assert(!generated.sql.includes(btoa('STALE-CACHE-IMAGE'))); pass('Board photo bytes are captured once; stale restored cache never overwrites live image bytes');
  assert(generated.mediaRows.some((r: any) => r.path === 'a/b/c/d/e/f/g/h/deep.png')); pass('Nested storage objects deeper than six levels are included');
  assert.deepEqual(remoteReads, [externalUrl]); assert(generated.mediaRows.some((r: any) => atob(r.b64) === 'EXTERNAL-BOARD-PHOTO')); pass('External Board photo binary is embedded in SQL and mapped, not merely its URL');
  assert.equal(generated.siteAssets.length, PUBLIC_ASSET_FILES.length); pass('Every generated public asset is downloaded');
  const counts = readBackupTableCounts(generated.sql);
  assert.equal(counts.gallery_items, 0); assert.equal(counts.news, 0); assert.equal(counts.site_images_backup, imageInserts.length); pass('SQL snapshot preserves zero-row table metadata and exact media-cache row count');

  assert.equal(generated.mediaAudit.groups.find((g: any) => g.category === 'board')!.captured, 2);
  assert.equal(generated.mediaAudit.groups.find((g: any) => g.category === 'bot')!.captured, 1);
  assert.equal(generated.mediaAudit.groups.find((g: any) => g.category === 'templates')!.captured, 70);
  assert(generated.mediaAudit.verified);
  pass('Board + Live Chat bot + all 70 JSON template/animation references are matched to captured bytes');
  const inspected = await inspectBackupMedia(inserts, PUBLIC_ASSET_FILES);
  assert.equal(inspected.audit.groups.find((g: any) => g.category === 'templates')!.captured, 70);
  assert(inspected.media.some((m: any) => m.path === 'chat/avatar.webp' && m.b64 === Buffer.from(imageBytes).toString('base64')));
  pass('Backup-only inspector extracts real bot/template bytes from SQL, without fetching live image URLs');
  const target = new FakeDB('https://backup-target.invalid');
  target.tables.set('gallery_items', [{ id: 'stale-gallery', image: 'old.jpg' }]); target.tables.set('news', [{ id: 'stale-news' }]);
  const restored = await restoreBackup(inserts, progress, { client: target as any, tableCounts: counts });
  assert.deepEqual(restored.errors, []);
  assert.equal(target.files.get('site-images/empty.bin')?.bytes.length, 0);
  pass('Zero-byte stored files survive binary round trip without being silently dropped');
  assert.deepEqual(target.files.get(`site-images/${encodedKey}`)?.bytes, imageBytes); pass('Real engine round trip restores exact Board photo bytes to the target project');
  assert(target.tables.get('board_members')![0].photo.startsWith('https://backup-target.invalid/')); assert(target.tables.get('board_members')![1].photo.includes('/referenced-media/'));
  const hero = JSON.parse(target.tables.get('system_settings')!.find((r) => r.key === 'hero_images')!.value);
  assert(hero.every((r: any) => (r.url ?? r.photo).startsWith('https://backup-target.invalid/'))); pass('Board external URLs and every signed/relative nested settings URL are rewritten across projects');
  assert.equal(target.tables.get('gallery_items')!.length, 0); assert.equal(target.tables.get('news')!.length, 0); pass('Empty tables wipe stale gallery/news rows: deleted content stays deleted');
  assert(!target.uploads.some((p) => p.endsWith(MEDIA_INDEX_PATH))); pass('Media metadata containing old signed tokens is never published to public storage');
  assert(target.files.has('private-docs/private.pdf')); assert(!target.files.has('site-images/site-buckets/private-docs/private.pdf'));
  assert.deepEqual(target.files.get(`gazettes/${gazettePath}`)?.bytes,gazetteBytes);
  assert.equal(target.tables.get('gazettes')![0].title,'ගැසට් පත්‍රය');
  assert.equal(target.tables.get('gazettes')![0].views,7);
  for(const field of ['description','issue_date','language','file_name','file_size','storage_path','published','download_enabled','downloads'])assert.equal(target.tables.get('gazettes')![0][field],source.tables.get('gazettes')![0][field]);

  assert.equal(target.tables.get('gazette_events')!.length,1);
  assert(target.tables.get('gazettes')![0].file_url.includes('/object/authenticated/gazettes/'));
  pass('Gazette title, private PDF bytes, counters and usage history survive full export/import without publishing private originals');
  assert.equal(target.tables.get('profiles')!.find(r=>r.id==='77777777-7777-4777-8777-777777777777')!.area,'පඬුවස්නුවර');
  assert.equal(target.tables.get('profiles')!.find(r=>r.id==='88888888-8888-4888-8888-888888888888')!.area,null);
  pass('Registered account area and legacy unspecified value survive full backup/import unchanged');
  assertWorkflowData(target);pass('Full SQL export/import preserves pending/approved/revoked Gazette access, SMTP accepted/sent/cancelled state and Sinhala Live Chat sessions/messages/events exactly');
  assert.deepEqual(target.tables.get('business_services')![0].features_en,serviceFeatures);assert.deepEqual(target.tables.get('business_services')![0].features_si,[]);
  pass('Browser data import restores business feature arrays as arrays, not JSON/array TEXT');

  const restoredAreaCounts=registrationAreaCounts(target.tables.get('profiles')!);
  for(const area of REGISTRATION_AREAS)assert.equal(restoredAreaCounts.get(area),1,area);
  assert.equal(restoredAreaCounts.get(UNSPECIFIED_AREA),1);
  pass('All 52 signup area names and NULL legacy group recover with exact per-area admin counts');
  const noAreaSchema=new FakeDB('https://missing-area-schema.invalid');noAreaSchema.areaSchemaReady=false;
  await assert.rejects(restoreBackup(inserts,progress,{client:noAreaSchema as any}),/target signup-area SQL update is missing/);
  assert.equal(noAreaSchema.deletes.length,0);assert.equal(noAreaSchema.uploads.length,0);
  const invalidArea=structuredClone(inserts);const invalidProfile=invalidArea.find((r:any)=>r.table==='profiles')!;invalidProfile.values[invalidProfile.cols.indexOf('area')]='1 පඬුවස්නුවර';
  const unchanged=new FakeDB('https://unchanged-area-target.invalid');
  await assert.rejects(restoreBackup(invalidArea,progress,{client:unchanged as any}),/invalid signup area/);assert.equal(unchanged.deletes.length,0);assert.equal(unchanged.uploads.length,0);
  pass('Area schema missing or invalid profile area stops import before ANY upload/table deletion');
  const legacyProfiles=structuredClone(inserts);for(const row of legacyProfiles.filter((r:any)=>r.table==='profiles')){const i=row.cols.indexOf('area');row.cols.splice(i,1);row.values.splice(i,1);}
  const oldAreaTarget=new FakeDB('https://legacy-profile-target.invalid');oldAreaTarget.areaSchemaReady=false;
  await restoreBackup(legacyProfiles,progress,{client:oldAreaTarget as any,onlyTables:['profiles']});assert.equal(oldAreaTarget.tables.get('profiles')!.length,REGISTRATION_AREAS.length+1);assert.equal(oldAreaTarget.deletes.length,0);
  pass('Legacy profile-only backups without an area column still import without forcing the new migration or deleting accounts');


  assert.equal(generated.mediaAudit.groups.find((g:any)=>g.category==='gazettes')!.captured,1);
  const exportedAgain=await reexport(target);
  assert.deepEqual(Buffer.from(exportedAgain.mediaRows.find((f:any)=>f.path===`site-buckets/gazettes/${gazettePath}`)!.b64,'base64'),Buffer.from(gazetteBytes));
  await restoreBackup(parseBackupSql(exportedAgain.sql),progress,{client:target as any});
  assert.deepEqual(target.files.get(`gazettes/${gazettePath}`)!.bytes,gazetteBytes);
  pass('Gazette restore can be re-exported and restored again over an existing private PDF');
  for(const variant of ['missing','corrupt','size','path']){
    const broken=structuredClone(inserts);
    const pdf=broken.find((r:any)=>r.table==='site_images_backup'&&r.values[r.cols.indexOf('path')]===`site-buckets/gazettes/${gazettePath}`)!;
    const meta=broken.find((r:any)=>r.table==='gazettes')!;
    if(variant==='missing')broken.splice(broken.indexOf(pdf),1);
    if(variant==='corrupt')pdf.values[pdf.cols.indexOf('data_base64')]=btoa('x'.repeat(gazetteBytes.length));
    if(variant==='size')meta.values[meta.cols.indexOf('file_size')]=12345;
    if(variant==='path')meta.values[meta.cols.indexOf('storage_path')]=`${gazetteId}/33333333-3333-4333-8333-333333333333.pdf`;
    const safe=new FakeDB('https://backup-target.invalid');
    await assert.rejects(restoreBackup(broken,progress,{client:safe as any}),/Gazette snapshot verification failed/);
    assert.equal(safe.deletes.length,0);assert.equal(safe.uploads.length,0);
  }
  pass('Missing/corrupt Gazette PDF, wrong size and mismatched storage path fail before any upload or table deletion');
  const deniedRestore=new FakeDB('https://backup-target.invalid');deniedRestore.restoreAllowed=false;
  await assert.rejects(restoreBackup(inserts,progress,{client:deniedRestore as any}),/requires active superadmin/);
  assert.equal(deniedRestore.deletes.length,0);assert.equal(deniedRestore.uploads.length,0);
  pass('Gazette restore permission/migration preflight fails before any uploads or destructive table changes');


  assert(target.tables.get('membership_applications')![0].document.includes('/object/sign/private-docs/')); pass('Referenced private documents stay in their original bucket; restore does not make them public');
  const verified = await verifyRestore({ member_rows: FIXTURE_ROWS, gallery_items: 0 }, target as any);
  assert(verified.every((r: any) => r.ok));
  target.tables.set('member_rows', [{ id: 1 }]); assert.equal((await verifyRestore({ member_rows: FIXTURE_ROWS }, target as any))[0].ok, false); pass(`Restore count verification rejects one row when ${FIXTURE_ROWS.toLocaleString('en-US')} were expected`);
  if(volumeOnly){console.log(`\n${passed} full-volume export/import tests passed (52,013 rows; separate process from exhaustive ZIP permutations).`);process.exit(0);}

  const incompleteAudit = await inspectBackupMedia(inserts.filter((r: any) => !(r.table === 'site_images_backup' && r.values[r.cols.indexOf('path')] === 'chat/avatar.webp')), PUBLIC_ASSET_FILES);
  assert.equal(incompleteAudit.audit.verified, false); assert.equal(incompleteAudit.audit.groups.find((g: any) => g.category === 'bot')!.missing, 1);
  pass('Inspector explicitly flags a missing bot image instead of treating a setting URL as captured bytes');
  const aliases = new Map([[externalUrl, 'ext.png']]);
  const rewritten: any = rewriteMediaValue({ photos: [encodedUrl, encodedUrl.replace('backup-source', 'another-source')], nested: JSON.stringify({ photo: externalUrl }) }, new Map([[encodedKey, 'https://new.example/board.png'], ['ext.png', 'https://new.example/ext.png']]), aliases);
  assert.deepEqual(rewritten.photos, ['https://new.example/board.png', 'https://new.example/board.png']); assert.equal(JSON.parse(rewritten.nested).photo, 'https://new.example/ext.png'); pass('Two old origins sharing a key BOTH rewrite; no single-old-URL Map loss');
  const partial = new FakeDB('https://partial-target.invalid');
  await restoreBackup(inserts, progress, { client: partial as any, onlyTables: ['board_members'], tableCounts: counts });
  assert(partial.files.has(`site-images/${encodedKey}`)); assert.deepEqual(partial.deletes, ['board_members']); pass('Partial Board restore automatically restores required photos without deleting other tables');
  const uploadFailed = new FakeDB('https://failed-target.invalid'); uploadFailed.failUpload = encodedKey;
  await assert.rejects(restoreBackup(inserts, progress, { client: uploadFailed as any, tableCounts: counts }), /before database deletion/);
  assert.equal(uploadFailed.deletes.length, 0); pass('Failed photo uploads abort restore before any database wipe');
  const missingTarget = new FakeDB('https://missing-target.invalid');
  const withoutPhoto = inserts.filter((r: any) => !(r.table === 'site_images_backup' && r.values[r.cols.indexOf('path')] === encodedKey));
  await assert.rejects(restoreBackup(withoutPhoto, progress, { client: missingTarget as any, onlyTables: ['board_members'] }), /missing from backup/);
  assert.equal(missingTarget.deletes.length, 0); pass('Old/incomplete backups cannot report a successful Board restore with missing photos');
  const comments = Array.from({ length: 220 }, (_, i) => ({ table: 'gallery_comments', cols: ['id', 'parent_id', 'text'], values: [`a-child-${i}`, 'z-parent', 'Reply'] }));
  comments.push({ table: 'gallery_comments', cols: ['id', 'parent_id', 'text'], values: ['z-parent', null as any, 'Parent'] });
  const commentDB = new FakeDB('https://comments-target.invalid');
  await restoreBackup(comments, progress, { client: commentDB as any, onlyTables: ['gallery_comments'] });
  assert.equal(commentDB.tables.get('gallery_comments')!.length, 221);
  pass('Gallery replies whose parent sorts after the first 200 rows restore in dependency order');
  const orphanDB = new FakeDB('https://orphan-target.invalid');
  await assert.rejects(restoreBackup(comments.slice(0, 1), progress, { client: orphanDB as any, onlyTables: ['gallery_comments'] }), /missing parent/);
  assert.equal(orphanDB.deletes.length, 0); pass('Missing reply parents are caught before any restore wipe');
  const invalid = new FakeDB('https://invalid-target.invalid');
  await assert.rejects(restoreBackup([{ table: 'site_images_backup', cols: ['path', 'data_base64'], values: ['../bad.png', 'abcd'] }], progress, { client: invalid as any }), /Invalid/);
  assert.equal(invalid.uploads.length, 0); pass('Unsafe backup file paths fail before storage writes');

  const legacy = new FakeDB('https://backup-source.invalid');
  legacy.missingTables = new Set(['gazettes','gazette_events']);
  const legacySnapshot = await generateBackupSql(progress, legacy as any, 'https://fixture-site.invalid');
  assert.deepEqual(legacySnapshot.uninstalledFeatures,['gazettes']);
  assert(!Object.hasOwn(legacySnapshot.tableCounts,'gazettes'));assert(legacySnapshot.sql.includes('NOT INSTALLED'));
  pass('Before Gazette SQL installation, existing backups continue and explicitly mark the absent optional feature instead of claiming its data');
  legacy.tables.set('system_settings',[{key:'gazette_schema_version',value:'1'}]);
  await assert.rejects(generateBackupSql(progress,legacy as any,'https://fixture-site.invalid'),/incomplete tables/);
  legacy.tables.set('system_settings',[]);legacy.missingTables = new Set(['gazette_events']);
  await assert.rejects(generateBackupSql(progress,legacy as any,'https://fixture-site.invalid'),/incomplete tables/);
  pass('An installed-but-unreadable Gazette feature or partial migration still aborts full backup; no silent data loss');
  const preStatus=new FakeDB('https://pre-status.invalid');preStatus.missingTables.add('backup_file_runs');
  const withoutStatus=await generateBackupSql(progress,preStatus as any,'https://fixture-site.invalid');assert(withoutStatus.uninstalledFeatures.includes('backup-file-status-v1'));assert(!Object.hasOwn(withoutStatus.tableCounts,'backup_file_runs'));
  preStatus.tables.set('system_settings',[{key:'backup_file_status_version',value:'1'}]);await assert.rejects(generateBackupSql(progress,preStatus as any,'https://fixture-site.invalid'),/backup_file_runs/);
  pass('Not-yet-installed file history does not break existing backups, while missing history after its installation marker fails visibly');
  const preAccess=new FakeDB('https://pre-access.invalid');preAccess.missingTables=new Set(['gazette_access_requests','gazette_access_mail']);preAccess.tables.set('system_settings',[{key:'gazette_schema_version',value:'2'}]);
  const preAccessSnapshot=await generateBackupSql(progress,preAccess as any,'https://fixture-site.invalid');
  assert.deepEqual(preAccessSnapshot.uninstalledFeatures,['gazette-access-v3']);assert(!Object.hasOwn(preAccessSnapshot.tableCounts,'gazette_access_mail'));assert(!preAccessSnapshot.sql.includes('-- Feature gazettes: NOT INSTALLED'));
  preAccess.tables.set('system_settings',[{key:'gazette_schema_version',value:'3'}]);
  await assert.rejects(generateBackupSql(progress,preAccess as any,'https://fixture-site.invalid'),/incomplete tables/);
  preAccess.tables.set('system_settings',[{key:'gazette_schema_version',value:'2'}]);preAccess.missingTables=new Set(['gazette_access_mail']);
  await assert.rejects(generateBackupSql(progress,preAccess as any,'https://fixture-site.invalid'),/incomplete tables/);
  pass('Pre-v3 backups explicitly report Gazette access as uninstalled without falsely hiding the installed library; installed or half-migrated missing tables abort export');
  source.failTable = 'board_members'; await assert.rejects(generateBackupSql(progress, source as any, 'https://fixture-site.invalid'), /incomplete tables/); source.failTable = ''; pass('Unreadable DB tables abort full export instead of silently generating partial SQL');
  source.failList = true; await assert.rejects(generateBackupSql(progress, source as any, 'https://fixture-site.invalid'), /listing failed/); source.failList = false; pass('Storage permissions/listing failure aborts full export');
  source.failDownload = encodedKey; await assert.rejects(generateBackupSql(progress, source as any, 'https://fixture-site.invalid', { readMedia: reader }), /media .*download denied/); source.failDownload = ''; pass('Photo download failure aborts export; never silently skips or substitutes stale cached photos');
  source.truncateTable = 'member_rows'; await assert.rejects(generateBackupSql(progress, source as any, 'https://fixture-site.invalid'), /pagination was truncated/); source.truncateTable = ''; pass('Server page-size truncation is detected by exact row count');
  const originalStatusRows=source.tables.get('backup_file_runs')!;
  const adaptiveRuns=Array.from({length:281},(_,i)=>({...structuredClone(originalStatusRows[0]),id:`${String(i).padStart(8,'0')}-2222-4222-8222-aaaaaaaaaaaa`}));
  source.tables.set('backup_file_runs',adaptiveRuns);
  source.timeoutAbove.set('backup_file_runs',1);source.timeoutAbove.set('member_rows',100);
  try{
    const adaptive=await generateBackupSql(progress,source as any,'https://fixture-site.invalid',{readMedia:reader});
    assert.equal(adaptive.tableCounts.member_rows,FIXTURE_ROWS);assert.equal(adaptive.tableCounts.backup_file_runs,281);
    assert.deepEqual(source.pageReads.filter(p=>p.table==='backup_file_runs').slice(0,3).map(p=>[p.from,p.size]),[[0,10],[0,1],[1,1]]);
    assert.deepEqual(source.pageReads.filter(p=>p.table==='member_rows').slice(0,3).map(p=>[p.from,p.size]),[[0,1000],[0,100],[100,100]]);
    const adaptiveTarget=new FakeDB('https://backup-target.invalid');
    await restoreBackup(parseBackupSql(adaptive.sql).filter(row=>row.table==='backup_file_runs'),progress,{client:adaptiveTarget as any,onlyTables:['backup_file_runs']});
    assert.deepEqual(adaptiveTarget.tables.get('backup_file_runs'),adaptiveRuns);
    assert.equal(adaptiveTarget.deletes.length,0);assert.equal(adaptiveTarget.uploads.length,0);
  }finally{source.tables.set('backup_file_runs',originalStatusRows);source.timeoutAbove.clear();source.pageReads=[];}
  pass('Actual full SQL builder survives register/inventory statement timeouts, captures every row and restores all 281 nested backup-file histories without deleting existing protected data');
  // Smaller rows for ZIP/XLSX fixture tests; no real Excel uploads occur.
  source.tables.set('member_rows', source.tables.get('member_rows')!.slice(0, 2));
  const zipOptions = { client: source as any, assetBaseUrl: 'https://fixture-site.invalid', cronSecret: 'dummy-cron', readMedia: reader };
  const gallery=new FakeDB('https://backup-source.invalid');
  gallery.tables.set('gallery_items',[{id:'gallery-one',image:'/'+PUBLIC_ASSET_FILES[0],title:'First'},{id:'gallery-two',image:'/'+PUBLIC_ASSET_FILES[0],description:'Second'}]);
  gallery.tables.set('gallery_comments',[{id:'comment-one',item_id:'gallery-one',parent_id:null,text:'First comment'},{id:'comment-two',item_id:'gallery-two',parent_id:'comment-one',text:'Reply on duplicate'}]);
  const galleryExport=await generateBackupSql(progress,gallery as any,'https://fixture-site.invalid');
  const galleryTarget=new FakeDB('https://gallery-target.invalid');await restoreBackup(parseBackupSql(galleryExport.sql),progress,{client:galleryTarget as any,tableCounts:galleryExport.tableCounts});
  assert.equal(galleryTarget.tables.get('gallery_items')!.length,1);assert.equal(galleryTarget.tables.get('gallery_comments')!.length,2);assert(galleryTarget.tables.get('gallery_comments')!.every(row=>row.item_id==='gallery-one'));assert.equal(galleryTarget.tables.get('gallery_comments')![1].parent_id,'comment-one');
  pass('Gallery duplicate merge preserves EVERY comment and threaded reply on the surviving image during export/import');
  const galleryLegacy=[...gallery.tables].filter(([name])=>name.startsWith('gallery_')).flatMap(([table,rows])=>rows.map(row=>({table,cols:Object.keys(row),values:Object.values(row)}))).concat(parseBackupSql(galleryExport.sql).filter(row=>row.table==='site_images_backup'));
  const legacyTarget=new FakeDB('https://legacy-gallery.invalid');await restoreBackup(galleryLegacy,progress,{client:legacyTarget as any,onlyTables:['gallery_items','gallery_comments']});assert.equal(legacyTarget.tables.get('gallery_comments')![1].item_id,'gallery-one');
  const commentOnly=new FakeDB('https://partial-gallery.invalid');await restoreBackup(galleryLegacy,progress,{client:commentOnly as any,onlyTables:['gallery_comments']});assert.equal(commentOnly.tables.get('gallery_comments')![1].item_id,'gallery-two');
  pass('Old duplicate Gallery backups repair comment links; comments-only imports preserve target item IDs');
  const broken=structuredClone(galleryLegacy);const brokenComment=broken.find(row=>row.table==='gallery_comments')!;brokenComment.values[brokenComment.cols.indexOf('item_id')]='missing-item';
  const brokenTarget=new FakeDB('https://broken-gallery.invalid');await assert.rejects(restoreBackup(broken,progress,{client:brokenTarget as any}),/missing Gallery item/);assert.equal(brokenTarget.deletes.length,0);assert.equal(brokenTarget.uploads.length,0);
  pass('Dangling Gallery comment item references fail preflight before ANY upload or deletion');
  const galleryPg=new PGlite();try{
    await galleryPg.exec('create table gallery_items(id text primary key);create table gallery_comments(id text primary key,item_id text references gallery_items(id),parent_id text references gallery_comments(id))');
    await galleryPg.exec("insert into gallery_items values('gallery-one')");
    for(const row of remapGalleryCommentItems(gallery.tables.get('gallery_items')!,gallery.tables.get('gallery_comments')!))await galleryPg.query('insert into gallery_comments values($1,$2,$3)',[row.id,row.item_id,row.parent_id]);
    assert.equal((await galleryPg.query('select * from gallery_comments')).rows.length,2);
  }finally{await galleryPg.close();globalThis.gc?.();}
  pass('Remapped Gallery comments/replies satisfy real PostgreSQL item and parent foreign keys');
  const whole=new FakeDB('https://backup-source.invalid');
  for(const table of BACKUP_TABLES)if(table.name!=='site_images_backup')whole.tables.set(table.name,[{[table.pk]:table.pk==='id'?'66666666-6666-4666-8666-666666666666':`fixture-${table.name}`}]);
  whole.tables.set('profiles',incomplete.slice(0,1).map(row=>({...row,role:'superadmin',sections:'members,backup',area:null})));
  whole.tables.set('system_settings',[{key:'fixture-settings',value:JSON.stringify({smtp:{host:'smtp.example.invalid',port:465},toggles:{notice:true},text:`සිංහල O'Brien \nsecond line`})}]);
  whole.tables.set('gallery_items',[{id:'gallery',image:'/'+PUBLIC_ASSET_FILES[0]}]);whole.tables.set('gallery_comments',[{id:'comment',item_id:'gallery',parent_id:null,text:'Preserved'}]);
  whole.tables.set('gazettes',[]);whole.tables.set('gazette_events',[]);
  const allSnapshot=await generateBackupSql(progress,whole as any,'https://fixture-site.invalid');
  assert.equal(Object.keys(allSnapshot.tableCounts).length,BACKUP_TABLES.length);
  const allTarget=new FakeDB('https://all-target.invalid');await restoreBackup(parseBackupSql(await decryptBackupText(await encryptBackupText(allSnapshot.sql,'fixture-password'),'fixture-password')),progress,{client:allTarget as any,tableCounts:allSnapshot.tableCounts});
  for(const table of BACKUP_TABLES){if(['site_images_backup','system_settings','gallery_items'].includes(table.name))continue;assert.deepEqual(allTarget.tables.get(table.name),table.name==='profiles'?whole.tables.get(table.name)!.map(row=>({...row,password_display:''})):whole.tables.get(table.name),table.name+' payload changed/missing');}
  assert.equal(allTarget.tables.get('system_settings')!.find(row=>row.key==='fixture-settings')!.value,whole.tables.get('system_settings')![0].value);
  assert.equal(allSnapshot.loginRecovery.recoverable,0);assert(!allSnapshot.sql.includes('INSERT INTO auth.users'));assert(!allSnapshot.sql.includes(btoa('fixture-only')));assert(!allSnapshot.sql.includes('fixture-only'));
  pass('Entire generated table catalog traverses encrypted SQL export/import: accounts/roles/grants, settings, business, news, Excel metadata, F28, fuel, contacts, chat and logs (payload fixtures; not a production DB restore)');
source.tables.set('gallery_items',[{id:'notification-photo',title:'Synthetic notification photo',image:''}]);
source.tables.set('gallery_comments',[{id:'notification-comment',item_id:'notification-photo',parent_id:null,author:'Synthetic',text:'Review state fixture',reviewed_at:'2026-10-18T01:00:00.000Z'}]);
  let inventoryPaths:string[]=[],inventoryMediaPaths:string[]=[],inventoryOriginalFiles:any[]=[],inventoryEvidence:any[]=[];
  const zip = await JSZip.loadAsync(await (await generateBackupZip(progress, {...zipOptions,onInventory:(paths,mediaPaths,originalFiles,evidence)=>{inventoryPaths=paths;inventoryMediaPaths=mediaPaths;inventoryOriginalFiles=originalFiles;inventoryEvidence=evidence;}})).arrayBuffer());
  assert.deepEqual(inventoryPaths.sort(),Object.values(zip.files).filter(f=>!f.dir).map(f=>f.name).sort());
  assert(inventoryMediaPaths.some(path=>path.includes('register-originals/')));assert.equal(inventoryOriginalFiles[0].original_file_name,originalMetadata.original_file_name);assert.equal(inventoryEvidence.find(f=>f.path.includes('register-originals/')).sha256,originalMetadata.original_sha256);
  pass('Manual download inventory callback enumerates every actual ZIP member plus embedded media and original Excel names, without reopening an encrypted archive');
  assert.deepEqual(await zip.file(`media/${encodedKey}`)!.async('uint8array'), imageBytes);
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
  for(const file of [{path:'supabase/schema.sql',content:readFileSync('supabase/schema.sql','utf8')},...BACKUP_SQL_SUPPLEMENTS])assert.equal(await zip.file('sql/'+file.path)!.async('string'),file.content);
  const externalRecovery=JSON.parse(await zip.file('recovery/EXTERNAL-SERVICES.json')!.async('string'));assert.equal(externalRecovery.automaticExecution,false);assert.equal(externalRecovery.manualOnly.find((item:any)=>item.item==='hosting-environment').included,false);
  assert(zip.file('recovery/MANUAL-SETUP-SI.txt'));
  pass('Actual ZIP includes each repository SQL source separately with exact bytes plus combined schema and an honest no-auto-execution external recovery checklist');
  assert(await verifyBackupArchive(zip,manifest));pass('Real generated full ZIP passes the same strict archive security verifier used by Browser Import');
  const recoveryGuide=await zip.file('RECOVERY.txt')!.async('string');
  assert(recoveryGuide.includes('Existing accounts/passwords overwrite නොවේ'));
  assert(recoveryGuide.includes('Manual database.sql restore ක්‍රමය Auth accounts/passwords නොසාදයි'));
  assert(!recoveryGuide.includes('login accounts password සහිතව'));assert(!recoveryGuide.includes('පරණ superadmin password එකෙන් login'));
  // Canonical recovery checklist must not promise unattended bootstrap or password rollback.
  pass('Generated recovery checklist requires target-root bootstrap and distinguishes encrypted missing-only Auth recovery from manual SQL/legacy imports');
  const loginAudit=JSON.parse(await zip.file('LOGIN-RECOVERY.json')!.async('string'));assert.deepEqual(manifest.loginRecovery,generated.loginRecovery);assert.equal(loginAudit.missingCredentials,REGISTRATION_AREAS.length+1);assert.equal(loginAudit.browserImportCreatesAuthUsers,false);assert(!JSON.stringify(loginAudit).includes('@members'));
  pass('Full ZIP and manifest expose accurate non-sensitive login recovery limits and missing-credential counts');

  for (const [path, info] of Object.entries(manifest.files) as [string, any][]) assert.equal(await sha256Hex(await zip.file(path)!.async('uint8array')), info.sha256);
  assert(zip.file('schema.sql')); assert(zip.file('Members-Register.xlsx')); assert(zip.file('Voters-Register.csv')); assert(zip.file('site-source/src/components/registration-area-picker.tsx'));
  const verifiedInventory = JSON.parse(await zip.file('MEDIA-VERIFICATION.json')!.async('string'));
  assert.equal(verifiedInventory.groups.find((g: any) => g.category === 'templates').captured, 70);
  assert(!JSON.stringify(verifiedInventory).includes('not-a-real-token')); assert(!JSON.stringify(verifiedInventory).includes(encodedKey));
  pass('Full ZIP contains visible media/board binary, schema, source, registers, and valid hashes for EVERY file');
  for(const file of SITE_SOURCE_FILES)assert.equal(await zip.file(`site-source/${file.path}`)!.async('string'),file.content);
  const iskoolaPath='public/fonts/IskoolaPota-Regular.ttf';
  assert.deepEqual(await zip.file('site-assets/'+iskoolaPath)!.async('nodebuffer'),readFileSync(iskoolaPath));
  assert.equal(manifest.files['site-assets/'+iskoolaPath].sha256,await sha256Hex(readFileSync(iskoolaPath)));
  assert.equal(await zip.file('site-assets/public/fonts/IskoolaPota-NOTICE.txt')!.async('string'),readFileSync('public/fonts/IskoolaPota-NOTICE.txt','utf8'));
  for(const path of ['src/app/globals.css','tailwind.config.ts'])assert.equal(await zip.file('site-source/'+path)!.async('string'),readFileSync(path,'utf8'));
  pass('Actual ZIP preserves owner-supplied Iskoola Pota font bytes/hash, copyright notice and exact UI font configuration');
  assert.equal(await zip.file('site-source/scripts/test-sinhala-typography.mts')!.async('string'),readFileSync('scripts/test-sinhala-typography.mts','utf8'));
  assert((await zip.file('site-source/src/app/globals.css')!.async('string')).includes('U+200C-200D'));
  pass('Actual backup source includes the Sinhala conjunct-font fix and its Unicode/browser regression test');
  for(const path of ['src/app/not-found.tsx','scripts/test-not-found.mts'])assert.equal(await zip.file('site-source/'+path)!.async('string'),readFileSync(path,'utf8'));
  pass('Actual ZIP preserves the animated bilingual 404 and its behavioral regression test');
  for(const path of ['src/lib/business-copy.ts','src/components/public-page-headings.tsx','scripts/test-sinhala-copy.mts'])assert.equal(await zip.file('site-source/'+path)!.async('string'),readFileSync(path,'utf8'));
  pass('Actual ZIP preserves Sinhala editorial display correction, localized headings and behavioral regression source');
  for(const path of ['src/app/hub/hub.html','src/app/hub/route.ts','src/lib/hub-document.ts','src/lib/admin-locale.tsx','src/lib/member-session-window.ts','src/components/session-guard.tsx','src/app/globals.css'])assert.equal(await zip.file('site-source/'+path)!.async('string'),readFileSync(path,'utf8'));
  for(const path of ['recovery/RESPONSIBILITIES.json','recovery/AUTOMATIC-STEPS-SI.txt','recovery/MANUAL-ADMIN-STEPS-SI.txt'])assert(zip.file(path));
  const responsibilities=JSON.parse(await zip.file('recovery/RESPONSIBILITIES.json')!.async('string'));assert(responsibilities.manualOwnerAdmin.some((v:string)=>v.includes('deploy')));assert(responsibilities.neverAutomatic.includes('Execute uploaded SQL/code'));
  pass('Actual plain backup contains exact uploaded Hub, nonce route, locale/style/session source and separately verifiable manual/automatic recovery guides');
  const archivedSchema=await zip.file('schema.sql')!.async('string');
  assert(archivedSchema.includes('MEMBER REGISTRATION AREAS MIGRATION START'));assert(archivedSchema.includes('live_officer_service_open(clock_timestamp())'));assert(archivedSchema.includes('can_restore_gazettes'));assert(archivedSchema.includes("gazette_schema_version','3"));
  assert(!Object.keys(zip.files).some(path=>/(^|\/)\.env(?:\.|$)/.test(path)));
  pass('Normal ZIP carries every actual release source byte plus canonical Gazette-v3/signup SQL, with no environment files');
  assert.equal(archivedSchema,combinedSchema);
  for(const path of ['src/lib/password-policy.ts','src/lib/backup-whole-archive.ts','src/lib/supabase/client.ts','src/lib/supabase/server.ts','src/app/api/auth/session/route.ts','src/app/api/admin-reset-password/route.ts','src/components/session-guard.tsx','scripts/test-security-hardening.mts'])assert.equal(await zip.file('site-source/'+path)!.async('string'),readFileSync(path,'utf8'));
  assert(archivedSchema.includes('-- PASSWORD PRIVACY HARDENING START'));assert(archivedSchema.includes('create trigger a_discard_profile_password_copy'));
  pass('Actual ZIP includes exact current security/session/encryption source plus the canonical password-privacy owner-run SQL');
  const legacyPasswordTarget=new FakeDB('https://legacy-password-target.invalid');
  await restoreBackup([{table:'profiles',cols:['id','auth_email','password_display'],values:['legacy-password-fixture','fixture@example.invalid',btoa('legacy-only-fixture')]}],progress,{client:legacyPasswordTarget as any,onlyTables:['profiles']});
  assert.equal(legacyPasswordTarget.tables.get('profiles')!.find(row=>row.id==='legacy-password-fixture')!.password_display,'');
  assert(!legacyPasswordTarget.deletes.includes('profiles'));
  pass('Actual Browser Import scrubs legacy reversible passwords before profile upsert, without deleting login profiles');
  assert(archivedSchema.includes('member_registration_email_required_ready'));
  assert(archivedSchema.includes("if not public.valid_registration_email(meta->>'notification_email')"));
  assert((await zip.file('site-source/src/app/register/page.tsx')!.async('string')).includes('Email address (required)'));
  assert((await zip.file('site-source/src/lib/knowledge.ts')!.async('string')).includes('A valid real email address is required'));
  pass('Exported ZIP contains the exact mandatory-email canonical SQL, required registration UI, validation and current chatbot instructions');
  const sqlInventory=JSON.parse(await zip.file('SQL-INVENTORY.json')!.async('string'));
  assert.deepEqual(sqlInventory.sourceFiles,['supabase/schema.sql',...BACKUP_SQL_SUPPLEMENTS.map(file=>file.path)]);
  assert.equal(sqlInventory.schemaSha256,await sha256Hex(archivedSchema));assert.equal(sqlInventory.dataEncrypted,false);
  for(const file of BACKUP_SQL_SUPPLEMENTS)assert(archivedSchema.includes(file.content));
  const sqlGuide=await zip.file('SQL-INSTALLATION-SI.txt')!.async('string');
  assert(sqlGuide.includes('Browser Import එක SQL/source run නොකරයි'));assert(sqlGuide.includes('schema.sql මුලින් run කරන්න'));
  for(const path of ['SQL-INVENTORY.json','SQL-INSTALLATION-SI.txt'])assert.equal(manifest.files[path].sha256,await sha256Hex(await zip.file(path)!.async('uint8array')));
  pass('Normal ZIP inventories all current SQL sources, preserves exact installer bytes and hashes, and ships verified Sinhala manual-install instructions');
  assert.deepEqual(parseBackupSql(await zip.file('database.sql')!.async('string')).filter(row=>row.table==='profiles'),parseBackupSql(generated.sql).filter(row=>row.table==='profiles'));
  pass('Normal ZIP profile SQL exactly matches the snapshot restored twice through Browser Import into PostgreSQL, including email/NULL values and atomic signup validation');

  const recoveredRoot=mkdtempSync(join(tmpdir(),'release-source-recovery-'));
  try{
    const archivePath=join(recoveredRoot,'backup.zip'),output=join(recoveredRoot,'recovered');
    writeFileSync(archivePath,await zip.generateAsync({type:'nodebuffer'}));
    globalThis.gc?.();
    const recover=spawnSync(process.execPath,[resolve('public/recovery/recover-backup.mjs'),archivePath,output,'--password-stdin'],{cwd:recoveredRoot,encoding:'utf8',input:'\n',maxBuffer:8*1024*1024});
    assert.equal(recover.status,0,recover.stderr);
    const recoveredSource=join(output,'project');
    assert.deepEqual(readFileSync(join(recoveredSource,'public/fonts/IskoolaPota-Regular.ttf')),readFileSync('public/fonts/IskoolaPota-Regular.ttf'));
    for(const file of SITE_SOURCE_FILES)assert.equal(readFileSync(join(recoveredSource,file.path),'utf8'),file.content);
    for(const path of ['src/app/hub/hub.html','src/app/icon.svg','src/app/apple-icon.svg'])assert.equal(readFileSync(join(recoveredSource,path),'utf8'),readFileSync(path,'utf8'));
    assert.equal(readFileSync(join(recoveredSource,'public/recovery/recover-backup.mjs'),'utf8'),readFileSync('public/recovery/recover-backup.mjs','utf8'));
    const regen=spawnSync(process.execPath,[join(recoveredSource,'scripts/gen-site-source.mjs')],{cwd:recoveredSource,encoding:'utf8'});
    assert.equal(regen.status,0,regen.stderr);assert(readFileSync(join(recoveredSource,'src/lib/gazette-sql.generated.ts'),'utf8').includes('can_restore_gazettes'));
    assert(readFileSync(join(recoveredSource,'src/lib/backup-catalog.generated.ts'),'utf8').includes('gazette_events'));
    assert(readFileSync(join(recoveredSource,'src/lib/site-source.generated.ts'),'utf8').includes('registration-area-picker.tsx'));
    if(process.env.RECOVERY_PROJECT_STAGE){
      assert(!existsSync(process.env.RECOVERY_PROJECT_STAGE),'Recovery staging path must not already exist');
      cpSync(recoveredSource,process.env.RECOVERY_PROJECT_STAGE,{recursive:true});
    }
  }finally{rmSync(recoveredRoot,{recursive:true,force:true});}
  pass('Standalone no-site recovery tool materializes every actual ZIP source file and public asset; extracted source regenerates SQL/catalog/build metadata without the original repository');
  assert.equal(await zip.file('recovery/recover-backup.mjs')!.async('string'),readFileSync('public/recovery/recover-backup.mjs','utf8'));
  const restorable=JSON.parse(await zip.file('recovery/RESTORABILITY.json')!.async('string'));assert.equal(restorable.completeProviderRecovery,false);assert.equal(restorable.codeSqlAutoExecution,false);assert(restorable.prerequisites.length>0);assert(zip.file('recovery/START-HERE-SI.txt'));
  pass('Actual backup ships the exact offline recovery tool, honest infrastructure prerequisites and explicit root-bootstrap/deploy/runbook steps');

  assert.deepEqual(await zip.file(`media/site-buckets/gazettes/${gazettePath}`)!.async('uint8array'),gazetteBytes);
  const plainZipTarget=new FakeDB('https://plain-zip-target.invalid');
  const targetAuditRow={id:'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb',actor:'Current Admin',actor_role:'superadmin',action:'BACKUP_IMPORT_STARTED',detail:'{"status":"started"}',created_at:'2026-10-18T02:00:00Z'};
  plainZipTarget.tables.set('admin_activity_logs',[targetAuditRow]);
  const liveRun={...source.tables.get('backup_file_runs')![0],id:'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb',phase:'restoring'};plainZipTarget.tables.set('backup_file_runs',[liveRun]);
  await restoreBackup(parseBackupSql(await zip.file('database.sql')!.async('string')),progress,{client:plainZipTarget as any});
  assert.deepEqual(plainZipTarget.files.get(`gazettes/${gazettePath}`)!.bytes,gazetteBytes);
  assert.equal(plainZipTarget.tables.get('gazettes')![0].downloads,2);
  assert((await reexport(plainZipTarget)).mediaAudit.verified);
  assertWorkflowData(plainZipTarget);
  assert.equal(plainZipTarget.tables.get('profiles')![0].notification_email,'member@example.com');
  assert.equal(plainZipTarget.tables.get('system_settings')!.find(row=>row.key==='gazette_access_required')!.value,'1');
  const accessNotReady=new FakeDB('https://not-ready.invalid');accessNotReady.gazetteAccessReady=false;
  await assert.rejects(restoreBackup(parseBackupSql(await zip.file('database.sql')!.async('string')),progress,{client:accessNotReady as any}),/Gazette access v3 SQL/);
  assert.equal(accessNotReady.deletes.length,0);assert.equal(accessNotReady.uploads.length,0);
  pass('ZIP import preserves real Gazette grants, server timestamps, email routes/addresses, typed SMTP acknowledgements and download toggle; missing v3 SQL fails before side effects');
  for(const notification_email of ['member@example.com',null]){
    const emailOnly=new FakeDB('https://email-only.invalid');emailOnly.gazetteAccessReady=false;
    const rows=parseBackupSql(`INSERT INTO public.profiles (id,notification_email) VALUES ('11111111-1111-4111-8111-111111111111',${notification_email===null?'NULL':"'member@example.com'"});`);
    await restoreBackup(rows,progress,{client:emailOnly as any,onlyTables:['profiles']});
    assert.equal(emailOnly.tables.get('profiles')![0].notification_email,notification_email);assert(!emailOnly.rpcCalls.includes('gazette_access_ready'));
    const missingEmail=new FakeDB('https://email-missing.invalid');missingEmail.notificationEmailReady=false;
    await assert.rejects(restoreBackup(rows,progress,{client:missingEmail as any,onlyTables:['profiles']}),/registration email SQL update/);
    assert.equal(missingEmail.deletes.length,0);assert.equal(missingEmail.uploads.length,0);
  }
  pass('Email-only profile restore does not require Gazette SQL, while a missing email column (including NULL values) fails safely before any upload/wipe');
  const settingsOnly=new FakeDB('https://selected-settings.invalid');settingsOnly.gazetteAccessReady=false;settingsOnly.notificationEmailReady=false;settingsOnly.areaSchemaReady=false;settingsOnly.restoreAllowed=false;
  await restoreBackup(parseBackupSql(await zip.file('database.sql')!.async('string')),progress,{client:settingsOnly as any,onlyTables:['system_settings']});
  assert.deepEqual(settingsOnly.rpcCalls,[]);assert.deepEqual(settingsOnly.deletes,['system_settings']);
  const emptyAccess=new FakeDB('https://empty-access.invalid');emptyAccess.gazetteAccessReady=false;
  await assert.rejects(restoreBackup([],progress,{client:emptyAccess as any,onlyTables:['gazette_access_mail'],tableCounts:{gazette_access_mail:0}}),/Gazette access v3 SQL/);
  assert.equal(emptyAccess.deletes.length,0);
  pass('Selected-table import checks only selected features; empty outbox restores still require readiness before deleting existing jobs');
  pass('Normal ZIP private Gazette PDF is extracted, imported and re-exported with exact bytes and counters');

  globalThis.gc?.();
  const sealedBytes = await (await generateBackupZip(progress, { ...zipOptions, encryptPassword: 'fixture-password' })).arrayBuffer();
  const outerZip = await JSZip.loadAsync(sealedBytes);assert.deepEqual(Object.keys(outerZip.files),[WHOLE_ARCHIVE_PATH]);
  await assert.rejects(openBackupArchive(sealedBytes,'wrong-password'),/password|corrupt/);
  const encryptedZip = await openBackupArchive(sealedBytes,'fixture-password');
  const offlineEncryptedRoot=mkdtempSync(join(tmpdir(),'offline-full-zip-'));
  try{
    const input=join(offlineEncryptedRoot,'encrypted.zip'),out=join(offlineEncryptedRoot,'recovered');writeFileSync(input,Buffer.from(sealedBytes));
    const recovered=spawnSync(process.execPath,[resolve('public/recovery/recover-backup.mjs'),input,out,'--password-stdin'],{cwd:offlineEncryptedRoot,encoding:'utf8',input:'fixture-password\n',maxBuffer:8*1024*1024});
    assert.equal(recovered.status,0,recovered.stderr);assert.equal(await sha256Hex(readFileSync(join(out,'DATABASE-REVIEW.sql'))),JSON.parse(await encryptedZip.file('manifest.json')!.async('string')).databasePlainSha256);
    assert.equal(readFileSync(join(out,'project/src/lib/backup.ts'),'utf8'),readFileSync('src/lib/backup.ts','utf8'));
  }finally{rmSync(offlineEncryptedRoot,{recursive:true,force:true});}
  pass('Actual generated full encrypted backup decrypts/materializes offline without site/API/npm and yields hash-matching plaintext SQL plus current app source');

  pass('Encrypted backup exposes only authenticated ciphertext: SQL/source, manifest, registers and images all require the password');
  assert(await verifyBackupArchive(encryptedZip,JSON.parse(await encryptedZip.file('manifest.json')!.async('string'))));pass('Real encrypted full ZIP passes strict inventory/path/hash checks without plaintext uploaded media');
  assert.equal(Object.keys(encryptedZip.files).filter((p) => p.startsWith('media/')).length, 0);
  const plain = await decryptBackupText(await encryptedZip.file('database.sql')!.async('string'), 'fixture-password');
  const decryptedInspection = await inspectBackupMedia(parseBackupSql(plain), PUBLIC_ASSET_FILES);
  assert.equal(decryptedInspection.audit.groups.find((g: any) => g.category === 'bot')!.captured, 1);
  assert.equal(decryptedInspection.audit.groups.find((g: any) => g.category === 'templates')!.captured, 70);
  assert(JSON.parse(await encryptedZip.file('MEDIA-VERIFICATION.json')!.async('string')).encrypted);
  const encryptedImages = await encryptedZip.file(ENCRYPTED_MEDIA_PATH)!.async('string');
  assert(!encryptedImages.includes(encodedKey)); assert(!encryptedImages.includes(btoa('EXTERNAL-BOARD-PHOTO')));
  const mediaPack = await decryptMediaPackage(encryptedImages, 'fixture-password');
  await verifyMediaPackageMatchesSql(mediaPack, decryptedInspection);
  assert.deepEqual(Buffer.from(mediaPack.media.find(f => f.path === encodedKey)!.b64, 'base64'), Buffer.from(imageBytes));
  assert.equal(mediaPack.audit.groups.find(g => g.category === 'board')!.captured, 2);
  assert.equal(mediaPack.audit.groups.find(g => g.category === 'templates')!.captured, 70);
  pass('Independent encrypted image payload contains actual Board/bot/70 template bytes and matches every SQL file hash');
  await assert.rejects(decryptMediaPackage(encryptedImages, 'wrong-password'), /password|corrupt/);
  await assert.rejects(verifyMediaPackageMatchesSql(mediaPack, { ...decryptedInspection, audit: { ...decryptedInspection.audit, files: [] } }), /does not match/);
  pass('Wrong image password and mismatched SQL/image archives fail verification instead of displaying success');
  const corruptPack = structuredClone(mediaPack); corruptPack.media[0].b64 = btoa('WRONG-IMAGE-BYTES');
  const corruptEnvelope = await encryptBackupText(JSON.stringify({ format: 'mpcs-encrypted-media-v1', ...corruptPack }), 'fixture-password');
  await assert.rejects(decryptMediaPackage(corruptEnvelope, 'fixture-password'), /bytes\/hash mismatch/);
  pass('Decrypted image package with a missing/changed original binary is rejected by its per-file SHA-256');
  pass('Encrypted ZIP still verifies/extracts bot and 70 template images locally with NO plaintext media leak');
  assert(!Object.keys(encryptedZip.files).some(path=>path.includes(gazettePath)));
  assert.deepEqual(Buffer.from(mediaPack.media.find(f=>f.path===`site-buckets/gazettes/${gazettePath}`)!.b64,'base64'),Buffer.from(gazetteBytes));
  const encryptedTarget=new FakeDB('https://encrypted-target.invalid');
  await restoreBackup(parseBackupSql(plain),progress,{client:encryptedTarget as any});
  assert.deepEqual(encryptedTarget.tables.get('backup_secrets'),secretRows);
  const restoredSecretRows=encryptedTarget.tables.get('backup_secrets')! as {key:string;value:string}[];
  const scheduledSecrets=parseScheduleSecrets(restoredSecretRows);
  assert.equal(scheduledSecrets.megaPassword,secretRows.find(r=>r.key==='mega_password')!.value);
  assert.equal(scheduledSecrets.encryptionPassword,encodedUrl);
  const restoredSettingMap=new Map(encryptedTarget.tables.get('system_settings')!.map(row=>[row.key,row.value]));
  assert.deepEqual(parseScheduleSettings(key=>restoredSettingMap.get(key)),scheduleFixture);
  const {readMegaAccounts}=await import('../src/lib/mega-accounts');
  assert.deepEqual(readMegaAccounts(restoredSecretRows),multiMegaFixture);
  assert.equal(JSON.parse(restoredSecretRows.find(r=>r.key==='mega_rotation_v1')!.value).activeId,'fallback');
  for(const path of ['src/lib/mega-accounts.ts','src/lib/mega-backup-server.ts','src/components/mega-accounts-settings.tsx','src/app/api/admin/mega-accounts/route.ts','scripts/test-mega-failover.mts'])assert.equal(await zip.file('site-source/'+path)!.async('string'),readFileSync(path,'utf8'));
  pass('Actual encrypted ZIP restores every MEGA account/password byte, priority, per-account folder and rotation state; actual source archive includes failover/config/API/UI/tests');
  pass('Real encrypted full ZIP restores exact MEGA/SMTP/cron/import/download/encryption and future secrets plus hourly/350-copy destination settings; scheduler parser consumes restored values');
  const savedServiceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-service-key';
  const savedFetch=globalThis.fetch;
  try{
    const {loadSmtp}=await import('../src/lib/mail-server');
    globalThis.fetch=(async(input:any)=>{const url=new URL(String(input));assert.equal(url.origin,'https://backup-source.invalid');assert.equal(url.pathname,'/rest/v1/backup_secrets');return Response.json(restoredSecretRows);}) as typeof fetch;
    const smtp=await loadSmtp();assert(smtp);assert.equal(smtp.pass,externalUrl);assert.equal(smtp.host,'smtp.example.invalid');assert.equal(smtp.port,587);assert.equal(smtp.secure,false);
    pass('Actual SMTP configuration loader consumes restored credentials without media rewriting or sending email (mocked database transport only)');
  }finally{globalThis.fetch=savedFetch;if(savedServiceKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=savedServiceKey;}
  assert.deepEqual(encryptedTarget.files.get(`gazettes/${gazettePath}`)!.bytes,gazetteBytes);
  assert.equal(encryptedTarget.tables.get('gazettes')![0].views,7);
  assert.equal(encryptedTarget.tables.get('profiles')!.find(r=>r.id==='77777777-7777-4777-8777-777777777777')!.area,'පඬුවස්නුවර');
  assert.equal(encryptedTarget.tables.get('gazette_events')!.length,1);
  assertWorkflowData(encryptedTarget);pass('Encrypted ZIP restores all Gazette workflow statuses, durable mail acknowledgement arrays and Sinhala chat records exactly, without leaking plaintext media');
  assert.deepEqual(encryptedTarget.tables.get('business_services')![0].features_en,serviceFeatures);assert.deepEqual(encryptedTarget.tables.get('business_services')![0].features_si,[]);
  pass('Encrypted ZIP feature arrays also restore with exact element types and contents');
  const originalKey=new URL(originalMetadata.original_file_url).pathname.split('/register-originals/')[1];
  assert.deepEqual(encryptedTarget.files.get('register-originals/'+originalKey)!.bytes,originalWorkbookBytes);
  const restoredOriginal=encryptedTarget.tables.get('data_files')!.find(row=>row.id==='original-file-fixture')!;
  assert.equal(restoredOriginal.original_sha256,originalMetadata.original_sha256);assert.equal(restoredOriginal.original_file_name,originalMetadata.original_file_name);
  assert(restoredOriginal.original_file_url.startsWith('https://encrypted-target.invalid/storage/v1/object/authenticated/register-originals/'));assert(!restoredOriginal.original_file_url.includes('?'));
  const originalReexport=await reexport(encryptedTarget);assert(originalReexport.mediaRows.some((file:any)=>file.path==='site-buckets/register-originals/'+originalKey&&file.b64===Buffer.from(originalWorkbookBytes).toString('base64')));
  const damagedOriginal=parseBackupSql(plain);const damagedMetadata=damagedOriginal.find(row=>row.table==='data_files'&&row.cols.includes('original_sha256'))!;damagedMetadata.values[damagedMetadata.cols.indexOf('original_sha256')]='0'.repeat(64);
  const safeOriginalTarget=new FakeDB('https://safe-original.invalid');await assert.rejects(restoreBackup(damagedOriginal,progress,{client:safeOriginalTarget as any,onlyTables:['data_files']}),/spreadsheet size\/hash mismatch/);assert.equal(safeOriginalTarget.uploads.length,0);assert.equal(safeOriginalTarget.deletes.length,0);
  pass('Original private XLSM bytes/name/size/hash survive encrypted ZIP import/re-export with a durable authenticated target locator; tampering fails before any upload/delete');
  const encryptedCounts=registrationAreaCounts(encryptedTarget.tables.get('profiles')!);for(const area of REGISTRATION_AREAS)assert.equal(encryptedCounts.get(area),1);assert.equal(encryptedCounts.get(UNSPECIFIED_AREA),1);
  for(const file of SITE_SOURCE_FILES)assert.equal(await encryptedZip.file(`site-source/${file.path}`)!.async('string'),file.content);
  pass('Encrypted ZIP decrypt/import restores all 52 area values/counts and retains every current design/feature source file exactly');
  for(const path of ['recovery/RESPONSIBILITIES.json','recovery/AUTOMATIC-STEPS-SI.txt','recovery/MANUAL-ADMIN-STEPS-SI.txt','site-source/src/app/hub/hub.html','site-source/src/lib/member-session-window.ts'])assert.equal(await encryptedZip.file(path)!.async('string'),await zip.file(path)!.async('string'));
  pass('Actual whole-encrypted backup decrypts to the same exact Hub/session/manual-auto recovery files as Encryption OFF; no plaintext siblings are exposed');
  for(const db of [plainZipTarget,encryptedTarget]){
    assert.equal(db.tables.get('bot_usage_sessions')![0].active_until,'1970-01-01T00:00:00.000Z');
    assert.deepEqual(db.tables.get('bot_api_attempts'),source.tables.get('bot_api_attempts'));
    assert.deepEqual(db.tables.get('bot_usage_events'),source.tables.get('bot_usage_events'));
  }
  for(const db of [plainZipTarget,encryptedTarget]){
    assert.equal(db.tables.get('gallery_comments')![0].reviewed_at,'2026-10-18T01:00:00.000Z');
    assert.deepEqual(db.tables.get('admin_sidebar_signals'),source.tables.get('admin_sidebar_signals'));
  }
  pass('Notification review metadata and count-only signal inventory survive actual plain/encrypted ZIP exports and imports; source workflow state remains backed up');
  for(const db of [plainZipTarget,encryptedTarget])assert(db.tables.get('admin_activity_logs')!.some(row=>row.id==='aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'&&row.action==='BACKUP_IMPORT'));
  assert(plainZipTarget.tables.get('admin_activity_logs')!.some(row=>row.id===targetAuditRow.id));assert(!plainZipTarget.deletes.includes('admin_activity_logs'));
  pass('Actual plain/encrypted ZIP restore preserves archived admin activities and merges rather than wiping newer target restore-start history');
  for(const db of [plainZipTarget,encryptedTarget])assert.deepEqual(db.tables.get('backup_file_runs')!.find(r=>r.id==='aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa'),source.tables.get('backup_file_runs')![0]);
  assert(plainZipTarget.tables.get('backup_file_runs')!.some(r=>r.id===liveRun.id));assert(!plainZipTarget.deletes.includes('backup_file_runs'));
  pass('Actual plain/encrypted ZIP round trips preserve exact dated per-file status inventories and merge newer target runs rather than wiping restore history');
  const missingStatus=new FakeDB('https://missing-status.invalid');missingStatus.missingTables.add('backup_file_runs');
  await assert.rejects(restoreBackup(parseBackupSql(plain),progress,{client:missingStatus as any,onlyTables:['backup_file_runs']}),/BACKUP FILE STATUS HISTORY/);assert.equal(missingStatus.uploads.length,0);assert.equal(missingStatus.deletes.length,0);
  pass('Restoring archived file-status history requires its SQL before any file upload/database deletion');

  {
    const rows=parseBackupSql(plain).filter(row=>row.table==='site_images_backup'&&['path','data_base64'].every(c=>row.cols.includes(c))).filter(row=>String(row.values[row.cols.indexOf('path')])==='site-buckets/register-originals/'+originalKey);
    assert.equal(rows.length,1);
    const verified=new FakeDB('https://file-verified.invalid'),events:any[]=[];
    await restoreBackup(rows,progress,{client:verified as any,onlyTables:['site_images_backup'],verifyFiles:true,onFile:event=>events.push(event)});
    assert.deepEqual(events.map(e=>e.state),['restoring','restored']);assert(verified.downloads.includes('register-originals/'+originalKey));assert.deepEqual(verified.files.get('register-originals/'+originalKey)!.bytes,originalWorkbookBytes);
    pass('Backup Status green tick is emitted by the actual restore engine only after uploaded private XLSM bytes are read back and SHA-256 verified');
    const failed=new FakeDB('https://file-failed.invalid'),failEvents:any[]=[];failed.failDownload=originalKey;
    await assert.rejects(restoreBackup(rows,progress,{client:failed as any,onlyTables:['site_images_backup'],verifyFiles:true,onFile:event=>failEvents.push(event)}),/readback failed/);
    assert.deepEqual(failEvents.map(e=>e.state),['restoring','failed']);assert.equal(failed.deletes.length,0);
    pass('Upload success followed by denied storage readback yields a failed file, no green tick and no database wipe');
    const corrupt=new FakeDB('https://file-corrupt.invalid'),corruptEvents:any[]=[];
    const realFrom=corrupt.storage.from;
    corrupt.storage.from=(bucket:string)=>({...realFrom(bucket),download:async()=>({data:new Blob(['corrupt']),error:null})});
    await assert.rejects(restoreBackup(rows,progress,{client:corrupt as any,onlyTables:['site_images_backup'],verifyFiles:true,onFile:event=>corruptEvents.push(event)}),/byte\/hash verification failed/);
    assert.deepEqual(corruptEvents.map(e=>e.state),['restoring','failed']);assert.equal(corrupt.deletes.length,0);
    pass('Mismatched storage readback bytes cannot turn a filename green and stop before destructive database changes');
  }

  pass('Plain and whole-encrypted ZIPs preserve per-key API/token counters and bot message history exactly, while restored heartbeat sessions never reappear as live users');

  const authPackets=await readAuthPackets(encryptedZip);assert.equal(authPackets.flatMap(packet=>packet.ids).length,source.tables.get('profiles')!.length);
  const restoredAuth=await openAuthRecovery(authPackets[0].envelope,'fixture-password');assert.equal(restoredAuth.users.length,source.tables.get('profiles')!.length);
  assert(restoredAuth.users.every(user=>user.password_hash.startsWith('$2b$')));
  assert.equal(JSON.parse(await encryptedZip.file('LOGIN-RECOVERY.json')!.async('string')).recoverable,source.tables.get('profiles')!.length);
  pass('Actual encrypted full ZIP includes server-encrypted Auth hashes/IDs with complete profile coverage and recoverable-count metadata');
  const encryptedSchema=await encryptedZip.file('schema.sql')!.async('string');assert.equal(encryptedSchema,archivedSchema);
  const encryptedSqlInventory=JSON.parse(await encryptedZip.file('SQL-INVENTORY.json')!.async('string'));
  assert.deepEqual(encryptedSqlInventory.sourceFiles,sqlInventory.sourceFiles);assert.equal(encryptedSqlInventory.dataEncrypted,true);
  assert.equal(encryptedSqlInventory.schemaSha256,await sha256Hex(encryptedSchema));
  assert.equal(await encryptedZip.file('SQL-INSTALLATION-SI.txt')!.async('string'),sqlGuide);
  pass('Encrypted ZIP retains all SQL source bytes/inventory and safe run-order instructions without executing imported SQL');
  assert.deepEqual(parseBackupSql(plain).filter(row=>row.table==='profiles'),parseBackupSql(generated.sql).filter(row=>row.table==='profiles'));
  for(const art of ['mail-approved.png','mail-notification.png'])assert.deepEqual(await encryptedZip.file('site-assets/public/images/'+art)!.async('uint8array'),new Uint8Array(readFileSync('public/images/'+art)));
  pass('Encrypted ZIP recovers the same required-email SQL/profile behavior and exact professional-email artwork, while preserving private-media encryption');


  const encryptedAgain=await reexport(encryptedTarget);
  assert(encryptedAgain.mediaAudit.verified);
  assert.deepEqual(Buffer.from(encryptedAgain.mediaRows.find((f:any)=>f.path===`site-buckets/gazettes/${gazettePath}`)!.b64,'base64'),Buffer.from(gazetteBytes));
  pass('Encrypted ZIP Gazette PDF stays encrypted and survives decrypt/import/re-export with exact bytes and usage');

  assert(plain.includes(Buffer.from(imageBytes).toString('base64'))); assert(plain.includes(btoa('EXTERNAL-BOARD-PHOTO'))); pass('Encrypted SQL retains media bytes, with NO unencrypted uploaded-media copies in ZIP');
  httpFailure = '/' + PUBLIC_ASSET_FILES[0]; await assert.rejects(generateBackupZip(progress, zipOptions), /Public asset download failed/); httpFailure = ''; pass('Missing public assets fail full ZIP export visibly');
  schemaFailure = true; await assert.rejects(generateBackupZip(progress, zipOptions), /schema.sql/); schemaFailure = false; pass('Missing canonical schema fails full ZIP export visibly');
  snapshotFailure = true; await assert.rejects(generateBackupZip(progress, zipOptions), /source snapshot/); snapshotFailure = false; pass('Empty/unavailable source snapshot fails full ZIP export visibly');
  const special = new FakeDB('https://backup-source.invalid');
  special.tables.set('system_settings', [{ key: 'chat_bot_avatar', value: `data:image/png;base64,${Buffer.from(imageBytes).toString('base64')}` }, { key: 'template_background_image', value: '/custom-assets/banner?variant=2' }]);
  const specialExport = await generateBackupSql(progress, special as any, 'https://fixture-site.invalid', { readMedia: async (url) => { assert.equal(url, 'https://fixture-site.invalid/custom-assets/banner?variant=2'); return { b64: Buffer.from(imageBytes).toString('base64'), type: 'image/png' }; } });
  assert(specialExport.mediaRows.some((f: any) => f.path.startsWith('inline-media/'))); assert(specialExport.mediaAudit.verified);
  pass('Inline bot data images and local template URLs outside the public manifest also have captured bytes');
  const specialTarget = new FakeDB('https://special-target.invalid');
  await restoreBackup(parseBackupSql(specialExport.sql), progress, { client: specialTarget as any, onlyTables: ['system_settings'] });
  assert(specialTarget.tables.get('system_settings')!.find((r) => r.key === 'chat_bot_avatar')!.value.startsWith('data:image/'));
  assert(specialTarget.tables.get('system_settings')!.find((r) => r.key === 'template_background_image')!.value.startsWith('https://special-target.invalid/'));
  pass('Inline and custom local template image references survive actual restore');
  const failRows = new FakeDB('https://row-failure.invalid'); failRows.failWrite = 'board_members';
  await assert.rejects(restoreBackup(inserts, progress, { client: failRows as any, onlyTables: ['board_members'] }), /not transactional/); pass('Failed table inserts return a failed restore, not a successful row count');
} finally { globalThis.fetch = originalFetch; }
// Build-time future table discovery is tested in an isolated mini-project.
const catalogFixture = mkdtempSync(join(tmpdir(), 'backup-catalog-'));
try {
  for (const dir of ['scripts', 'supabase', 'src/lib', 'public']) mkdirSync(join(catalogFixture, dir), { recursive: true });
  writeFileSync(join(catalogFixture, 'scripts/gen-site-source.mjs'), readFileSync('scripts/gen-site-source.mjs'));
  writeFileSync(join(catalogFixture, 'supabase/scheduled-backup.sql'), readFileSync('supabase/scheduled-backup.sql'));
  mkdirSync(join(catalogFixture,'supabase/installers'),{recursive:true});
  writeFileSync(join(catalogFixture,'supabase/installers/future.sql'),'-- synthetic future installer\nselect 42;');
  const schema = 'create table public.future_photos (\n  id uuid primary key,\n  photo text,\n  tags text[],\n  metadata jsonb\n);\n';
  writeFileSync(join(catalogFixture, 'supabase/schema.sql'), schema);
  const generated = spawnSync(process.execPath, [join(catalogFixture, 'scripts/gen-site-source.mjs')], { encoding: 'utf8' });
  assert.equal(generated.status, 0, generated.stderr);
  assert(readFileSync(join(catalogFixture, 'src/lib/backup-catalog.generated.ts'), 'utf8').includes('future_photos'));
  pass('Future canonical tables automatically enter the generated export/import catalog');
  const futureSql=readFileSync(join(catalogFixture,'src/lib/backup-sql-supplements.generated.ts'),'utf8');
  assert(futureSql.includes('supabase/installers/future.sql'));assert(futureSql.includes('select 42;'));
  assert(futureSql.includes('supabase/scheduled-backup.sql'));assert(!futureSql.includes('future_photos'));
  pass('New nested repository SQL automatically enters the protected combined-schema inventory, without duplicating canonical schema');
  const futureCatalog=readFileSync(join(catalogFixture,'src/lib/backup-catalog.generated.ts'),'utf8');assert(futureCatalog.includes('SCHEMA_STRUCTURED_COLUMNS'));assert(futureCatalog.includes('\"tags\": \"text[]\"'));assert(futureCatalog.includes('\"metadata\": \"jsonb\"'));
  pass('Future schema array/JSON columns automatically enter typed backup serialization metadata');
  writeFileSync(join(catalogFixture, 'supabase/schema.sql'), 'create table public.future_child (\n  id uuid primary key,\n  parent_id uuid references public.future_parent(id)\n);\ncreate table public.future_parent (\n  id uuid primary key\n);\n');
  const dependencyBuild = spawnSync(process.execPath, [join(catalogFixture, 'scripts/gen-site-source.mjs')], { encoding: 'utf8' });
  assert.equal(dependencyBuild.status, 0, dependencyBuild.stderr);
  const ordered = readFileSync(join(catalogFixture, 'src/lib/backup-catalog.generated.ts'), 'utf8');
  assert(ordered.indexOf('future_parent') < ordered.indexOf('future_child'));
  pass('Future foreign-key dependencies determine safe parent-before-child import order');
  writeFileSync(join(catalogFixture, 'supabase/schema.sql'), 'create table public.composite (\n  a text,\n  b text,\n  primary key (a,b)\n);\n');
  const failed = spawnSync(process.execPath, [join(catalogFixture, 'scripts/gen-site-source.mjs')], { encoding: 'utf8' });
  assert.notEqual(failed.status, 0); assert.match(failed.stderr, /single-column primary key/);
  pass('Unsupported future schema keys stop the build instead of silently losing tables');
} finally { rmSync(catalogFixture, { recursive: true, force: true }); }
console.log(`\n${passed} backup/media behavioral tests passed (fixtures only; no live site writes).`);
