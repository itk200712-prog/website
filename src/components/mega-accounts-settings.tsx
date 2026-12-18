"use client";
import {useCallback,useEffect,useState} from 'react';
import {authedClient} from '@/lib/supabase/client';
import {useLang} from '@/lib/i18n';
import {MAX_MEGA_ACCOUNTS,type MegaAccountView} from '@/lib/mega-accounts';
type Row=MegaAccountView & {password:string};
export function MegaAccountsSettings({onReady}:{onReady:(ready:boolean)=>void}){
 const {lang}=useLang();const t=(si:string,en:string)=>lang==='si'?si:en;
 const [rows,setRows]=useState<Row[]>([]),[revision,setRevision]=useState(''),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[message,setMessage]=useState('');
 const [state,setState]=useState<{activeId:string|null;at:string|null;attempts:{accountId:string;status:string;reason:string}[]}|null>(null);
 const request=useCallback(async(init:RequestInit={})=>{const sb=await authedClient();const {data}=await sb.auth.getSession();if(!data.session?.access_token)throw Error('Sign in again');const res=await fetch('/api/admin/mega-accounts',{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token,...init.headers},cache:'no-store'});const body=await res.json();if(!res.ok)throw Error(body.error||'Request failed');return body;},[]);
 const load=useCallback(async()=>{setBusy(true);onReady(false);try{const data=await request();setRows(data.accounts.map((a:MegaAccountView)=>({...a,password:''})));setRevision(data.revision);setState(data.state);setDirty(false);setMessage('');onReady(data.accounts.some((a:MegaAccountView)=>a.enabled&&a.hasPassword));}catch{setMessage('MEGA settings unavailable — reload / නැවත පූරණය කරන්න');}finally{setBusy(false);}},[request,onReady]);
 useEffect(()=>{void load();},[load]);
 function edit(next:Row[]){setRows(next);setDirty(true);onReady(false);}
 async function save(){setBusy(true);onReady(false);try{const data=await request({method:'POST',body:JSON.stringify({revision,accounts:rows.map(({hasPassword,...a})=>a)})});setRows(data.accounts.map((a:MegaAccountView)=>({...a,password:''})));setRevision(data.revision);setDirty(false);onReady(data.accounts.some((a:MegaAccountView)=>a.enabled&&a.hasPassword));setMessage(data.auditRecorded?t('ගිණුම් සුරැකුණා.','Accounts saved.'):t('ගිණුම් සුරැකුණා. එහෙත් ක්‍රියා සටහන සුරැකිය නොහැකි විය.','Accounts saved; activity recording failed.'));}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 const field='w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs';
 return <section className="mt-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-4" aria-label="MEGA accounts">
  <h3 className="text-sm font-extrabold">{t('MEGA ගිණුම් සහ ස්වයංක්‍රීය මාරුව','MEGA accounts & automatic failover')}</h3>
  <p className="mt-2 text-xs text-slate-600">{t('ඉඩ ප්‍රමාණවත් නොවීම හෝ උඩුගත කිරීම අසාර්ථක වීමකදී, එකම සම්පූර්ණ ZIP ගොනුව ඊළඟ සක්‍රිය ගිණුමට යැවීමට උත්සාහ කරයි. ඊළඟ උපස්ථය අවසන් වරට සාර්ථක වූ ගිණුමෙන් ආරම්භ වේ. සියලු ගිණුම් අසාර්ථක නම් උපස්ථය අසාර්ථක බව පෙන්වයි.','If storage is full or upload fails, the same complete ZIP is tried on the next enabled account. The next run starts with the last successful account. If all fail, the backup fails.')}</p>
  <p className="mt-1 text-xs text-slate-500">{t('මුරපද කොටුව හිස්ව තැබූ විට සුරැකි මුරපදය එලෙසම පවතී. විද්‍යුත් තැපැල් ලිපිනය වෙනස් කළහොත් මුරපදය නැවත ඇතුළත් කරන්න. ගිණුම ලැයිස්තුවෙන් ඉවත් කළද MEGA ගොනු මැකෙන්නේ නැත. ඔබට භාවිතයට අවසර ඇති ගිණුම් පමණක් එක් කරන්න.','Blank password preserves the saved password. Changing email needs a password. Removing an account never deletes its MEGA files. Add only accounts you are authorised to use.')}</p>
  <p className="mt-1 text-xs text-slate-500">{t('ඉඩ ලබාගැනීම සඳහා ගොනු මකා නොදමයි. පැරණි උපස්ථ පිටපත් රඳවාගැනීමේ සීමාව යෙදෙන්නේ නව උඩුගත කිරීම සත්‍යාපනය කිරීමෙන් පසුව පමණි. මුලින් ගිණුම් සුරකින්න; ඉන්පසු කාලසටහන සුරකින්න.','Files are never deleted to free quota. Existing copies retention runs only after a verified upload. Save accounts separately before saving the schedule.')}</p>
  <fieldset disabled={busy} className="mt-3 space-y-3">
  {rows.map((row,i)=><div key={row.id} className="rounded-xl border border-rose-100 bg-white p-3">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><b className="text-xs">#{i+1} {row.id===state?.activeId?t('· දැනට භාවිත ගිණුම','· current account'):''}</b><div className="flex gap-2 text-xs">
    <button type="button" aria-label={`Move account ${i+1} up`} disabled={i===0} onClick={()=>{const n=[...rows];[n[i-1],n[i]]=[n[i],n[i-1]];edit(n);}}>↑</button>
    <button type="button" aria-label={`Move account ${i+1} down`} disabled={i===rows.length-1} onClick={()=>{const n=[...rows];[n[i+1],n[i]]=[n[i],n[i+1]];edit(n);}}>↓</button>
    <button type="button" className="text-red-700" onClick={()=>{if(window.confirm(t('මෙම ගිණුම ලැයිස්තුවෙන් ඉවත් කරන්නද? MEGA ගොනු මකා නොදමයි.','Remove account from this list? MEGA files are not deleted.')))edit(rows.filter(a=>a.id!==row.id));}}>{t('ඉවත් කරන්න','Remove')}</button></div></div>
    <div className="grid gap-2 sm:grid-cols-3">
    <label className="text-xs">{t('විද්‍යුත් ලිපිනය','Email')}<input className={field} type="email" aria-label={`MEGA email ${i+1}`} autoComplete="off" value={row.email} onChange={e=>edit(rows.map(a=>a.id===row.id?{...a,email:e.target.value}:a))}/></label>
    <label className="text-xs">{t('මුරපදය','Password')}<input className={field} type="password" aria-label={`MEGA password ${i+1}`} autoComplete="new-password" value={row.password} placeholder={row.hasPassword?t('සුරැකී ඇත ✓','Saved ✓'):t('මුරපදය අවශ්‍යයි','Password required')} onChange={e=>edit(rows.map(a=>a.id===row.id?{...a,password:e.target.value}:a))}/></label>
    <label className="text-xs">{t('ෆෝල්ඩරයේ නම','Folder name')}<input className={field} aria-label={`MEGA folder ${i+1}`} maxLength={120} value={row.folder} onChange={e=>edit(rows.map(a=>a.id===row.id?{...a,folder:e.target.value}:a))}/></label>
    </div><label className="mt-2 inline-flex gap-2 text-xs"><input type="checkbox" checked={row.enabled} onChange={e=>edit(rows.map(a=>a.id===row.id?{...a,enabled:e.target.checked}:a))}/>{t('සක්‍රියයි','Enabled')}</label>
  </div>)}
  <div className="flex flex-wrap gap-2"><button className="rounded-lg bg-white px-3 py-2 text-xs font-bold" type="button" disabled={!revision||rows.length>=MAX_MEGA_ACCOUNTS} onClick={()=>edit([...rows,{id:crypto.randomUUID(),email:'',password:'',folder:'MPCS Backups',enabled:true,hasPassword:false}])}>{t('+ MEGA ගිණුමක් එක් කරන්න','+ Add MEGA account')}</button>
  <button className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white" type="button" disabled={!revision||!dirty} onClick={()=>void save()}>{t('MEGA ගිණුම් සුරකින්න','Save MEGA accounts')}</button>
  <button className="rounded-lg bg-white px-3 py-2 text-xs" type="button" onClick={()=>{if(!dirty||window.confirm(t('නොසුරැකූ වෙනස්කම් ඉවත් කර නැවත පූරණය කරන්නද?','Discard unsaved changes and reload?')))void load();}}>{t('නැවත පූරණය','Reload')}</button></div>
  </fieldset>
  {dirty&&<p className="mt-2 text-xs text-amber-800">{t('නොසුරැකූ වෙනස්කම් ඇත. මුලින් ගිණුම් සුරකින්න.','Unsaved changes. Save accounts first.')}</p>}
  {message&&<p role="status" className="mt-2 text-xs">{message}</p>}
  {state&&<div className="mt-3 text-xs text-slate-600"><b>{t('අවසන් උත්සාහය','Last attempt')}</b> {state.at?new Date(state.at).toLocaleString():'—'}{state.attempts.map((a,i)=><div key={i}>{rows.find(r=>r.id===a.accountId)?.email||a.accountId}: {a.status} · {a.reason}</div>)}</div>}
 </section>;
}
