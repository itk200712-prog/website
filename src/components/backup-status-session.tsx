"use client";
// Private, in-memory state shared across admin routes. Never persisted to browser storage.
import {createContext,useContext,useState,type Dispatch,type SetStateAction,type ReactNode} from 'react';
import type {BackupFileItem} from '@/lib/backup-file-status';
export type BackupStatusPhase='empty'|'reading'|'ready'|'exported'|'restoring'|'success'|'partial'|'failed';
type Session={
 fileItems:BackupFileItem[];setFileItems:Dispatch<SetStateAction<BackupFileItem[]>>;
 statusBackupName:string;setStatusBackupName:Dispatch<SetStateAction<string>>;
 filePhase:BackupStatusPhase;setFilePhase:Dispatch<SetStateAction<BackupStatusPhase>>;
 busy:boolean;setBusy:Dispatch<SetStateAction<boolean>>;
};
const Context=createContext<Session|null>(null);
export function BackupStatusSession({children}:{children:ReactNode}){
 const [fileItems,setFileItems]=useState<BackupFileItem[]>([]);
 const [statusBackupName,setStatusBackupName]=useState('');
 const [filePhase,setFilePhase]=useState<BackupStatusPhase>('empty');
 const [busy,setBusy]=useState(false);
 return <Context.Provider value={{fileItems,setFileItems,statusBackupName,setStatusBackupName,filePhase,setFilePhase,busy,setBusy}}>{children}</Context.Provider>;
}
export function useBackupStatusSession(){const session=useContext(Context);if(!session)throw Error('Backup status session unavailable');return session;}
