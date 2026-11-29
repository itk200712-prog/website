import {readFileSync} from 'node:fs';
import {buildProfessionalMail, gazetteMailContent, mailAppearanceForRoute, MAIL_ART_CID} from '../src/lib/mail-template';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { createRequire } from 'node:module';
// Nodemailer 10 has separate ESM/CJS exports: mock BOTH so neither can open a socket.
const cjsMailer = createRequire(import.meta.url)('nodemailer') as typeof nodemailer;
const originalCjsTransport = cjsMailer.createTransport;
function setTransport(transport: typeof nodemailer.createTransport) {
  nodemailer.createTransport = transport; cjsMailer.createTransport = transport;
}

// Isolated service mocks only: no live database writes, external HTTP calls or real mail.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://smtp-test.invalid';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon';
const { sendViaSmtp, sendMail, cleanupRetiredMailSettings } = await import('../src/lib/mail-server');
const { MAIL_SLOTS, smtpConfigurationIssue } = await import('../src/lib/mail-config');
const { routeEmailsServer } = await import('../src/lib/mail-routes-server');
const { formatFileSize, sendBackupReport } = await import('../src/lib/backup-report');
const { NextRequest } = await import('next/server');
const { GET, POST } = await import('../src/app/api/mail/settings/route');
const { enqueueBackupReport, flushBackupReportQueue, BACKUP_MAIL_PREFIX } = await import('../src/lib/backup-mail-queue');
const { POST: scheduledPost } = await import('../src/app/api/scheduled-backup/route');
const { POST: sendPost } = await import('../src/app/api/mail/send/route');
const {flushGazetteAccessMail}=await import('../src/lib/gazette-access-mail');
let gazetteJobs: any[]=[];const gazetteAcks: any[]=[];
const originalFetch = globalThis.fetch;
const originalTransport = nodemailer.createTransport;
const db = new Map<string, string>([
  ['silentforms_access_key', 'retired-placeholder'], ['silentforms_recipient:old@example.com', 'retired-placeholder'],
  ['mail_provider', 'retired-provider'], ['backup_cron_secret', 'keep-cron'], ['gemini_api_key', 'keep-ai'],
]);
const smtpTo: string[] = [];
type CapturedMail={to:string;from:string;cc?:string;bcc?:string;subject:string;text:string;html:string;attachments:{content:Buffer;cid:string;contentDisposition:string;filename:string}[];disableFileAccess:boolean;disableUrlAccess:boolean};
const mailPayloads: CapturedMail[] = [];
const settings = new Map<string, string>();
const historyPatches: Record<string, unknown>[] = [];
const smtpErrors = new Set<string>();
const writes: Record<string, string>[][] = [];
let role = 'admin', closed = 0, calls = 0, maxConcurrent = 0, concurrent = 0;
let dbError = false, cleanupError = false;
let passed = 0;
const recipients = Array.from({ length: 7 }, (_, i) => `recipient${i + 1}@example.com`);
const pass = (name: string) => { passed++; console.log(`PASS ${name}`); };
const config = { host: 'smtp.gmail.com', port: 465, secure: true, user: 'sender@example.com', pass: 'dummy-password', fromName: 'MPCS', fromEmail: 'sender@example.com' };
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
function request(body?: unknown, authorized = true) {
  return new NextRequest('https://smtp-test.invalid/api/mail/settings', {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(authorized ? { Authorization: 'Bearer test-session' } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
try {
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const u = new URL(String(url));
    assert.equal(u.hostname, 'smtp-test.invalid', 'No secondary/external HTTP mail service is permitted');
    if(u.pathname==='/rest/v1/rpc/claim_gazette_access_mail'){const jobs=gazetteJobs;gazetteJobs=[];return response(jobs);}
    if(u.pathname==='/rest/v1/gazette_access_mail')return new Response(null,{status:204});
    if(u.pathname==='/rest/v1/rpc/finish_gazette_access_mail'){gazetteAcks.push(JSON.parse(String(init?.body)));return response(true);}
    if (u.pathname === '/auth/v1/user') return response({ id: '12345678-1234-1234-1234-123456789abc' });
    if (u.pathname === '/rest/v1/profiles') return response([{ role }]);
    if (u.pathname === '/rest/v1/backup_history') {
      if (init?.method === 'PATCH') historyPatches.push(JSON.parse(String(init.body)));
      return response([]);
    }
    if (u.pathname === '/rest/v1/system_settings') {
      const filter = u.searchParams.get('key') ?? '';
      if (init?.method === 'POST') {
        const payload = JSON.parse(String(init.body));
        for (const row of Array.isArray(payload) ? payload : [payload]) settings.set(row.key, row.value);
        return new Response(null, { status: 204 });
      }
      if (init?.method === 'PATCH') { settings.set(filter.slice(3), JSON.parse(String(init.body)).value); return new Response(null, { status: 204 }); }
      return response(Array.from(settings, ([key, value]) => ({ key, value })).filter(row => filter.startsWith('eq.') ? row.key === filter.slice(3) : filter.slice(4, -1).split(',').includes(row.key)));
    }
    assert.equal(u.pathname, '/rest/v1/backup_secrets');
    if (init?.method === 'DELETE') {
      if (u.searchParams.has('or')) {
        assert.equal(u.searchParams.get('or'), '(key.like.silentforms*,key.eq.mail_provider)');
        if (cleanupError) return response({ message: 'cleanup unavailable' }, 503);
        for (const key of db.keys()) if (key.startsWith('silentforms') || key === 'mail_provider') db.delete(key);
      } else { db.delete((u.searchParams.get('key') ?? '').slice(3)); }
      return new Response(null, { status: 204 });
    }
    if (init?.method === 'POST') {
      if (dbError) return response({ message: 'Mock schema write error', code: '42703' }, 400);
      const parsed = JSON.parse(String(init.body));
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      writes.push(rows);
      for (const row of rows) {
        assert.deepEqual(Object.keys(row).sort(), ['key', 'value']);
        const ignoreDuplicate = String((init.headers as Record<string, string>)?.Prefer).includes('ignore-duplicates');
        if (!ignoreDuplicate || !db.has(row.key)) db.set(row.key, row.value);
      }
      return new Response(null, { status: 204 });
    }
    if (init?.method === 'PATCH') {
      const key = (u.searchParams.get('key') ?? '').slice(3);
      const prefix = u.searchParams.get('value');
      if (!db.has(key) || (prefix && !db.get(key)!.startsWith(prefix.slice(5, -1)))) return response([]);
      db.set(key, JSON.parse(String(init.body)).value);
      return String((init.headers as Record<string, string>)?.Prefer).includes('representation') ? response([{ key, value: db.get(key) }]) : new Response(null, { status: 204 });
    }
    const filter = u.searchParams.get('key') ?? '';
    return response(Array.from(db, ([key, value]) => ({ key, value })).filter(row => filter.startsWith('like.') ? row.key.startsWith(filter.slice(5, -1)) : filter.startsWith('eq.') ? row.key === filter.slice(3) : filter.slice(4, -1).split(',').includes(row.key)));
  }) as typeof fetch;
  const installTransport = () => {
    setTransport(((options: Record<string, unknown>) => {
      assert.equal(options.requireTLS, !options.secure);
      return { close: () => { closed++; }, sendMail: async (payload: CapturedMail) => {
        assert(payload.html.includes('cid:'+MAIL_ART_CID));assert(payload.html.includes('<table role="presentation"'));
        assert.equal(payload.attachments.length,1);assert(Buffer.isBuffer(payload.attachments[0].content));
        assert.equal(payload.attachments[0].content.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
        assert.equal(payload.attachments[0].cid,MAIL_ART_CID);assert.equal(payload.attachments[0].contentDisposition,'inline');
        assert(payload.text);assert(payload.disableFileAccess);assert(payload.disableUrlAccess);assert(!/<img[^>]+src="https?:/i.test(payload.html));
        const { to } = payload; mailPayloads.push(payload);
        calls++; concurrent++; maxConcurrent = Math.max(maxConcurrent, concurrent);
        await Promise.resolve();
        concurrent--; smtpTo.push(to);
        if (smtpErrors.has(to)) throw new Error('SMTP authentication / recipient failure');
        return { accepted: [to] };
      } };
    }) as typeof originalTransport);
  };
  installTransport();

  assert.equal((await GET(request(undefined, false))).status, 403);
  assert.equal((await POST(request({ host: 'smtp.gmail.com' }, false))).status, 403);
  assert.equal(writes.length, 0);
  role = 'member'; assert.equal((await GET(request())).status, 403);
  assert.equal((await POST(request({ host: 'smtp.gmail.com' }))).status, 403);
  role = 'admin'; pass('Unauthenticated and non-admin settings access denied');

  const missing = await sendMail({ to: recipients, subject: 'Test', text: 'Test' });
  assert.equal(missing.ok, 0); assert.equal(missing.failed.length, 7);
  assert.equal(missing.method, 'none'); assert.equal(calls, 0);
  pass('No SMTP configuration → explicit failure for every recipient, no fallback');

  for (const payload of [{ provider: 'smtp' }, { recipientEmail: recipients[0], recipientAccessKey: 'obsolete' }, { accessKey: 'obsolete' }, {}, null, []]) {
    assert.equal((await POST(request(payload))).status, 400);
  }
  assert.equal(writes.length, 0); pass('Retired provider/key payloads and empty settings rejected');

  for (const payload of [{ port: 0 }, { port: 65536 }, { port: 1.5 }, { host: 'https://smtp.gmail.com' }, { fromEmail: 'invalid' }, { pass: {} }, { secure: 'yes' }]) {
    assert.equal((await POST(request(payload))).status, 400);
  }
  pass('Invalid SMTP fields rejected before DB writes');

  const saved = await POST(request({ ...config, pass: 'abcd efgh ijkl mnop' }));
  assert.equal(saved.status, 200); const savedBody = await saved.json();
  assert.equal(savedBody.provider, 'smtp'); assert.equal(savedBody.configured, true);
  assert.equal(db.get('smtp_pass'), 'abcdefghijklmnop'); assert.equal(db.get('smtp_secure'), 'true');
  assert.ok(!db.has('mail_provider')); assert.ok(!db.has('silentforms_access_key')); assert.ok(!db.has('silentforms_recipient:old@example.com'));
  assert.equal(db.get('backup_cron_secret'), 'keep-cron'); assert.equal(db.get('gemini_api_key'), 'keep-ai');
  pass('SMTP save uses key/value schema, normalizes Gmail App Password and removes only retired mail secrets');

  assert.equal((await POST(request({ pass: '', fromName: 'New name' }))).status, 200);
  assert.equal(db.get('smtp_pass'), 'abcdefghijklmnop');
  assert.equal((await POST(request({ host: 'smtp.gmail.com', pass: '    ' }))).status, 200);
  assert.equal(db.get('smtp_pass'), 'abcdefghijklmnop');
  pass('Blank or all-space Gmail password preserves the saved password');

  const state = await GET(request()); assert.equal(state.status, 200);
  const stateText = await state.text();
  assert.ok(!stateText.includes('abcdefghijklmnop')); assert.ok(!stateText.includes('keep-cron'));
  assert.equal(JSON.parse(stateText).hasPassword, true);
  assert.deepEqual(Object.keys(JSON.parse(stateText)).sort(), ['configured','configurationIssue','fromEmail','fromName','hasPassword','host','ok','port','provider','user'].sort());
  pass('Settings GET returns SMTP metadata only, never password or retired provider state');

  smtpTo.length = 0;
  const all = await sendMail({ to: [...recipients, ' RECIPIENT1@EXAMPLE.COM ', 'invalid'], subject: 'Test', text: 'Test' });
  assert.equal(all.ok, 7); assert.equal(all.failed.length, 0); assert.equal(all.method, 'smtp');
  assert.equal(all.results.length, 7); assert.equal(smtpTo.length, 7); assert.ok(maxConcurrent <= 3);
  assert.equal(closed, calls); pass('Seven recipients use one SMTP sender, normalize/dedupe, bound connections and close transports');

  smtpErrors.add(recipients[1]); smtpTo.length = 0;
  const partial = await sendMail({ to: recipients, subject: 'Test', text: 'Test' });
  assert.equal(partial.ok, 6); assert.equal(partial.failed.length, 1); assert.equal(partial.failed[0].to, recipients[1]);
  assert.equal(smtpTo.length, 7); assert.equal(closed, calls);
  pass('One rejected recipient does not drop others or trigger alternate-provider calls');

  const testFailed = await POST(request({ testTo: recipients[1] }));
  assert.equal(testFailed.status, 502); const failedBody = await testFailed.json(); assert.equal(failedBody.method, 'smtp');
  assert.match(failedBody.failed[0].error, /SMTP authentication/);
  smtpErrors.clear(); pass('SMTP Test returns actual failure, never false fallback success');

  const testSuccess = await POST(request({ testTo: recipients[0] }));
  assert.equal(testSuccess.status, 200); assert.equal((await testSuccess.json()).delivery, 'unconfirmed');
  assert.equal((await POST(request({ testTo: 'invalid' }))).status, 400);
  pass('SMTP Test validates recipient and never claims confirmed inbox delivery');

  assert.equal(MAIL_SLOTS, 10);
  for (const route of ['inquiry', 'backup']) for (let i = 0; i < MAIL_SLOTS; i++) settings.set(`mail_route_${route}_${i + 1}`, recipients[i] ?? '');
  assert.deepEqual(await routeEmailsServer('backup'), recipients);
  assert.deepEqual(await routeEmailsServer('inquiry'), recipients);
  pass('Shared ten-slot resolver includes recipient 7 for public routes and scheduled backup reports');
  smtpTo.length = 0; mailPayloads.length = 0;
  const publicSeven = await sendPost(request({ route: 'inquiry', to: ['attacker@example.com'], subject: 'Public inquiry', text: 'Test' }, false));
  assert.equal(publicSeven.status, 200); assert.equal((await publicSeven.json()).sent, 7);
  assert.deepEqual([...smtpTo].sort(), [...recipients].sort());
  assert.equal(mailPayloads.length, 7);
  for (const payload of mailPayloads) { assert.equal(typeof payload.to, 'string'); assert.ok(!payload.to.includes(',')); assert.equal(payload.cc, undefined); assert.equal(payload.bcc, undefined); assert.ok(payload.from.includes('sender@example.com')); }
  pass('Public form sends seven private, separate messages from saved routes; ignores injected recipient');

  const sendResult = await sendPost(request({ to: recipients, subject: 'Test', text: 'Test' }));
  assert.equal(sendResult.status, 200); assert.equal((await sendResult.json()).sent, 7);
  assert.equal((await sendPost(request({ to: recipients, subject: 'Test', text: 'Test' }, false))).status, 401);
  pass('Authenticated send endpoint handles seven recipients; anonymous arbitrary relay denied');

  assert.equal((await POST(request({ port: 587 }))).status, 200); assert.equal(db.get('smtp_secure'), 'false');
  assert.equal((await sendMail({ to: recipients[0], subject: 'Test', text: 'Test' })).ok, 1);
  pass('Port 587 config uses required STARTTLS');

  const validUser = db.get('smtp_user')!;
  const validHost = db.get('smtp_host')!;
  const callsBeforeMismatch = calls;
  db.set('smtp_user', 'itk200712@mail.com');
  const mismatchGet = await GET(request());
  assert.match((await mismatchGet.json()).configurationIssue, /provider mismatch/);
  const mismatchTest = await POST(request({ testTo: recipients[0] }));
  assert.equal(mismatchTest.status, 502);
  assert.match((await mismatchTest.json()).failed[0].error, /@mail.com/);
  assert.equal(calls, callsBeforeMismatch);
  db.set('smtp_user', validUser);
  const mismatchSave = await POST(request({ user: 'itk200712@mail.com', host: 'smtp.gmail.com', pass: 'new-password' }));
  assert.equal(mismatchSave.status, 400); assert.equal(db.get('smtp_user'), validUser);
  pass('Existing and newly submitted mail.com/Gmail mismatches are caught before network authentication');
  assert.equal(smtpConfigurationIssue({ host: 'smtp.gmail.com', user: 'person@workspace-company.example' }), null);
  assert.equal(smtpConfigurationIssue({ host: 'smtp.mail.com', user: 'person@mail.com' }), null);
  assert.match(smtpConfigurationIssue({ host: 'smtp.mail.com', user: 'person@gmail.com' }) ?? '', /mismatch/);
  pass('Valid Mail.com and custom Workspace configurations allowed; reverse Gmail mismatch blocked');

  const changedWithoutPass = await POST(request({ host: 'smtp.mail.com', user: 'person@mail.com' }));
  assert.equal(changedWithoutPass.status, 400); assert.equal(db.get('smtp_host'), validHost);
  assert.equal(db.get('smtp_user'), validUser);
  pass('Sender/host changes cannot silently reuse another account password');

  setTransport((() => ({ close() {}, sendMail: async () => { throw Object.assign(new Error('Invalid login: 535-5.7.8 BadCredentials'), { code: 'EAUTH', responseCode: 535 }); } })) as typeof originalTransport);
  const auth535 = await POST(request({ testTo: recipients[0] }));
  assert.equal(auth535.status, 502);
  const auth535Error = (await auth535.json()).failed[0].error;
  assert.match(auth535Error, /535/); assert.match(auth535Error, /App Password/); assert.match(auth535Error, /2-Step/);
  assert.ok(!auth535Error.includes(db.get('smtp_pass')!));
  installTransport();
  pass('Realistic Gmail 535/EAUTH error gives actionable credential steps, not a false fix or secret leak');

  dbError = true;
  const writeFailure = await POST(request({ fromName: 'Will fail' }));
  assert.equal(writeFailure.status, 500); assert.match((await writeFailure.json()).reason, /Mock schema write error/);
  dbError = false; pass('Real database save failure reason is surfaced');

  cleanupError = true;
  const cleanupWarning = await POST(request({ fromName: 'Saved despite cleanup warning' }));
  assert.equal(cleanupWarning.status, 200); assert.ok((await cleanupWarning.json()).warning);
  assert.equal(await cleanupRetiredMailSettings(), false);
  cleanupError = false; pass('Cleanup failure warns without losing successful SMTP save');

  setTransport((() => ({ close() {}, sendMail: async () => ({ accepted: [] }) })) as typeof originalTransport);
  assert.equal((await sendViaSmtp(config, recipients[0], 'Test', 'Test')).ok, false);
  pass('Empty SMTP accepted list is a failure');
  setTransport((() => ({ close() {}, sendMail: async () => { throw new Error(`Auth failed ${config.pass}`); } })) as typeof originalTransport);
  const redacted = await sendViaSmtp(config, recipients[0], 'Test', 'Test'); assert.equal(redacted.ok, false);
  assert.ok(!redacted.error?.includes(config.pass)); pass('SMTP errors redact credentials');
  installTransport();

  assert.equal(formatFileSize(36_700_000), '36.7 MB (36,700,000 bytes)');
  let reportText = '';
  const reports = await sendBackupReport({ status: 'success', fileName: 'actual.zip', fileSize: 36_700_000, durationMs: 1000 }, recipients,
    async (to, subject, text) => { reportText = text; return (await sendMail({ to, subject, text })).ok; });
  assert.equal(reports, 7); assert.match(reportText, /36\.7 MB \(36,700,000 bytes\)/);
  pass('Backup reports use SMTP for all recipients and preserve actual compressed ZIP size');
  const report = { status: 'success' as const, source: 'auto' as const, fileName: 'hourly-success.zip', fileSize: 36_700_000, durationMs: 1234, destinations: ['Supabase'] };
  settings.set('mail_route_backup_1', recipients[0]);
  for (let i = 2; i <= MAIL_SLOTS; i++) settings.set(`mail_route_backup_${i}`, '');
  smtpTo.length = 0; mailPayloads.length = 0;
  const queued = await enqueueBackupReport(report, await routeEmailsServer('backup'), 'Backup successful');
  assert.ok(db.has(queued)); assert.ok(queued.startsWith(BACKUP_MAIL_PREFIX)); assert.equal(smtpTo.length, 0);
  const immediate = await flushBackupReportQueue({ key: queued });
  assert.equal(immediate.pending, false); assert.equal(immediate.sent, 1);
  assert.deepEqual(smtpTo, [recipients[0]]);
  assert.ok(historyPatches.some(p => String(p.detail).includes('SMTP accepted')));
  const messageId = (mailPayloads[0] as { messageId?: string }).messageId;
  assert.match(messageId ?? '', /^<mpcs-/);
  pass('Successful ZIP completion queues privately and sends immediate report to ONLY the configured backup inbox');

  await enqueueBackupReport(report, recipients, 'Duplicate enqueue must not change the delivered run');
  await flushBackupReportQueue({ key: queued });
  assert.equal(smtpTo.length, 1);
  pass('Same successful run is not emailed again after acknowledgement/re-enqueue');

  const retryReport = { ...report, fileName: 'transient-retry.zip' };
  smtpErrors.add(recipients[0]); mailPayloads.length = 0;
  const retryKey = await enqueueBackupReport(retryReport, recipients.slice(0, 2), 'Backup successful despite SMTP failure');
  smtpTo.length = 0;
  const firstTry = await flushBackupReportQueue({ key: retryKey });
  assert.equal(firstTry.pending, true); assert.equal(firstTry.sent, 1);
  assert.match(JSON.parse(db.get(retryKey)!).lastError, /SMTP authentication/);
  const firstMessageId = (mailPayloads.find(p => p.to === recipients[0]) as { messageId?: string }).messageId;
  smtpErrors.clear(); smtpTo.length = 0; mailPayloads.length = 0;
  const secondTry = await flushBackupReportQueue({ key: retryKey });
  assert.equal(secondTry.pending, false); assert.equal(secondTry.sent, 2);
  assert.deepEqual(smtpTo, [recipients[0]]);
  pass('Durable retry survives SMTP failure and retries ONLY the still-unaccepted recipient');
  assert.equal((mailPayloads[0] as { messageId?: string }).messageId, firstMessageId);
  pass('Report retries retain a stable per-recipient Message-ID');

  const simultaneousKey = await enqueueBackupReport({ ...report, fileName: 'overlap.zip' }, [recipients[0]], 'Backup done');
  smtpTo.length = 0;
  await Promise.all([flushBackupReportQueue({ key: simultaneousKey }), flushBackupReportQueue({ key: simultaneousKey })]);
  assert.equal(smtpTo.length, 1);
  pass('Atomic queue lease prevents overlapping cron workers sending the same acknowledged report');

  settings.set('mail_route_backup_1', ''); settings.set('contact_email_1', 'unrelated-contact@example.com');
  assert.deepEqual(await routeEmailsServer('backup'), []);
  const noRecipientKey = await enqueueBackupReport({ ...report, fileName: 'waiting-for-recipient.zip' }, [], 'Backup done');
  smtpTo.length = 0;
  const waiting = await flushBackupReportQueue({ key: noRecipientKey });
  assert.equal(waiting.pending, true); assert.match(waiting.error, /Auto Backup Reports/); assert.equal(smtpTo.length, 0);
  settings.set('mail_route_backup_1', recipients[0]);
  assert.equal((await flushBackupReportQueue({ key: noRecipientKey })).pending, false);
  assert.deepEqual(smtpTo, [recipients[0]]);
  pass('Missing backup recipient remains pending, never falls back to Contact; saving recipient allows retry');

  const skippedKey = await enqueueBackupReport({ ...report, fileName: 'retry-on-skipped-slot.zip' }, [recipients[0]], 'Backup done');
  settings.set('backup_schedule_enabled', '0');
  settings.set('backup_schedule_running_at', '0');
  smtpTo.length = 0;
  const deniedTick = await scheduledPost(new NextRequest('https://smtp-test.invalid/api/scheduled-backup', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-backup-secret': 'wrong-secret' }, body: '{}',
  }));
  assert.equal(deniedTick.status, 401); assert.equal(smtpTo.length, 0); assert.equal(JSON.parse(db.get(skippedKey)!).sentAt, '');
  pass('Unauthenticated cron request cannot drain or expose private report queue');
  const skippedTick = await scheduledPost(new NextRequest('https://smtp-test.invalid/api/scheduled-backup', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-backup-secret': 'keep-cron' }, body: '{}',
  }));
  assert.equal(skippedTick.status, 200); assert.equal((await skippedTick.json()).skipped, true);
  assert.deepEqual(smtpTo, [recipients[0]]); assert.ok(JSON.parse(db.get(skippedKey)!).sentAt);
  assert.equal(settings.get('backup_schedule_running_at'), '0');
  pass('Actual authenticated cron handler retries pending email even on skipped/disabled backup slots and clears run lock');

  const expiredKey = await enqueueBackupReport({ ...report, fileName: 'recover-after-interruption.zip' }, [recipients[0]], 'Backup done');
  const expired = JSON.parse(db.get(expiredKey)!); expired.lease = Date.now() - 1; db.set(expiredKey, JSON.stringify(expired));
  smtpTo.length = 0;
  assert.equal((await flushBackupReportQueue({ key: expiredKey })).pending, false); assert.equal(smtpTo.length, 1);
  pass('Expired worker lease recovers after interruption without rebuilding the ZIP');

  // All routes use the same safe HTML renderer, with the original text intact.
  const dangerous='<script>alert("fixture")</script> & <img src=x onerror=alert(1)>';
  const presentation=buildProfessionalMail('Test <subject>',dangerous+'\n\nhttps://example.invalid/path?q="x"');
  assert(presentation.html.includes('&lt;script&gt;'));assert(!presentation.html.includes('<script>'));assert(!presentation.html.includes('<img src=x'));assert(presentation.html.includes('Test &lt;subject&gt;'));
  assert(!presentation.html.includes('href="javascript:'));assert(!presentation.html.includes('onerror=alert(1)>'));
  pass('Shared professional HTML escapes subjects/body/URL attributes and never loads remote tracking images');
  for(const audience of ['user','admin'] as const)for(const event of ['approved','requested'] as const){
    const content=gazetteMailContent({id:'fixture-reference:'+event,email:'member@example.com',audience,event});
    assert(content.text.includes('Reference: fixture-reference'));assert(content.text.includes('/gazettes'));
    if(event==='approved'){assert(!content.subject.includes('access approved'));assert(!content.subject.includes('ප්‍රවේශය අනුමතයි'));assert(!content.text.includes('ප්‍රවේශය අනුමත කර ඇත'));assert(!content.text.includes('has been approved'));assert(content.text.includes('revocation'));assert.equal(content.appearance,'gazette-approved');}
    else {assert(content.text.includes('60'));assert(content.text.includes('not an access credential'));}
    assert.equal(content.text.includes('Requester notification email'),audience==='admin');
  }
  pass('Gazette approval removes both unwanted sentences but keeps reference/link/revocation and admin-only requester details; requested mail keeps its wait/security warning');
  const approvedContent=gazetteMailContent({id:'fixture-reference:approved:user',email:'member@example.com',audience:'user',event:'approved'});
  const approvedDesign=buildProfessionalMail(approvedContent.subject,approvedContent.text,approvedContent.appearance);
  const approvedBytes=readFileSync('public/images/'+approvedDesign.artwork);
  const stream=originalTransport({streamTransport:true,buffer:true,newline:'unix'});
  const compiled=await stream.sendMail({from:'sender@example.com',to:'member@example.com',subject:approvedContent.subject,text:approvedContent.text,html:approvedDesign.html,attachments:[{filename:approvedDesign.artwork,content:approvedBytes,cid:MAIL_ART_CID,contentDisposition:'inline'}],disableFileAccess:true,disableUrlAccess:true});
  const mime=compiled.message.toString();assert(mime.includes('multipart/related'));assert(mime.includes('text/plain'));assert(mime.includes('text/html'));assert(mime.includes('Content-ID: <'+MAIL_ART_CID+'>'));assert(mime.includes('Content-Disposition: inline'));
  pass('Real Nodemailer compiles multipart plain-text + HTML with embedded approval PNG/CID without SMTP or remote images');
  for(const art of ['mail-approved.png','mail-notification.png']){const bytes=readFileSync('public/images/'+art);assert(bytes.length<180000);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');}
  const configSource=readFileSync('next.config.ts','utf8');assert(configSource.includes('outputFileTracingIncludes'));assert(configSource.includes("'/api/**'"));
  pass('Both optimized email images are genuine PNGs under 180KB and explicitly traced into serverless API deployments');
  smtpErrors.clear();installTransport();
  for(const [key,value]of Object.entries({smtp_host:config.host,smtp_port:'465',smtp_secure:'true',smtp_user:config.user,smtp_pass:'fixture-password',smtp_from_name:'MPCS',smtp_from_email:config.fromEmail}))db.set(key,value);
  const mailStart=mailPayloads.length;
  gazetteJobs=['approved','requested'].flatMap(event=>['user','admin'].map(audience=>({id:'fixture-reference:'+event+':'+audience,user_id:'11111111-1111-4111-8111-111111111111',email:'member@example.com',event,audience,lease_id:'fixture-lease',recipients:[audience==='admin'?'admin@example.com':'member@example.com'],accepted:[]})));
  const flushed=await flushGazetteAccessMail();assert.equal(flushed.sent,4);assert.equal(flushed.pending,0);assert.equal(gazetteAcks.length,4);assert(gazetteAcks.every(a=>a.p_sent===true));
  const delivered=mailPayloads.slice(mailStart);assert.equal(delivered.length,4);assert.equal(delivered.filter(m=>m.attachments[0].filename==='mail-approved.png').length,2);assert(delivered.every(m=>!m.cc&&!m.bcc));
  pass('Actual Gazette outbox sends four branded image emails for user/admin request/approval, preserving per-recipient privacy and durable acknowledgements');
  pass('All tested site/admin/test/backup SMTP sends retain original plain text while carrying shared HTML and embedded artwork');

  // Exercise every real form route through its HTTP handler + SMTP sender.
  const NativeDate=Date;
  try {
    globalThis.Date=class extends NativeDate{constructor(value?:any){super(value??'2026-10-19T04:30:00Z');}static now(){return NativeDate.parse('2026-10-19T04:30:00Z');}} as DateConstructor;
    const cases=[
      {route:'membership',subject:'New MPCS Membership Application',label:'MEMBERSHIP APPLICATION'},
      {route:'livechat',subject:'Live Chat contact request — fixture',label:'LIVE CHAT & CALLBACK'},
      {route:'message',subject:'MPCS website message — fixture',label:'WEBSITE MESSAGE'},
      {route:'inquiry',subject:'Contact inquiry — fixture',label:'CONTACT INQUIRY'},
      {route:'business',subject:'Bank inquiry — fixture',label:'BUSINESS INQUIRY'},
      {route:'business',subject:'Consumer Section inquiry — fixture',label:'BUSINESS INQUIRY'},
      {route:'business',subject:'Other business division — fixture',label:'BUSINESS INQUIRY'},
      {route:'backup',subject:'Backup report — fixture',label:'BACKUP REPORT'},
    ];
    for(const item of cases){
      const to=item.route+'@example.com';for(let i=1;i<=MAIL_SLOTS;i++)settings.set(`mail_route_${item.route}_${i}`,i===1?to:'');
      const before=mailPayloads.length;const text='Synthetic '+item.subject+'\nOriginal form/report fields remain unchanged.';
      const result=await sendPost(request({...item,to:item.route==='backup'?[to]:['injected@example.com'],text,appearance:'gazette-approved',html:'<script>untrusted</script>'},item.route==='backup'));
      assert.equal(result.status,200,item.subject);assert.equal((await result.json()).sent,1,item.subject);
      const sent=mailPayloads.slice(before);assert.equal(sent.length,1);assert.equal(sent[0].to,to);assert.equal(sent[0].text,text);assert.equal(sent[0].subject,item.subject);
      assert(sent[0].html.includes(item.label),item.subject);assert.equal(sent[0].attachments[0].filename,'mail-notification.png');assert(!sent[0].html.includes('<script>'));assert(!sent[0].html.includes('green check-mark'));
      pass(item.subject+' sends original content with route-specific branded heading, embedded PNG and plain-text alternative');
    }
  } finally {globalThis.Date=NativeDate;}
  // Scheduled success/failure reports also use the backup design, not just the
  // manual/test-report HTTP route. Neither design implies a successful backup.
  for(const status of ['success','failed'] as const){
    const before=mailPayloads.length;
    const key=await enqueueBackupReport({...report,status,fileName:'image-coverage-'+status+'.zip'},['backup@example.com'],'Fixture report');
    const result=await flushBackupReportQueue({key});assert.equal(result.pending,false);
    const sent=mailPayloads.slice(before);assert.equal(sent.length,1);assert(sent[0].html.includes('BACKUP REPORT'));assert(sent[0].text.includes('image-coverage-'+status+'.zip'));assert.equal(sent[0].attachments[0].filename,'mail-notification.png');
  }
  pass('Scheduled successful AND failed backup reports include inline artwork without overwriting actual status or report details');
  assert.equal(mailAppearanceForRoute('unrecognized'),'notification');assert.equal(mailAppearanceForRoute('gazette'),'gazette-requested');
  const arbitrary=buildProfessionalMail('Ad-hoc admin mail','Synthetic message',mailAppearanceForRoute('unrecognized'));
  assert(arbitrary.html.includes('cid:'+MAIL_ART_CID));assert(arbitrary.html.includes('WEBSITE NOTIFICATION'));
  assert(readFileSync('src/lib/backup-report.ts','utf8').includes('route: "backup"'));
  assert(readFileSync('src/app/admin/backup/page.tsx','utf8').includes('route: "backup"'));
  pass('Unknown/admin mail still has an image; both browser and admin backup-report entry points explicitly select the backup design');

  console.log(`\nRESULT: ${passed} behavioral tests passed`);
} finally { globalThis.fetch = originalFetch; nodemailer.createTransport = originalTransport; cjsMailer.createTransport = originalCjsTransport; }
