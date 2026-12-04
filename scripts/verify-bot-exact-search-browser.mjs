// Actual LiveChat widget with an isolated synthetic transport; no live member/provider traffic.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const dir=resolve('.arena/bot-exact-browser');mkdirSync(dir,{recursive:true});
writeFileSync(dir+'/stubs.tsx',`import React from 'react';export const isSupabaseConfigured=()=>true;export const storeTokens=()=>{};export const clearTokens=()=>{};export const getStoredTokens=()=>null;export const useLang=()=>({lang:'en'});export async function authedClient(){return {auth:{getUser:async()=>({data:{user:null}})}}};export function createClient(){return createAnonClient()};export function createAnonClient(){return {from:table=>{const args={table};const q={select:()=>q,in:()=>q,eq:()=>q,order:()=>q,limit:()=>q,or:filter=>{args.filter=filter;return q},range:(from,to)=>{args.from=from;args.to=to;return q},insert:()=>Promise.resolve({error:null}),maybeSingle:()=>q,then:(yes,no)=>fetch('/fixture/query',{method:'POST',body:JSON.stringify(args)}).then(r=>r.json()).then(yes,no)};return q}}};`);
writeFileSync(dir+'/entry.tsx',`import React from'react';import{createRoot}from'react-dom/client';import{LiveChat}from'@/components/live-chat';createRoot(document.getElementById('root')).render(<LiveChat/>);`);
const stub=dir+'/stubs.tsx';const built=await build({entryPoints:[dir+'/entry.tsx'],bundle:true,write:false,format:'iife',jsx:'automatic',tsconfig:resolve('tsconfig.json'),define:{'process.env.NODE_ENV':'"production"'},alias:{'@/lib/i18n':stub,'@/lib/supabase/anon':stub,'@/lib/supabase/client':stub}});
let css='body{font-family:Arial;background:#f1f5f9}*{box-sizing:border-box}';try{for(const n of readdirSync('.next/static/css'))if(n.endsWith('.css'))css+=readFileSync('.next/static/css/'+n,'utf8')}catch{}
const rows=[{id:'a',member_no:'21/21',nic:'111111111V',full_name:'Exact member A'},{id:'b',member_no:'21/34',nic:'222222222V',full_name:'Exact member B'},{id:'c',member_no:'15/1344',nic:'213400000V',full_name:'Unrelated member'}];
for(let i=0;i<305;i++)rows.push({id:'name-'+String(i).padStart(4,'0'),member_no:'90/'+i,nic:'900000000000',full_name:'Pali Directory '+i});
const filters=[],aiQuestions=[],errors=[];let denial=false;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),context=await browser.newContext({viewport:{width:1100,height:1000}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.hostname!=='127.0.0.1')return route.abort();
 if(u.pathname==='/fixture/query'){
 const q=route.request().postDataJSON();if(q.table==='system_settings')return route.fulfill({json:{data:[{key:'chat_ai_enabled',value:'true'}],error:null}});
 if(q.table==='member_rows'){
 filters.push(q.filter);if(denial)return route.fulfill({json:{data:null,error:{message:'denied'}}});
 const and=q.filter.startsWith('and('),parts=(and?q.filter.slice(4,-1):q.filter).split(',');
 const found=rows.filter(row=>{const hits=parts.map(part=>{const [,field,op,val]=part.match(/^(member_no|nic|full_name)\.(eq|ilike)\.(.*)$/u);return op==='eq'?row[field]===val:val.startsWith('*')?row[field].toLowerCase().includes(val.slice(1,-1).toLowerCase()):row[field].toLowerCase()===val.toLowerCase()});return and?hits.every(Boolean):hits.some(Boolean)}).sort((a,b)=>a.id.localeCompare(b.id));return route.fulfill({json:{data:found.slice(q.from,q.to+1),error:null}});
 }
 return route.fulfill({json:{data:[],error:null}});
 }
 if(u.pathname==='/api/baymax-ai'){
 if(route.request().method()==='GET')return route.fulfill({json:{ok:true,enabled:true,configured:true,serverConfigured:true}});
 const q=route.request().postDataJSON();aiQuestions.push(q.question);return route.fulfill({json:{ok:true,answer:'Synthetic safe general answer '+aiQuestions.length+'.'}});
 }
 if(u.pathname==='/api/live-chat/availability')return route.fulfill({json:{ok:true,serverNow:'2026-10-18T00:00:00Z',status:{open:false}}});
 if(u.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true}});
 if(u.pathname==='/app.js')return route.fulfill({contentType:'application/javascript',body:built.outputFiles[0].text});
 if(/\.(png|jpg|svg|woff2?|ttf)$/.test(u.pathname))return route.fulfill({status:204,body:''});
 return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><div id="root"></div><script src="/app.js"></script>'});
});
try{
 await page.goto('http://127.0.0.1:3097');await page.getByRole('button',{name:'Live chat',exact:true}).click();await page.getByRole('button',{name:'Find Member',exact:true}).first().click();const field=page.getByPlaceholder('e.g. Maduranga / 123456789V');
 const search=async q=>{await field.fill(q);await field.press('Enter')};
 await search('21/34');await page.getByText('1 match for “21/34”. Tap a name to see full details.',{exact:true}).waitFor();assert.equal(await page.getByRole('button').filter({hasText:'Exact member B'}).count(),1);assert.equal(await page.getByText('Unrelated member',{exact:true}).count(),0);assert(filters.at(-1).includes('member_no.eq.21/34'));
 await search('21/21');await page.getByText('1 match for “21/21”. Tap a name to see full details.',{exact:true}).waitFor();assert.equal(await page.getByRole('button').filter({hasText:'Exact member A'}).count(),1);
 await search('21/99');await page.getByText('No matching member found',{exact:true}).waitFor();assert(filters.at(-1).includes('member_no.eq.21/99'));
 console.log('PASS actual widget screenshot cases: 21/34 and 21/21 show only exact rows; nonexistent member shows Try again, not unrelated fallback names');
 await search('pali');await page.getByText('305 matches for “pali”. Tap a name to see full details.',{exact:true}).waitFor();assert.equal(await page.getByRole('button').filter({hasText:/Pali Directory /}).count(),305);await search('222222222v');await page.getByText('1 match for “222222222v”. Tap a name to see full details.',{exact:true}).waitFor();assert(!filters.at(-1).includes('*'));
 console.log('PASS actual widget partial names load all 305 rows over multiple pages, while NIC case variants remain exact and never gain substring matches');
 denial=true;await search('pali');await page.getByText('Search temporarily unavailable',{exact:true}).waitFor();denial=false;
 await page.getByRole('button',{name:'Cancel',exact:true}).click();const input=page.getByPlaceholder('Ask me anything…');
 for(const q of ['Write a poem about rain','Explain time complexity','How does a fuel engine work?']){const next=aiQuestions.length+1;await input.fill(q);await input.press('Enter');await page.getByText('Synthetic safe general answer '+next+'.',{exact:true}).waitFor()}
 assert.deepEqual(aiQuestions,['Write a poem about rain','Explain time complexity','How does a fuel engine work?']);
 await input.fill('write an explicit sexual story');await input.press('Enter');await page.getByText('I cannot help with pornography or sexually explicit content. I can help with educational or other safe questions.',{exact:true}).waitFor();assert.equal(aiQuestions.length,3);
 console.log('PASS actual widget sends safe writing/coding/science questions to AI instead of office/fuel shortcuts; explicit content stops locally and denied member reads remain honest errors');
 await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);await page.screenshot({path:dir+'/mobile-proof.png',fullPage:true});
 console.log('PASS mobile widget fits without horizontal overflow or browser exceptions');
}finally{await browser.close()}
