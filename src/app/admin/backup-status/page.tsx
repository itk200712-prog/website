"use client";
import {useAdminLocale} from '@/lib/admin-locale';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {AdminTopbar} from '@/components/admin';
import {BackupFileStatus} from '@/components/backup-file-status';
import {useBackupStatusSession} from '@/components/backup-status-session';
import {authedClient} from '@/lib/supabase/client';
import {useLang} from '@/lib/i18n';
export default function AdminBackupStatusPage(){
 const {text:adminText}=useAdminLocale();
 const {lang}=useLang();const si=lang==='si';
 const {fileItems,statusBackupName,filePhase}=useBackupStatusSession();
 const [access,setAccess]=useState<'checking'|'allowed'|'denied'>('checking');
 useEffect(()=>{let alive=true;(async()=>{try{const sb=await authedClient();const {data:user,error}=await sb.auth.getUser();if(error||!user.user)throw Error('unauthorized');const {data:profile,error:profileError}=await sb.from('profiles').select('role,status').eq('id',user.user.id).maybeSingle();if(alive)setAccess(!profileError&&profile?.role==='superadmin'&&profile?.status==='active'?'allowed':'denied');}catch{if(alive)setAccess('denied');}})();return()=>{alive=false;};},[]);
 if(access!=='allowed')return <div role="status" className="card p-6">{access==='checking'?(si?'අවසර තහවුරු කරමින්…':'Checking access…'):(si?'Backup Status බැලීමට active superadmin ගිණුමක් අවශ්‍යයි.':'An active superadmin account is required to view Backup Status.')}</div>;
 return <div>
  <AdminTopbar title={adminText("Backup Status")} sub={si?'Backup ගොනු සහ import තහවුරු කිරීම්':'Backup files and import verification'}/>
  <p className="mb-4 text-sm text-slate-600">{si?'Backup & Restore හි backup එකක් තෝරන්න හෝ download කරන්න. එහි file list සහ import ප්‍රතිඵල මෙහි පෙන්වයි. Admin pages අතර යන විට තත්ත්වය රැඳේ; browser refresh කළොත් නැවත backup එක තෝරන්න.':'Select or download a backup in Backup & Restore. Its file inventory and import results appear here. Status stays available across admin navigation; after a browser refresh, select the backup again.'}</p>
  <Link className="btn btn-outline mb-5" href="/admin/backup">{si?'Backup & Restore වෙත යන්න':'Go to Backup & Restore'}</Link>
  <BackupFileStatus key={statusBackupName} items={fileItems} backupName={statusBackupName} phase={filePhase}/>
 </div>;
}
