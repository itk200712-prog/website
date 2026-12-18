export type BackupPageRow = Record<string, unknown>;
export type BackupPageResult = {data:BackupPageRow[]|null;count:number|null;error:{message:string;code?:string}|null};
export type BackupPageReader = (from:number,size:number,exactCount:boolean)=>PromiseLike<BackupPageResult>;

/**
 * Sequential, ordered pages: never send four huge JSON inventories concurrently.
 * Only a statement timeout is retried, at the SAME offset with a smaller page.
 * Count/identity checks still fail closed; never "fix" a timeout by omitting data.
 */
export async function readBackupTablePages(read:BackupPageReader,pk:string,initialSize=1000):Promise<BackupPageRow[]>{
 const rows:BackupPageRow[]=[],seen=new Set<string>();
 let expected:number|null=null,size=Math.max(1,Math.min(1000,Math.floor(initialSize)));
 for(;;){
  const page=await read(rows.length,size,expected===null);
  if(page.error){
   if((page.error.code==='57014'||/canceling statement due to statement timeout/i.test(page.error.message))&&size>1){
    size=Math.max(1,Math.floor(size/10));continue;
   }
   throw Object.assign(new Error(page.error.message),{code:page.error.code});
  }
  if(!Array.isArray(page.data))throw Error('Table page unavailable; retry backup');
  if(expected===null){
   if(typeof page.count!=='number'||!Number.isSafeInteger(page.count)||page.count<0)throw Error('Exact row count unavailable; retry backup');
   expected=page.count;
  }
  if(page.data.length>size)throw Error('Invalid table page size; retry backup');
  for(const row of page.data){
   const key=row?.[pk];
   if((typeof key!=='string'&&typeof key!=='number')||(typeof key==='number'&&!Number.isFinite(key)))throw Error('Missing/invalid primary key; retry backup');
   const identity=typeof key+':'+String(key);
   if(seen.has(identity))throw Error('Repeated primary key / pagination did not advance; retry backup');
   seen.add(identity);rows.push(row);
  }
  if(rows.length>expected!)throw Error(`Row count changed or pagination was truncated (${rows.length}/${expected}); retry backup`);
  if(page.data.length<size)break;
 }
 if(expected!==rows.length)throw Error(`Row count changed or pagination was truncated (${rows.length}/${expected}); retry backup`);
 return rows;
}
