"use client";
import {useAdminLocale} from '@/lib/admin-locale';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {AdminTopbar} from '@/components/admin';
import {BackupFileStatus} from '@/components/backup-file-status';
import {useBackupStatusSession} from '@/components/backup-status-session';
import {backupDayRange,backupRunLabel,type BackupRun,type BackupRunSummary} from '@/lib/backup-status-history';
import {authedClient} from '@/lib/supabase/client';
import {useLang} from '@/lib/i18n';
export default function AdminBackupStatusPage(){
 const {text:adminText}=useAdminLocale();const {lang}=useLang();const si=lang==='si';
 const {fileItems,statusBackupName,filePhase,persistence}=useBackupStatusSession();
 const [access,setAccess]=useState<'checking'|'allowed'|'denied'>('checking');
 const [day,setDay]=useState(''),[action,setAction]=useState('all'),[runs,setRuns]=useState<BackupRunSummary[]>([]);
 const [selected,setSelected]=useState(''),[record,setRecord]=useState<BackupRun|null>(null),[historyError,setHistoryError]=useState(false),[detailError,setDetailError]=useState(false),[loading,setLoading]=useState(true);
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{let alive=true;(async()=>{try{const sb=await authedClient();const {data:user,error}=await sb.auth.getUser();if(error||!user.user)throw Error('unauthorized');const {data:profile,error:profileError}=await sb.from('profiles').select('role,status').eq('id',user.user.id).maybeSingle();if(alive)setAccess(!profileError&&profile?.role==='superadmin'&&profile?.status==='active'?'allowed':'denied');}catch{if(alive)setAccess('denied');}})();return()=>{alive=false;};},[]);
 useEffect(()=>{const timer=setInterval(()=>{if(document.visibilityState==='visible')setRefresh(n=>n+1);},10000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{
  if(access!=='allowed')return;let alive=true;setLoading(true);
  (async()=>{try{
   const sb=await authedClient();let query=sb.from('backup_file_runs').select('id,created_at,updated_at,actor,action,backup_name,phase').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
   if(day){const range=backupDayRange(day);query=query.gte('created_at',range.from).lt('created_at',range.until);}
   if(action!=='all')query=query.eq('action',action);
   const result=await query;if(result.error)throw Error('history');if(!alive)return;
   const list=(result.data??[])as BackupRunSummary[];setRuns(list);setHistoryError(false);
   setSelected(current=>list.some(r=>r.id===current)?current:((day||action!=='all'||filePhase==='empty')?list[0]?.id??'':''));
  }catch{if(alive){setRuns([]);setRecord(null);setHistoryError(true);}}finally{if(alive)setLoading(false);}})();return()=>{alive=false;};
 },[access,day,action,refresh]);
 useEffect(()=>{
  if(access!=='allowed'||!selected){setRecord(null);return;}let alive=true;setRecord(null);setDetailError(false);
  (async()=>{try{const sb=await authedClient();const result=await sb.from('backup_file_runs').select('*').eq('id',selected).maybeSingle();if(result.error||!result.data)throw Error('detail');if(alive)setRecord(result.data as BackupRun);}catch{if(alive)setDetailError(true);}})();return()=>{alive=false;};
 },[access,selected,refresh]);
 if(access!=='allowed')return <div role="status" className="card p-6">{access==='checking'?(si?'අවසර තහවුරු කරමින්…':'Checking access…'):(si?'Backup Status බැලීමට active superadmin ගිණුමක් අවශ්‍යයි.':'An active superadmin account is required to view Backup Status.')}</div>;
 const showLive=!selected&&!day&&action==='all';
 return <div>
  <AdminTopbar title={adminText('Backup Status')} sub={si?'සුරැකි file inventory සහ දිනය අනුව restore verification':'Saved file inventory and restore verification by date'}/>
  <p className="mb-4 text-sm text-slate-600">{si?'දිනයක් සහ එදා කළ restore එක තෝරා එහි සුරැකි file ප්‍රතිඵල බලන්න. වේලාවන් ශ්‍රී ලංකා වේලාවෙනි. පැරණි setup එකට පෙර කළ restore සඳහා file-level history නැවත නිර්මාණය කළ නොහැක.':'Choose a date and an operation to inspect its saved per-file results. Dates and times use Sri Lanka time. File-level history cannot be reconstructed for restores made before this setup.'}</p>
  <Link className="btn btn-outline mb-5" href="/admin/backup">{si?'Backup & Restore වෙත යන්න':'Go to Backup & Restore'}</Link>
  <div className="card p-4 mb-5 grid gap-3 sm:grid-cols-2">
   <label className="text-xs font-bold">{si?'Backup / restore දිනය (ශ්‍රී ලංකා)':'Backup / restore date (Sri Lanka)'}<input type="date" className="field mt-1 w-full" value={day} onChange={e=>{setDay(e.target.value);setSelected('');setRecord(null);}}/></label>
   <label className="text-xs font-bold">{si?'ක්‍රියාව':'Operation'}<select className="field mt-1 w-full" value={action} onChange={e=>{setAction(e.target.value);setSelected('');setRecord(null);}}><option value="all">{si?'සියල්ල':'All'}</option><option value="import">{si?'Restore පමණක්':'Restores only'}</option><option value="download">{si?'Manual download':'Manual downloads'}</option><option value="scheduled">{si?'Auto backup':'Automatic backups'}</option><option value="preview">{si?'Backup කියවීම':'Backup previews'}</option></select></label>
   <label className="text-xs font-bold sm:col-span-2">{si?'දිනය/වේලාව අනුව backup එක තෝරන්න':'Select backup by date/time'}<select className="field mt-1 w-full" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{si?'වත්මන් live status / තෝරා නැත':'Current live status / none selected'}</option>{runs.map(run=><option key={run.id} value={run.id}>{backupRunLabel(run)} · {run.phase}</option>)}</select></label>
   <button className="btn btn-outline" onClick={()=>{setDay('');setAction('all');setSelected('');setRefresh(n=>n+1);}}>{si?'අලුත්ම / Refresh':'Latest / Refresh'}</button>
   <p className="text-xs text-slate-500">{si?'ගැළපෙන අලුත්ම records 100 පෙන්වයි. තත්පර 10කට වරක් refresh වේ.':'Showing latest 100 matching records. Refreshes every 10 seconds.'}</p>
  </div>
  {(historyError||detailError||persistence==='unavailable')&&<div role="alert" className="mb-4 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm">{si?'History කියවීම/සුරැකීම තහවුරු කළ නොහැක. BACKUP FILE STATUS HISTORY SQL setup, අවසර සහ connection පරීක්ෂා කරන්න.':'History could not be loaded/saved. Check BACKUP FILE STATUS HISTORY SQL setup, access and connection.'}</div>}
  {loading&&<p role="status" className="mb-3 text-sm">{si?'History පූරණය කරමින්…':'Loading history…'}</p>}
  {!loading&&!historyError&&!runs.length&&<p className="mb-3 text-sm">{si?'මෙම තේරීමට සුරැකි records නැහැ.':'No saved operations match this selection.'}</p>}
  {record&&record.id===selected&&<><p className="mb-3 text-xs text-slate-600">{backupRunLabel(record)} · {record.actor}</p><p className="mb-3 text-xs text-slate-500">{si?'මෙය එදා සුරැකි verification ප්‍රතිඵලයයි; අද storage availability නැවත පරීක්ෂාවක් නොවේ.':'These are saved verification results from that operation, not a new check of today’s storage availability.'}</p><BackupFileStatus key={record.id} items={record.files} backupName={record.backup_name} phase={record.phase}/></>}
  {showLive&&<><p role="status" className="mb-3 text-xs text-slate-500">{persistence==='saved'?(si?'History සුරැකීම තහවුරුයි.':'History save confirmed.'):persistence==='saving'?(si?'History සුරකිමින්…':'Saving history…'):(si?'Live status; සුරැකි run එකක් ඉහළින් තෝරන්න.':'Live status; select a saved run above for history.')}</p><BackupFileStatus key={statusBackupName} items={fileItems} backupName={statusBackupName} phase={filePhase}/></>}
 </div>;
}
