import assert from 'node:assert/strict';
import {readBackupTablePages,type BackupPageReader,type BackupPageRow} from '../src/lib/backup-table-pages';
let passed=0;const pass=(text:string)=>{passed++;console.log('PASS '+text);};
const rows=Array.from({length:52_013},(_,i)=>({id:i+1,member_no:String(i+1),full_name:'Synthetic සිංහල'}));
let calls:{from:number;size:number;count:boolean}[]=[];
function reader(data:BackupPageRow[],limit=1000):BackupPageReader{return async(from,size,count)=>{
 calls.push({from,size,count});
 return size>limit?{data:null,count:null,error:{code:'57014',message:'canceling statement due to statement timeout'}}:
  {data:data.slice(from,from+size),count:count?data.length:null,error:null};
};}
assert.deepEqual(await readBackupTablePages(reader(rows),'id'),rows);
assert.equal(calls.length,53);assert.equal(calls.filter(c=>c.count).length,1);
pass('All 52,013 synthetic register rows retain exact values/order across sequential 1,000-row pages and exact-count verification');
calls=[];assert.deepEqual(await readBackupTablePages(reader(rows,100),'id'),rows);
assert.deepEqual(calls.slice(0,3),[{from:0,size:1000,count:true},{from:0,size:100,count:true},{from:100,size:100,count:false}]);
assert(calls.slice(1).every(c=>c.size===100));
pass('Statement timeout retries the SAME offset with a smaller page and retains that size for the remaining rows');
const history=Array.from({length:281},(_,i)=>({id:String(i),files:Array.from({length:30},(_,j)=>({id:`${i}:${j}`,path:`synthetic/සිංහල-${j}.png`,state:'restored',expected:{bytes:j,sha256:'a'.repeat(64)}}))}));
calls=[];assert.deepEqual(await readBackupTablePages(reader(history,1),'id',10),history);
assert.deepEqual(calls.slice(0,3).map(c=>[c.from,c.size]),[[0,10],[0,1],[1,1]]);
pass('Large nested backup-file inventories shrink from ten to ONE row without dropping runs, filenames or checksum evidence');
calls=[];const lateReader=reader(rows,1000);let failed=false;
const late=await readBackupTablePages(async(from,size,count)=>{if(from===2000&&size===1000&&!failed){failed=true;calls.push({from,size,count});return {data:null,count:null,error:{code:'57014',message:'statement timeout'}};}return lateReader(from,size,count);},'id');
assert.deepEqual(late,rows);assert.deepEqual(calls.slice(2,5).map(c=>[c.from,c.size]),[[2000,1000],[2000,100],[2100,100]]);
pass('A timeout on a later page never restarts, skips or duplicates already-read rows');
let deniedCalls=0;
await assert.rejects(readBackupTablePages(async()=>{deniedCalls++;return {data:null,count:null,error:{code:'42501',message:'permission denied'}};},'id'),(e:unknown)=>e instanceof Error&&(e as any).code==='42501');
assert.equal(deniedCalls,1);
let missingCalls=0;
await assert.rejects(readBackupTablePages(async()=>{missingCalls++;return {data:null,count:null,error:{code:'PGRST205',message:'missing table'}};},'id'),(e:unknown)=>(e as any).code==='PGRST205');assert.equal(missingCalls,1);
let timeoutCalls=0;
await assert.rejects(readBackupTablePages(async()=>{timeoutCalls++;return {data:null,count:null,error:{code:'57014',message:'canceling statement due to statement timeout'}};},'id'),/statement timeout/);
assert.equal(timeoutCalls,4);
pass('Permissions/missing-table errors are not retried or swallowed; persistent timeout fails after bounded 1000→100→10→1 attempts');
for(const data of [null,[],[{id:1}]]){
 await assert.rejects(readBackupTablePages(async()=>({data,count:null,error:null}),'id'),/unavailable/);
}
await assert.rejects(readBackupTablePages(async(from,size,count)=>({data:rows.slice(from,from+999),count:count?rows.length:null,error:null}),'id'),/pagination was truncated/);
await assert.rejects(readBackupTablePages(async()=>({data:[{id:1},{id:1}],count:2,error:null}),'id',2),/Repeated primary key/);
await assert.rejects(readBackupTablePages(async()=>({data:[{name:'no key'}],count:1,error:null}),'id'),/primary key/);
await assert.rejects(readBackupTablePages(async()=>({data:[{id:1},{id:2}],count:1,error:null}),'id'),/row count changed/i);
assert.deepEqual(await readBackupTablePages(reader([]),'id'),[]);
pass('Missing count/data, truncated/oversized/changing snapshots and duplicate/missing primary keys fail closed; verified empty tables remain valid');
console.log(`\n${passed} adaptive backup paging groups passed (synthetic only; no live database/storage requests).`);
