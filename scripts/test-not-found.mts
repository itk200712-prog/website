// Offline regression: production component, original locale provider, no database access.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
(globalThis as typeof globalThis & {React:typeof React}).React=React;
const {LanguageProvider}=require('../src/lib/i18n');
const {default:NotFound}=require('../src/app/not-found');
for(const lang of ['si','en']){
 const html=renderToStaticMarkup(React.createElement(LanguageProvider,{initialLang:lang,children:React.createElement(NotFound)}));
 assert(html.includes('aria-labelledby="lost-title"'));
 assert.equal((html.match(/<h1 /g)??[]).length,1);
 assert(html.includes(lang==='si'?'ඔබ සොයන පිටුව හමු නොවීය.':'A little off the beaten path.'));
 for(const path of ['', '/contact','/businesses','/news','/membership/members'])assert(html.includes(`href="/${lang}${path}"`),`Missing localized destination ${path}`);
 assert(!html.includes(`href="/${lang==='si'?'en':'si'}`));
 assert(html.includes('aria-hidden="true"'));assert(!html.includes('<img'));assert(!html.includes('<button'));
}
const css=readFileSync('src/app/globals.css','utf8');
assert(/@media\(prefers-reduced-motion:reduce\)\{\.lost-page/.test(css));
assert(css.includes('.lost-page a:focus-visible'));
assert(css.includes('@keyframes lost-float'));
assert(css.includes('@media(max-width:760px){.lost-page'));
const component=readFileSync('src/app/not-found.tsx','utf8');
assert(!/setTimeout|setInterval|window\.history|https?:\/\//.test(component));
console.log('PASS actual bilingual 404 component: semantic heading, localized actions/shortcuts, local artwork, responsive/reduced-motion/focus rules; no automatic redirect or database access.');
