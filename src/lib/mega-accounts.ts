// Configuration only; do not import saved credential values into browser code.
export const MEGA_ACCOUNTS_KEY = 'mega_accounts_v1';
export const MEGA_STATE_KEY = 'mega_rotation_v1';
export const MAX_MEGA_ACCOUNTS = 50; // request/runtime safety bound, not fixed slots
export type MegaAccount = {id:string; email:string; password:string; folder:string; enabled:boolean};
export type MegaAccountView = Omit<MegaAccount,'password'> & {hasPassword:boolean};
export function accountViews(accounts:MegaAccount[]):MegaAccountView[]{return accounts.map(({password,...a})=>({...a,hasPassword:Boolean(password)}));}
function validAccount(a:MegaAccount){return /^[a-zA-Z0-9_-]{1,64}$/.test(a.id)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)&&a.email.length<=254&&a.password.length<=1024&&!/[\x00-\x1f\x7f]/.test(a.email+a.folder)&&a.folder.length>0&&a.folder.length<=120&&!/[\\/]/.test(a.folder)&&typeof a.enabled==='boolean';}
export function readMegaAccounts(rows:{key:string;value:string}[],fallbackFolder='MPCS Backups'):MegaAccount[]{
 const map=new Map(rows.map(r=>[r.key,r.value]));const raw=map.get(MEGA_ACCOUNTS_KEY);
 if(raw!==undefined){let list:unknown;try{list=JSON.parse(raw);}catch{throw Error('Invalid saved MEGA configuration');}
 if(!Array.isArray(list)||list.length>MAX_MEGA_ACCOUNTS||list.some(a=>!a||typeof a.password!=='string'||typeof a.folder!=='string'||typeof a.email!=='string'||typeof a.id!=='string'||!validAccount(a)))throw Error('Invalid saved MEGA configuration');
 if(new Set(list.map(a=>a.id)).size!==list.length||new Set(list.map(a=>a.email.toLowerCase())).size!==list.length)throw Error('Duplicate saved MEGA account');return list;}
 const email=(map.get('mega_email')??'').trim(),password=map.get('mega_password')??'';
 return email?[{id:'legacy',email,password,folder:fallbackFolder,enabled:true}]:[];
}
export function mergeMegaAccounts(input:unknown,old:MegaAccount[]):MegaAccount[]{
 if(!Array.isArray(input)||input.length>MAX_MEGA_ACCOUNTS)throw Error('Invalid account list (maximum 50)');
 const result=input.map(a=>{if(!a||typeof a.id!=='string'||typeof a.email!=='string'||typeof a.folder!=='string'||typeof a.enabled!=='boolean'||(a.password!==undefined&&typeof a.password!=='string'))throw Error('Invalid account fields');
 const previous=old.find(p=>p.id===a.id);const email=a.email.trim();
 const password=a.password!==undefined&&a.password!==''?a.password:previous&&previous.email.toLowerCase()===email.toLowerCase()?previous.password:'';
 const next={id:a.id,email,password,folder:a.folder.trim()||'MPCS Backups',enabled:a.enabled};
 if(!validAccount(next)||(next.enabled&&!password))throw Error('Invalid account or missing password');return next;});
 if(new Set(result.map(a=>a.id)).size!==result.length||new Set(result.map(a=>a.email.toLowerCase())).size!==result.length)throw Error('Duplicate account ID/email');return result;
}
