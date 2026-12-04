// Local, read-only archive inspection. Uploaded SQL/source is NEVER executed.
import {openBackupArchive} from '@/lib/backup-whole-archive';
import {verifyBackupArchive} from '@/lib/backup-archive-security';
import {inspectBackupMedia} from '@/lib/backup-media-audit';
import {PUBLIC_ASSET_FILES} from '@/lib/public-assets.generated';
import {decryptBackupText,isEncryptedBackupText,sha256Hex,type BackupManifest} from '@/lib/backup-utils';
import {buildBackupFileInventory,originalNamesFromInserts} from '@/lib/backup-file-status';
import {attachFileEvidence,describeBackupMedia} from '@/lib/backup-file-evidence';
export async function readBackupFileInventory(file:File,password=''){
 if(!/\.(zip|sql)$/i.test(file.name)||file.size>256*1024*1024)throw Error('Choose a backup ZIP/SQL of at most 256 MiB');
 let paths=[file.name],sql='',manifest:BackupManifest|null=null;
 const extra:{path:string;bytes:Uint8Array}[]=[];
 if(/\.zip$/i.test(file.name)){
  const zip=await openBackupArchive(file,password);const man=zip.file('manifest.json');
  manifest=await verifyBackupArchive(zip,man?JSON.parse(await man.async('string')):undefined);
  paths=Object.values(zip.files).filter(f=>!f.dir).map(f=>f.name);
  const database=zip.file('database.sql')??zip.file(/database\.sql$/i)[0];if(!database)throw Error('Backup has no database.sql');
  sql=await database.async('string');
  for(const entry of Object.values(zip.files).filter(f=>!f.dir&&(f.name.startsWith('site-assets/public/')||f.name.startsWith('media/'))))extra.push({path:entry.name.startsWith('media/')?entry.name.slice(6):'site-public/'+entry.name.slice(19),bytes:await entry.async('uint8array')});
 }else sql=await file.text();
 if(isEncryptedBackupText(sql)){sql=await decryptBackupText(sql,password);if(manifest?.databasePlainSha256&&await sha256Hex(sql)!==manifest.databasePlainSha256)throw Error('Decrypted SQL hash mismatch');}
 const {parseBackupSql}=await import('@/lib/backup');const inserts=parseBackupSql(sql);if(!inserts.length)throw Error('No backup rows found');
 const inspected=await inspectBackupMedia(inserts,PUBLIC_ASSET_FILES);
 const evidence=await describeBackupMedia([...inspected.media,...extra]);
 return attachFileEvidence(buildBackupFileInventory(paths,evidence.map(f=>f.path),originalNamesFromInserts(inserts)),evidence);
}
