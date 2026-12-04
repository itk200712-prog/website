"use client";
// Live state across routes; durable snapshots go only to the private superadmin database table.
import {createContext,useContext,useEffect,useRef,useState,type Dispatch,type SetStateAction,type ReactNode} from 'react';
import type {BackupFileItem} from '@/lib/backup-file-status';
import {saveBackupFileRun,type BackupRunAction,type BackupRunPhase} from '@/lib/backup-status-history';
import {authedClient} from '@/lib/supabase/client';
export type BackupStatusPhase=BackupRunPhase|'empty';
type Snapshot=Parameters<typeof saveBackupFileRun>[1];
type Session={
 fileItems:BackupFileItem[];setFileItems:Dispatch<SetStateAction<BackupFileItem[]>>;
 statusBackupName:string;setStatusBackupName:Dispatch<SetStateAction<string>>;
 filePhase:BackupStatusPhase;setFilePhase:Dispatch<SetStateAction<BackupStatusPhase>>;
 busy:boolean;setBusy:Dispatch<SetStateAction<boolean>>;
 startStatusRun:(action:BackupRunAction,name:string)=>Promise<void>;
 activeRunId:string|null;
 persistence:'idle'|'saving'|'saved'|'unavailable';
};
const Context=createContext<Session|null>(null);
export function BackupStatusSession({children}:{children:ReactNode}){
 const [fileItems,setFileItems]=useState<BackupFileItem[]>([]),[statusBackupName,setStatusBackupName]=useState('');
 const [filePhase,setFilePhase]=useState<BackupStatusPhase>('empty'),[busy,setBusy]=useState(false);
 const [activeRunId,setActiveRunId]=useState<string|null>(null);
 const [persistence,setPersistence]=useState<Session['persistence']>('idle');
 const run=useRef<{id:string;action:BackupRunAction;revision:number}|null>(null),latest=useRef<Snapshot|null>(null);
 const persist=async(snapshot:Snapshot)=>{
  setPersistence('saving');let ok=false;try{ok=await saveBackupFileRun(await authedClient(),snapshot);}catch{/* no privileged fallback */}
  // An old result must not clear a warning for a newer operation/snapshot.
  if(run.current?.id===snapshot.id&&run.current.revision===snapshot.revision)setPersistence(ok?'saved':'unavailable');
 };
 const startStatusRun=async(action:BackupRunAction,name:string)=>{
  if(latest.current)await persist(latest.current);
  const current={id:crypto.randomUUID(),action,revision:1};run.current=current;setActiveRunId(current.id);
  const initial:Snapshot={id:current.id,action,name,phase:'reading',revision:1,files:[]};latest.current=initial;
  setFileItems([]);setStatusBackupName(name);setFilePhase('reading');await persist(initial);
 };
 useEffect(()=>{
  if(!run.current||filePhase==='empty')return;
  const snapshot:Snapshot={id:run.current.id,action:run.current.action,name:statusBackupName,phase:filePhase,revision:++run.current.revision,files:fileItems};latest.current=snapshot;
  // Batch per-file progress; terminal results flush immediately, not on the next visit.
  const timer=setTimeout(()=>{void persist(snapshot);},['reading','restoring'].includes(filePhase)?500:0);
  return()=>clearTimeout(timer);
 },[fileItems,statusBackupName,filePhase]);
 useEffect(()=>{
  if(persistence!=='unavailable')return;
  const retry=setTimeout(()=>{if(latest.current)void persist(latest.current);},10000);
  return()=>clearTimeout(retry);
 },[persistence]);
 return <Context.Provider value={{fileItems,setFileItems,statusBackupName,setStatusBackupName,filePhase,setFilePhase,busy,setBusy,startStatusRun,persistence,activeRunId}}>{children}</Context.Provider>;
}
export function useBackupStatusSession(){const session=useContext(Context);if(!session)throw Error('Backup status session unavailable');return session;}
