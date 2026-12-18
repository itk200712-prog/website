// No production access. `--browser` additionally checks actual glyph shaping
// in an installed Playwright Chromium, with all assets read from this checkout.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {translateAdmin} from '../src/lib/admin-locale';
import {ADMIN_TRANSLATIONS} from '../src/lib/admin-copy';
import {dictionaries} from '../src/lib/i18n';
import {createRequire} from 'node:module';
import * as React from 'react';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const {LanguageProvider}=require('../src/lib/i18n');
const {RegisterNotice}=require('../src/components/register-notice');
import {defaultRegisterNotice} from '../src/lib/register-notice';
const css=readFileSync('src/app/globals.css','utf8');
const face=css.match(/@font-face\s*\{[^}]*font-family:\s*"Site Iskoola Pota Sinhala"[^}]*\}/s)?.[0];
assert(face,'Requested Sinhala font face missing');
assert(/unicode-range:\s*U\+0D80-0DFF,\s*U\+200C-200D;/i.test(face),'Sinhala conjunct join controls must be in the SAME font face');
assert(css.includes('--font-ui-sinhala: "Site Iskoola Pota Sinhala", var(--font-inter),'),'Sinhala face must precede Inter so Latin join-control coverage cannot split Sinhala clusters');
assert(css.includes('html:lang(si) body')&&css.includes('html:lang(si) .font-book'));
assert(!/letter-spacing:\s*[^;]*!important/.test(css),'Do not override every label/design indiscriminately');
let count=0;
for(const [source,pair] of Object.entries(ADMIN_TRANSLATIONS)){
 for(const lang of ['si','en'] as const){
  const output=translateAdmin(source,lang);assert.equal(output,pair[lang],source);
  assert.equal(output.includes('\uFFFD'),false,'Replacement character in approved copy: '+source);
  count++;
 }
}
const staticUiSources=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?staticUiSources(join(dir,entry.name)):entry.name.endsWith('.tsx')?[readFileSync(join(dir,entry.name),'utf8')]:[]);
const authoredUi=[...staticUiSources('src/components'),...staticUiSources('src/app'),...Object.values(ADMIN_TRANSLATIONS).map(p=>p.si),JSON.stringify(dictionaries.si)];
const corpus=authoredUi.flatMap(text=>text.match(/[\u0D80-\u0DFF\u200C\u200D]+/gu)??[]).filter(word=>/[\u200C\u200D]/.test(word));
const joining=[...new Set(['ක්‍රියාත්මක','ක්‍රියාකර','ශ්‍රී','ප්‍රධාන','ත්‍රිකෝණය','බ්‍රහස්පතින්දා','ස්ත්‍රී','විද්‍යාලය','ක්\u200cර',...corpus])];
for(const text of ['Private member නම ක්‍රියාත්මක 123456789012','private-file-ශ්‍රී.pdf'])for(const lang of ['si','en'] as const)if(!ADMIN_TRANSLATIONS[text])assert.equal(translateAdmin(text,lang),text,'Never rewrite user-authored records/join controls');
console.log(`PASS Sinhala face includes ZWJ/ZWNJ before Inter; ${count} approved bilingual outputs retain exact Unicode; private/unlisted text is unchanged.`);
// tsx's standalone JSX transform uses the classic React global; Next uses its automatic runtime.
(globalThis as typeof globalThis & {React:typeof React}).React=React;
for(const lang of ['si','en'] as const)for(const kind of ['member','voter'] as const){
 for(const notice of [undefined,null,{}]){
  const html=renderToStaticMarkup(createElement(LanguageProvider,{initialLang:lang,children:createElement(RegisterNotice,{notice:notice as never,kind})}));
  const defaults=defaultRegisterNotice();assert(html.includes(lang==='si'?defaults.title_si:defaults.title_en));
 }
 const hidden=renderToStaticMarkup(createElement(LanguageProvider,{initialLang:lang,children:createElement(RegisterNotice,{notice:{...defaultRegisterNotice(),enabled:false},kind})}));assert(!hidden.includes('reg-notice'));
}
console.log('PASS actual member/voter notice component renders missing/null/partial settings in BOTH languages without crashing; disabled notices remain hidden.');
if(process.argv.includes('--browser')){
 const {chromium}=await import('playwright');const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.route('**/*',r=>r.abort());
 const fontData=(name:string)=>readFileSync('public/fonts/'+name).toString('base64');
 const isk=fontData('IskoolaPota-Regular.ttf'),inter=fontData('Inter-Variable.ttf');
 const {default:postcss}=await import('postcss');const {default:tailwind}=await import('tailwindcss');const {default:config}=await import('../tailwind.config');
 const compiled=await postcss([tailwind({...config,content:[{raw:'font-sans font-sinhala font-book',extension:'html'}]})]).process(css,{from:undefined});
 const localCss=compiled.css.replaceAll('/fonts/IskoolaPota-Regular.ttf','data:font/ttf;base64,'+isk);
 await page.setContent(`<html lang="si"><head><style>
 @font-face{font-family:InterTest;src:url(data:font/ttf;base64,${inter});font-weight:100 900;}
 @font-face{font-family:OriginalIskoola;src:url(data:font/ttf;base64,${isk});font-weight:400;}
 ${localCss}
 body{--font-inter:InterTest;--font-book:OriginalIskoola;--font-sinhala:OriginalIskoola;}
 #fixture{padding:20px}#fixture>*{display:block;margin:10px 0;} .probe{display:inline-block;white-space:nowrap;}
 </style></head><body><main id="fixture"><h1>ශ්‍රී ලංකාව · ප්‍රධාන පිටුව</h1><p>ක්‍රියාත්මක · බ්‍රහස්පතින්දා · ස්ත්‍රී · විද්‍යාලය</p><button>ක්‍රියාකර</button><input placeholder="ප්‍රධාන නම"><select><option>ක්‍රියාත්මක</option></select><textarea>ශ්‍රී ලංකාව</textarea><span class="font-book">සාමාජිකයින්ගේ විස්තර</span><span class="font-sans">ප්‍රධාන</span><span class="font-sinhala">ක්‍රියාත්මක</span><span id="latin">English text 12345</span></main></body></html>`);
 await page.evaluate(()=>document.fonts.ready);
 const engine=await page.context().newCDPSession(page);await engine.send('DOM.enable');await engine.send('CSS.enable');
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  await page.setViewportSize(viewport);
  const cases=await page.evaluate(({words})=>{
   const result:{text:string;weight:number;size:number;actual:number;expected:number}[]=[];
   for(const text of words)for(const weight of [400,500,600,700,800])for(const size of [11,13,16,22,36]){
    const current=document.createElement('span'),ref=document.createElement('span');
    for(const node of [current,ref]){node.className='probe';node.textContent=text;node.style.cssText=`font-size:${size}px;font-weight:${weight};white-space:nowrap;display:inline-block;`;document.body.append(node);}
    ref.style.fontFamily='OriginalIskoola';
    const currentRange=document.createRange(),referenceRange=document.createRange();currentRange.selectNodeContents(current);referenceRange.selectNodeContents(ref);
    result.push({text,weight,size,actual:currentRange.getBoundingClientRect().width,expected:referenceRange.getBoundingClientRect().width});current.remove();ref.remove();
   }return result;
  },{words:joining});
  for(const r of cases)assert(Math.abs(r.actual-r.expected)<0.1,`Broken cluster at ${viewport.width}px: `+JSON.stringify(r));
  const fonts=await page.locator('#fixture > *').evaluateAll(es=>es.map(e=>getComputedStyle(e).fontFamily));assert(fonts.every(f=>f.includes('Site Iskoola Pota Sinhala')));
  const {root}=await engine.send('DOM.getDocument');const {nodeId}=await engine.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#fixture button'});
  const used=await engine.send('CSS.getPlatformFontsForNode',{nodeId});assert(used.fonts.some(f=>f.familyName==='Iskoola Pota'&&f.isCustomFont&&f.glyphCount>0));
  // A whole string of Latin glyphs must remain Inter even though Sinhala face is first.
  const {nodeId:latinId}=await engine.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#latin'});
  const latin=await engine.send('CSS.getPlatformFontsForNode',{nodeId:latinId});assert(latin.fonts.every(f=>f.familyName==='Inter'&&f.isCustomFont));
  await page.evaluate(()=>{document.documentElement.lang='en';});assert(!(await page.locator('body').evaluate(e=>getComputedStyle(e).fontFamily)).includes('Site Iskoola'));
  await page.evaluate(()=>{document.documentElement.lang='si';});
  console.log(`PASS ${cases.length} real Sinhala cluster/size/weight cases at ${viewport.width}px match original unsplit Iskoola Pota exactly; controls/book/sans, Latin Inter and language toggle verified.`);
 }
 await page.screenshot({path:'/home/user/sinhala-typography-verified.png',fullPage:true});
 }finally{await browser.close();}
}
