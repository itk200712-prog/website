"use client";
import {Bell} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {authedClient} from '@/lib/supabase/client';
import {useLang} from '@/lib/i18n';
import {normalizeAdminNotifications,notificationIncreased,notificationCountLabel,type AdminNotificationSummary,type AdminNotificationKey} from '@/lib/admin-notifications';
export function useAdminNotifications(path:string){
 const [summary,setSummary]=useState<AdminNotificationSummary|null>(null),[unavailable,setUnavailable]=useState(false);
 const refresh=useRef<()=>void>(()=>{});
 useEffect(()=>{
  let alive=true,busy=false,again=false;let channel:ReturnType<Awaited<ReturnType<typeof authedClient>>['channel']>|null=null;let client:Awaited<ReturnType<typeof authedClient>>|null=null;let authSubscription:{unsubscribe:()=>void}|null=null;let tableKey='';let debounce:ReturnType<typeof setTimeout>|undefined;
  const stopChannel=()=>{if(channel&&client)void client.removeChannel(channel);channel=null;tableKey='';};
  const schedule=()=>{if(debounce)clearTimeout(debounce);debounce=setTimeout(()=>void load(),250);};
  const subscribe=(sections:AdminNotificationSummary['sections'])=>{
   if(!client||document.visibilityState!=='visible'){stopChannel();return;}
   const tables=(Object.keys(sections) as AdminNotificationKey[]).sort();
   const key=tables.join(',');if(tableKey===key)return;stopChannel();tableKey=key;if(!key)return;
   channel=client.channel('admin-sidebar-pending').on('postgres_changes',{event:'*',schema:'public',table:'admin_sidebar_signals',filter:'section=in.('+tables.join(',')+')'},schedule);channel.subscribe();
  };
  async function load(){
   if(!alive||document.visibilityState!=='visible')return;if(busy){again=true;return;}busy=true;
   try{
    client=await authedClient();if(!authSubscription)authSubscription=client.auth.onAuthStateChange((event)=>{if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(event)){setSummary(null);stopChannel();}if(event!=='SIGNED_OUT')schedule();}).data.subscription;const {data}=await client.auth.getSession();if(!data.session?.access_token)throw Error('sign-in');
    const response=await fetch('/api/admin/notifications',{headers:{Authorization:'Bearer '+data.session.access_token},cache:'no-store',signal:AbortSignal.timeout(8000)});if(!response.ok){if(alive&&[401,403].includes(response.status))setSummary(null);throw Error('unavailable');}
    const body=await response.json();if(!body.ok)throw Error('unavailable');const next=normalizeAdminNotifications(body.summary);
    if(alive){setSummary(next);setUnavailable(false);subscribe(next.sections);}
   }catch{if(alive){setUnavailable(true);stopChannel();}}finally{busy=false;if(again&&alive){again=false;schedule();}}
  }
  const visible=()=>{if(document.visibilityState==='visible')void load();else stopChannel();};
  refresh.current=schedule;void load();const timer=setInterval(()=>void load(),10000);
  document.addEventListener('visibilitychange',visible);window.addEventListener('focus',schedule);window.addEventListener('admin-pending-changed',schedule);
  return()=>{alive=false;clearInterval(timer);if(debounce)clearTimeout(debounce);stopChannel();authSubscription?.unsubscribe();document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',schedule);window.removeEventListener('admin-pending-changed',schedule);refresh.current=()=>{};};
 },[]);
 useEffect(()=>{refresh.current();},[path]);
 return {summary,unavailable};
}
export function AdminNotificationBadge({entry}:{entry:{count:number;latestAt:string|null}}){
 const {lang}=useLang();const previous=useRef<typeof entry|undefined>(undefined);const [version,setVersion]=useState(0);const [ring,setRing]=useState(false);
 useEffect(()=>{let timer:ReturnType<typeof setTimeout>|undefined;if(notificationIncreased(previous.current,entry)){setVersion(v=>v+1);setRing(true);timer=setTimeout(()=>setRing(false),3000);}previous.current=entry;return()=>{if(timer)clearTimeout(timer);};},[entry.count,entry.latestAt]);
 if(entry.count<=0)return null;
 const label=lang==='si'?`අවධානය අවශ්‍ය අයිතම ${entry.count}`:`${entry.count} items need attention`;
 return <span role="status" aria-label={label} title={label} className="admin-pending-badge"><Bell key={version} size={12} aria-hidden="true" className={ring?'admin-pending-ring':''}/><span aria-hidden="true">{notificationCountLabel(entry.count)}</span></span>;
}
