import { GAZETTE_MAX_BYTES,validGazettePath,validPdfHeader } from '@/lib/gazettes';
import { storageMediaRef } from '@/lib/backup-media';
import type { CapturedMedia } from '@/lib/backup-media-audit';
/** A URL alone, an unrelated PDF, or the wrong storage_path must never pass a Gazette snapshot. */
export function validateGazetteSnapshot(rows: Record<string,unknown>[], media: CapturedMedia[]): void {
  const files=new Map(media.map(f=>[f.path,f]));
  for(const row of rows){
    const id=String(row.id??''),path=row.storage_path;
    if(!validGazettePath(path,id))throw new Error('Gazette snapshot verification failed: invalid document/storage path');
    const ref=typeof row.file_url==='string'?storageMediaRef(row.file_url):null;
    if(ref?.bucket!=='gazettes'||ref.key!==path)throw new Error('Gazette snapshot verification failed: file_url and storage_path do not match');
    const file=files.get(`site-buckets/gazettes/${path}`);
    if(!file)throw new Error('Gazette snapshot verification failed: private PDF bytes missing from backup');
    const raw=atob(file.b64);const size=Number(row.file_size);
    if(!Number.isSafeInteger(size)||size<=0||size>GAZETTE_MAX_BYTES||raw.length!==size)throw new Error('Gazette snapshot verification failed: PDF byte size does not match metadata');
    const head=new Uint8Array(Math.min(1024,raw.length));for(let i=0;i<head.length;i++)head[i]=raw.charCodeAt(i);
    if(!validPdfHeader(head))throw new Error('Gazette snapshot verification failed: invalid PDF content');
  }
}
