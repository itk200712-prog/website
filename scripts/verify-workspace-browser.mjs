// Isolated browser rehearsal. Run only against the local production server.
// All non-local HTTP and websocket requests are intercepted; no live account/data is used.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=process.env.LOCAL_UPGRADE_URL||'http://127.0.0.1:3090';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Local rehearsal only');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:1050}});
const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const id='77777777-7777-4777-8777-777777777777',user={id,email:'synthetic-browser@example.invalid',aud:'authenticated',role:'authenticated',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}};
const token=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+86400})+'.synthetic-signature';
let memberDeadline=null;let fixtureRole='superadmin';let blocked=0;
await context.routeWebSocket(/.*/,ws=>ws.close());
await context.route('**/*',async route=>{
 const request=route.request(),url=new URL(request.url());
 if(url.origin===new URL(base).origin){
  if(url.pathname==='/__fixture')return route.fulfill({contentType:'text/html',body:readFileSync('../.arena/upgrade-harness/fixture.html')});
  if(url.pathname==='/__fixture.js')return route.fulfill({contentType:'application/javascript',body:readFileSync('../.arena/upgrade-harness/fixture.js')});
  if(url.pathname==='/api/auth/session')return route.fulfill({json:{access_token:token,refresh_token:'server-managed-http-only',expires_in:86400,expires_at:Math.floor(Date.now()/1000)+86400,token_type:'bearer',user,member_expires_at:memberDeadline,server_time:Date.now()}});
  if(url.pathname.startsWith('/api/'))return route.fulfill({json:{data:[],success:false,error:'Isolated browser rehearsal — service disabled'}});
  return route.continue();
 }
 blocked++;
 if(url.hostname==='upgrade-validation.invalid'){
  if(url.pathname==='/auth/v1/user')return route.fulfill({json:user});
  if(url.pathname.startsWith('/rest/v1/')){
   const table=url.pathname.split('/').pop();let data=[];
   if(table==='profiles')data=request.headers()['accept']?.includes('vnd.pgrst.object')?{id,role:fixtureRole,sections:'',full_name:'Synthetic Test Member',nic:'123456789012'}:[{id,role:fixtureRole,sections:'',full_name:'Synthetic Test Member'}];
   return route.fulfill({json:data,headers:{'content-range':'0-0/1'}});
  }
 }
 return route.abort();
});
mkdirSync('/home/user/upgrade-evidence',{recursive:true});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 for(const path of ['/hub','/en/hub','/si/hub']){
  const response=await page.goto(base+path,{waitUntil:'domcontentloaded'});assert.equal(response.status(),200,path);
  const csp=response.headers()['content-security-policy'];assert(csp.includes("'strict-dynamic'"));assert(!csp.match(/script-src[^;]*'unsafe-inline'/));
  const result=await page.evaluate(()=>({target:document.querySelector('#link-website')?.target,href:document.querySelector('#link-website')?.href,nonces:[...document.scripts].map(s=>s.nonce)}));
  assert.equal(result.target,'_blank');assert.equal(result.href,'https://website-blond-eta-94.vercel.app/en');for(const nonce of result.nonces)assert(csp.includes(`'nonce-${nonce}'`));
  assert(response.headers()['cache-control'].includes('no-store'));console.log('PASS real Hub '+path+' responds with functional links and a matching script CSP nonce');
 }
 await page.goto(base+'/__fixture?view=admin',{waitUntil:'domcontentloaded'});
 await page.locator('.admin-workspace').waitFor();
 await page.getByRole('button',{name:'EN',exact:true}).click();await page.getByRole('heading',{name:'Dashboard Overview',exact:true}).waitFor();
 await page.screenshot({path:'/home/user/upgrade-evidence/admin-desktop-en.png',fullPage:true});
 await page.getByRole('button',{name:'සිංහල',exact:true}).click();await page.getByRole('heading',{name:'පාලන පුවරු සාරාංශය',exact:true}).waitFor();
 assert.equal(await page.locator('html').getAttribute('lang'),'si');assert.equal(await page.getByRole('button',{name:'සිංහල',exact:true}).getAttribute('aria-pressed'),'true');
 await page.screenshot({path:'/home/user/upgrade-evidence/admin-desktop-si.png',fullPage:true});
 console.log('PASS real admin dashboard components in an isolated harness switch shared labels EN → SI with document language and pressed-state updates');
 await page.setViewportSize({width:390,height:844});await page.reload({waitUntil:'domcontentloaded'});await page.locator('.admin-workspace').waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'admin dashboard overflows mobile viewport');
 await page.getByRole('button',{name:'පරිපාලන මෙනුව',exact:true}).click();await page.getByRole('link',{name:'පුවත් සහ නිවේදන',exact:true}).waitFor({state:'visible'});
 await page.screenshot({path:'/home/user/upgrade-evidence/admin-mobile-si.png',fullPage:true});
 console.log('PASS admin mobile dashboard has no horizontal page overflow and the translated menu opens');
 await page.setViewportSize({width:1440,height:1050});
 fixtureRole='member';await page.goto(base+'/__fixture?view=member',{waitUntil:'domcontentloaded'});await page.locator('.member-workspace').waitFor();await page.screenshot({path:'/home/user/upgrade-evidence/member-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'member dashboard overflows mobile viewport');await page.screenshot({path:'/home/user/upgrade-evidence/member-mobile.png',fullPage:true});
 console.log('PASS member dashboard renders on desktop/mobile without horizontal page overflow');
 memberDeadline=Date.now()+1600;await page.reload({waitUntil:'domcontentloaded'});await page.waitForURL(/signin\?expired=1/,{timeout:20000});
 console.log('PASS browser member guard redirects at a short synthetic absolute deadline (six-hour constant verified separately)');
 assert.deepEqual(errors,[],'Browser uncaught errors');console.log('BROWSER_OK; external requests intercepted: '+blocked+'; screenshots contain synthetic records only.');
}catch(error){await page.screenshot({path:'/home/user/upgrade-evidence/browser-failure.png',fullPage:true});console.error('Browser errors',errors,'URL',page.url(),'Body',(await page.locator('body').innerText()).slice(0,1200));throw error;}finally{await browser.close();}
