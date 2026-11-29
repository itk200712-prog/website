import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { NextRequest } from 'next/server';
import { verifyBackupArchive } from '../src/lib/backup-archive-security';
import { sha256Hex, encryptBackupText, decryptBackupText } from '../src/lib/backup-utils';
import { safeMediaPath } from '../src/lib/backup-media';
import { SITE_SOURCE_FILES } from '../src/lib/site-source.generated';

let passed = 0;
const pass = (name: string) => { passed++; console.log('PASS ' + name); };
const sql = "INSERT INTO public.system_settings(key,value) VALUES ('fixture','test only');";
async function fixture(encrypted = false) {
  const zip = new JSZip();
  zip.file('database.sql', sql);
  const manifest = { formatVersion: 3, encrypted, files: { 'database.sql': { size: new TextEncoder().encode(sql).length, sha256: await sha256Hex(sql) } } };
  zip.file('manifest.json', JSON.stringify(manifest));
  return { zip, manifest };
}
const good = await fixture();
assert(await verifyBackupArchive(good.zip, good.manifest));
pass('Complete manifest-covered ZIP passes byte-size and SHA-256 integrity verification');
for (const mode of ['database', 'missing', 'extra-media', 'extra-source']) {
  const { zip, manifest } = await fixture();
  if (mode === 'database') zip.file('database.sql', 'changed SQL');
  if (mode === 'missing') zip.remove('database.sql');
  if (mode === 'extra-media') zip.file('media/hidden.png', 'not declared');
  if (mode === 'extra-source') zip.file('site-source/hidden.ts', 'not executed');
  await assert.rejects(verifyBackupArchive(zip, manifest), /integrity|missing|Undeclared/);
  pass('Rejects ' + mode + ' tampering before any restore payload is used');
}
for (const input of [null, [], {}, { formatVersion: 999, files: {} }, { formatVersion: 3, files: {} }, { formatVersion: 3, files: { 'database.sql': { size: -1, sha256: 'bad' } } }]) {
  await assert.rejects(verifyBackupArchive(good.zip, input), /manifest|Manifest/);
}
pass('Malformed/null/incomplete/newer manifests fail closed instead of silently downgrading to unverified');
for (const path of ['../outside.sql', '/absolute.sql', 'C:/outside.sql', 'folder\\outside.sql', 'folder/../../outside.sql']) {
  const zip = new JSZip(); zip.file(path, 'unsafe');
  const loaded = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }));
  await assert.rejects(verifyBackupArchive(loaded), /Unsafe/);
}
pass('ZIP traversal, absolute/Windows paths and JSZip-sanitized traversal are rejected using original entry names');
const legacy = new JSZip(); legacy.file('database.sql', sql);
assert.equal(await verifyBackupArchive(legacy), null);
pass('Manifest-free legacy ZIP remains explicitly unverified, not falsely verified');
const giant = structuredClone(good.manifest); giant.files['database.sql'].size = 257 * 1024 * 1024;
await assert.rejects(verifyBackupArchive(good.zip, giant), /safety limits/);
pass('Oversized manifest declarations are rejected before decompression');
const oversizedLegacy = await JSZip.loadAsync(await legacy.generateAsync({ type: 'uint8array' }));
(oversizedLegacy.file('database.sql') as any)._data.uncompressedSize = 257 * 1024 * 1024;
await assert.rejects(verifyBackupArchive(oversizedLegacy), /safety limits/);
pass('Legacy ZIP central-directory expansion sizes are checked before inflation too');

const encrypted = await fixture(true); encrypted.zip.file('media/private.png', 'private fixture');
(encrypted.manifest.files as Record<string, unknown>)['media/private.png'] = { size: 15, sha256: await sha256Hex('private fixture') };
await assert.rejects(verifyBackupArchive(encrypted.zip, encrypted.manifest), /plaintext/);
pass('Encrypted archives containing plaintext uploaded-media copies are rejected');
const envelope = await encryptBackupText(sql, 'synthetic test phrase');
await assert.rejects(decryptBackupText(envelope, 'different test phrase'));
const chars = envelope.split(''); const index = envelope.length - 12; chars[index] = chars[index] === 'A' ? 'B' : 'A';
await assert.rejects(decryptBackupText(chars.join(''), 'synthetic test phrase'));
pass('Wrong encryption phrase and altered ciphertext fail authenticated decryption');
for (const path of ['../x', '/x', 'a/../x', 'a\\x', 'a//x', 'a\u0000x']) assert.equal(safeMediaPath(path), false);
pass('Storage restore paths reject traversal, control characters and ambiguous separators');
assert.equal(new Map(SITE_SOURCE_FILES.map(file => [file.path, file.content])).get('AGENTS.md'), readFileSync('AGENTS.md', 'utf8'));
assert(SITE_SOURCE_FILES.some(file => file.path === 'scripts/test-backup-security.mts'));
assert(!SITE_SOURCE_FILES.some(file => /(^|\/)\.env(?:\.|$)|\.(?:pem|key|p12)$/.test(file.path)));
pass('AGENTS.md and runnable security suite enter the real backup source snapshot; environment/key files do not');

// Bundle SQL as text exactly as Next does. Everything below is a mock: NO live requests.
const require = createRequire(import.meta.url);
const { buildSync } = createRequire(require.resolve('tsx/package.json'))('esbuild');
const dir = mkdtempSync(join(process.cwd(), '.backup-security-'));
const originalFetch = globalThis.fetch;
const keys = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
const previousEnv = keys.map(key => process.env[key]);
const service = ['synthetic', 'service', 'credential'].join('-');
const cron = ['synthetic', 'cron', 'credential'].join('-');
try {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://security-fixture.invalid';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'synthetic-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = service;
  buildSync({ stdin: { contents: "export {GET as source} from './src/app/api/backup/site-source/route';export {GET as schema} from './src/app/api/backup/schema/route';export {GET as coverage} from './src/app/api/backup/coverage-check/route';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', packages: 'external', loader: { '.sql': 'text' }, outfile: join(dir, 'routes.cjs'), logLevel: 'silent' });
  const routes = require(join(dir, 'routes.cjs')) as Record<string, (req: NextRequest) => Promise<Response>>;
  let role = 'member', authValid = true, invalidId = false, networkDown = false, storageDown = false;
  const calls: string[] = [];
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = new URL(String(input)); calls.push(url.pathname);
    assert.equal(url.origin, 'https://security-fixture.invalid', 'Unexpected outbound network');
    if (networkDown) throw new Error('fixture unavailable');
    if (url.pathname === '/auth/v1/user') return authValid ? Response.json({ id: invalidId ? 'invalid-id' : '11111111-1111-4111-8111-111111111111' }) : new Response('', { status: 401 });
    if (url.pathname === '/rest/v1/profiles') return Response.json([{ role }]);
    if (url.pathname === '/rest/v1/backup_secrets') { assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + service); return Response.json([{ value: cron }]); }
    if (url.pathname === '/storage/v1/object/list/site-images') return storageDown ? new Response('', { status: 403 }) : Response.json([]);
    throw new Error('Unexpected fixture endpoint: ' + url.pathname);
  }) as typeof fetch;
  for (const [name, route] of Object.entries(routes)) {
    const request = (headers: Record<string, string> = {}) => new NextRequest('https://app-fixture.invalid/api/backup/' + name, { headers });
    calls.length = 0;
    assert.equal((await route(request())).status, 401); assert.equal(calls.length, 0);
    pass(name + ': anonymous requests denied before any privileged data lookup');
    for (const deniedRole of ['member', 'admin']) {
      role = deniedRole;
      const res = await route(request({ Authorization: 'Bearer synthetic-session' }));
      assert.equal(res.status, 403); assert(res.headers.get('cache-control')?.includes('no-store')); assert(!String(await res.text()).includes(service));
    }
    pass(name + ': member and ordinary-admin tokens cannot read backup source/schema/inventory');
    authValid = false; assert((await route(request({ Authorization: 'Bearer invalid-session' }))).status >= 400); authValid = true;
    invalidId = true; calls.length = 0; assert((await route(request({ Authorization: 'Bearer synthetic-session' }))).status >= 400); assert(!calls.includes('/rest/v1/profiles')); invalidId = false;
    pass(name + ': invalid sessions and malformed user IDs cannot reach privileged profile lookup');
    role = 'superadmin'; const allowed = await route(request({ Authorization: 'Bearer synthetic-session' }));
    assert.equal(allowed.status, 200); assert(allowed.headers.get('cache-control')?.includes('private')); assert.equal(allowed.headers.get('x-content-type-options'), 'nosniff');
    if(name==='schema'){
      const text=await allowed.text();assert(text.startsWith(readFileSync('supabase/schema.sql','utf8')));
      const { BACKUP_SQL_SUPPLEMENTS }=await import('../src/lib/backup-sql-supplements.generated');
      for(const file of BACKUP_SQL_SUPPLEMENTS){assert(text.includes('-- BEGIN BACKUP SQL SOURCE: '+file.path));assert(text.includes(readFileSync(file.path,'utf8')));}
      assert(text.includes('member_registration_email_required_ready'));
      pass('Authorized schema route serves the exact canonical required-email SQL plus every supplemental installer; no client-side SQL execution');
    }
    pass(name + ': verified superadmin succeeds with private/no-store/nosniff response');
    assert.equal((await route(request({ 'x-backup-secret': 'wrong synthetic value' }))).status, 401);
    assert.equal((await route(request({ 'x-backup-secret': cron }))).status, 200);
    pass(name + ': cron access requires the exact server-side secret');
    networkDown = true; assert((await route(request({ 'x-backup-secret': cron }))).status >= 400); assert((await route(request({ Authorization: 'Bearer synthetic-session' }))).status >= 400); networkDown = false;
    pass(name + ': auth/secret network errors fail closed');
  }
  storageDown = true;
  assert.equal((await routes.coverage(new NextRequest('https://app-fixture.invalid/api/backup/coverage', { headers: { Authorization: 'Bearer synthetic-session' } }))).status, 503);
  pass('Storage listing failure reports unavailable, never a misleading verified zero');
} finally {
  globalThis.fetch = originalFetch;
  keys.forEach((key, index) => { if (previousEnv[index] === undefined) delete process.env[key]; else process.env[key] = previousEnv[index]; });
  rmSync(dir, { recursive: true, force: true });
}
// Remediation regressions: test real upgraded libraries, not only mocks.
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const sourceMap = new Map(SITE_SOURCE_FILES.map(file => [file.path, file.content]));
assert.equal(sourceMap.get('package.json'), readFileSync('package.json', 'utf8'));
assert.equal(sourceMap.get('package-lock.json'), readFileSync('package-lock.json', 'utf8'));
assert.equal(lock.packages['node_modules/next'].version, '15.5.29');
assert.equal(lock.packages['node_modules/nodemailer'].version, '10.6.1');
for (const [name, data] of Object.entries(lock.packages) as [string, any][]) {
  if (/(^|\/)node_modules\/postcss$/.test(name)) assert.equal(data.version, '8.5.34', name);
  if (/(^|\/)node_modules\/postcss-selector-parser$/.test(name)) assert(Number(data.version.split('.')[0]) > 6 || (Number(data.version.split('.')[0]) === 6 && Number(data.version.split('.')[1]) >= 1 && Number(data.version.split('.')[2]) >= 5));
}
assert.equal(packageJson.overrides.postcss, '8.5.34');
assert.equal(packageJson.engines.node, '>=20.0.0');
pass('Patched framework/SMTP/PostCSS versions and dependency overrides are locked and included in the actual backup source');
const sheetUrl = 'https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz';
assert.equal(packageJson.dependencies.xlsx, sheetUrl);
assert.equal(lock.packages['node_modules/xlsx'].resolved, sheetUrl);
assert.equal(lock.packages['node_modules/xlsx'].version, '0.20.3');
assert.match(lock.packages['node_modules/xlsx'].integrity, /^sha512-/);
pass('Patched SheetJS comes from the documented official distribution, pinned by lockfile SHA-512 integrity');
const XLSX = await import('xlsx');
assert.equal(XLSX.version, '0.20.3');
const rows = [
  ['Member Number', 'NIC', 'FULL NAME', 'ADDRESS', 'POSTAL ADDRESS', 'GENDER'],
  ['001', '123456789V', 'Maduranga මධුරංග', 'හෙට්ටිපොල', 'Negombo', 'Male'],
  ['33/02', '123456789012', 'සිංහල නම', 'A, B', 'line one\nline two', 'Female'],
];
const book = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Members');
const binary = XLSX.write(book, { type: 'array', bookType: 'xlsx', compression: true });
const recovered = XLSX.read(binary, { type: 'array', raw: true });
assert.deepEqual(XLSX.utils.sheet_to_json(recovered.Sheets.Members, { header: 1, raw: true, defval: '' }), rows);
pass('Real upgraded Excel read/write preserves six columns, Sinhala, leading zero/slash member numbers and both NIC formats');
const mailer = (await import('nodemailer')).default;
for (const [kind, implementation] of [['ESM', mailer], ['CJS', require('nodemailer')]] as const) {
const transport = implementation.createTransport({ streamTransport: true, buffer: true, newline: 'unix', disableFileAccess: true, disableUrlAccess: true });
try {
  const message = await transport.sendMail({ from: { name: 'MPCS සිංහල', address: 'sender@example.invalid' }, to: 'recipient@example.invalid', subject: 'Backup fixture report', text: 'සිංහල backup report test only' });
  const mime = message.message.toString();
  assert.deepEqual(message.envelope.to, ['recipient@example.invalid']);
  assert(mime.includes('Subject: Backup fixture report'));assert(mime.includes('charset=utf-8'));assert(!mime.includes('Bcc:'));
  pass(kind + ': real upgraded Nodemailer compiles a Unicode backup-report message with exactly one recipient (stream only; no real SMTP send)');
  for (const path of ['/must-not-read-fixture', 'https://must-not-fetch.invalid/fixture']) await assert.rejects(transport.sendMail({ from: 'sender@example.invalid', to: 'recipient@example.invalid', text: 'fixture', attachments: [{ filename: 'fixture.txt', path }] }), /access rejected/i);
  pass(kind + ': upgraded Nodemailer honors disabled attachment file/URL access without importing external file contents');
} finally { transport.close(); }
}
const required = await fixture();
for (const name of ['schema.sql', 'Members-Register.xlsx', 'site-source/AGENTS.md']) {
  required.zip.file(name, 'required fixture bytes');
  (required.manifest.files as Record<string, unknown>)[name] = { size: 22, sha256: await sha256Hex('required fixture bytes') };
}
assert(await verifyBackupArchive(required.zip, required.manifest));
for (const name of ['schema.sql', 'Members-Register.xlsx', 'site-source/AGENTS.md']) assert.equal(await required.zip.file(name)!.async('string'), 'required fixture bytes');
pass('Required schema/register/source files remain present and unchanged after verification; security checks do not delete them');
console.log(`\n${passed} backup security tests passed (isolated ZIP/crypto and mocked route tests; NOT a production penetration test).`);
