// Offline, authored-copy regression. Never connects to a live database or rewrites records.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ADMIN_TRANSLATIONS} from '../src/lib/admin-copy';
import {dictionaries} from '../src/lib/i18n';
import {translateAdmin} from '../src/lib/admin-locale';
import {withBusinessSinhalaCopy} from '../src/lib/business-copy';
import {BUSINESSES,BOARD,RURAL_BANK_BRANCHES,NEWS,GALLERY,SETTINGS} from '../src/lib/seed';
import {buildKnowledgeIndex,searchKnowledge} from '../src/lib/knowledge';
const knowledgeIndex=buildKnowledgeIndex({businesses:BUSINESSES,board:BOARD,ruralBranches:RURAL_BANK_BRANCHES,news:NEWS,gallery:GALLERY,settings:SETTINGS});
const askSite=(q:string)=>searchKnowledge(q,knowledgeIndex);
import {defaultRegisterNotice} from '../src/lib/register-notice';
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Baselines captured from d503ac6 before this Sinhala-only editorial pass.
assert.equal(hash(Object.entries(ADMIN_TRANSLATIONS).map(([key,pair])=>[key,pair.en])),'ebbd35e51dfd91ea9a00b94eeb75afc8fbcb7ecb22ca227d9fd0361a5607d736','English catalog or source lookup keys changed');
assert.equal(hash(dictionaries.en),'1c038f4fd5573f898848a5ece50a727e6f4ef971d51ba0ba2679b4f628c9f93c','English public dictionary changed');
for(const pair of Object.values(ADMIN_TRANSLATIONS))assert(!/මිථුන ලග්නය|පාද බෝලය|සජීවී රෝග විනිශ්චය|සියලු විස්තර සැරසිලි|\u0c50|\ufffd/.test(pair.si),'Known mistranslation in approved Sinhala output');
assert(dictionaries.si.applyPage.instr4.includes('හැඳුනුම් ලේඛන'));
const uiCss=readFileSync('src/app/globals.css','utf8');
assert(uiCss.includes('html:lang(si) .section-badge{letter-spacing:normal;'));
assert(uiCss.includes('html:lang(si) [data-testid="site-brand"]>div{font-size:13px;line-height:1.6}'));
assert(uiCss.includes('html:lang(si) .biz-hero-kicker{letter-spacing:normal;'));
assert(defaultRegisterNotice().title_si.includes('සාමාජික තොරතුරු'));
assert(readFileSync('src/app/privacy/page.tsx','utf8').includes('දත්ත බැලීමට, නිවැරදි කිරීමට හෝ මකා දැමීමට'));
for(const input of ['Private මාලිබන් member 123456789V','Private මැලිබන් filename.pdf','Unlisted member නම 123456789012'])for(const lang of ['si','en'] as const)assert.equal(translateAdmin(input,lang),input);
const require=createRequire(import.meta.url);
(globalThis as typeof globalThis & {React:typeof React}).React=React;
const {LanguageProvider}=require('../src/lib/i18n');
const {BusinessCard}=require('../src/components/home-client');
const {BusinessHero}=require('../src/components/business-detail');
const {BusinessesHeading,BoardHeading}=require('../src/components/public-page-headings');
const render=(lang:string,Component:React.ElementType,props:object={})=>renderToStaticMarkup(React.createElement(LanguageProvider,{initialLang:lang,children:React.createElement(Component,props)}));
for(const slug of ['maliban-biscuits','maliban-kiri']){
 const original=BUSINESSES.find(b=>b.slug===slug)!;
 assert(original.name_si.includes('මැලිබන්'));
 const legacy={...original,name_si:original.name_si.replaceAll('මැලිබන්','මාලිබන්'),desc_si:'මාලිබන් නිෂ්පාදන',contacts:[{...original.contacts[0],name:'Private මාලිබන් නම'}]};
 const before=JSON.stringify(legacy);const view=withBusinessSinhalaCopy(legacy);
 assert(view.name_si.includes('මැලිබන්'));assert.equal(view.desc_si,'මැලිබන් නිෂ්පාදන');
 assert.equal(view.name_en,legacy.name_en);assert.equal(view.slug,legacy.slug);assert.equal(view.logo,legacy.logo);
 assert.deepEqual(view.contacts,legacy.contacts);assert.equal(JSON.stringify(legacy),before,'Stored/input data mutated');
 assert.equal(withBusinessSinhalaCopy({...legacy,slug:'unrelated'}).name_si,legacy.name_si);
 for(const Component of [BusinessCard,BusinessHero]){
  const si=render('si',Component,{b:legacy});assert(si.includes(view.name_si));assert(!si.includes(legacy.name_si));assert(si.includes('Private මාලිබන් නම')||Component===BusinessHero);
  assert(render('en',Component,{b:legacy}).includes(legacy.name_en));
 }
}
for(const q of ['මැලිබන්','මාලිබන්','maliban','බැලිබන්']){
 const answer=askSite(q);assert.equal(answer?.entry.id,'biz:maliban-biscuits',q);
 assert(answer!.entry.title_si.includes('මැලිබන්'));assert(!answer!.entry.body_si.includes('මාලිබන්'));
}
assert(render('si',BusinessesHeading,{count:14}).includes('ව්‍යාපාර අංශ 14ක්'));
assert(render('si',BoardHeading).includes(dictionaries.si.boardPage.title));
assert(render('en',BusinessesHeading,{count:14}).includes('14 business divisions'));
console.log('PASS Sinhala editorial regressions: unchanged English catalog/keys, corrected public wording, scoped legacy Maliban display in real cards/heroes, old/new search aliases, private records untouched and localized page headings.');
