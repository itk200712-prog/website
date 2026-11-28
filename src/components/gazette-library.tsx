"use client";

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, BookOpen, CalendarDays, ChevronLeft, ChevronRight, FileText, Search, ShieldCheck, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useLang } from '@/lib/i18n';
import { filterGazettes, gazetteLanguages, gazetteSize, type Gazette } from '@/lib/gazettes';

const PAGE_SIZE = 9;

export function GazetteLibrary({ items, available }: { items: Gazette[]; available: boolean }) {
  const { lang } = useLang();
  const si = lang === 'si';
  const [q, setQ] = useState('');
  const [language, setLanguage] = useState('');
  const [year, setYear] = useState('');
  const [page, setPage] = useState(1);
  const filtered = useMemo(() => filterGazettes(items, q, language, year), [items, q, language, year]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const years = [...new Set(items.map(g => g.issue_date.slice(0, 4)))].sort().reverse();
  const activeFilters = Boolean(q || language || year);
  const date = (value: string) => new Date(value + 'T00:00:00Z').toLocaleDateString(si ? 'si-LK' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const href = (id: string) => `/${lang}/gazettes/${id}`;
  function reset() { setQ(''); setLanguage(''); setYear(''); setPage(1); }

  return <main className="gazette-page min-h-[70vh]">
    <section className="gazette-hero relative isolate overflow-hidden text-white">
      <div aria-hidden="true" className="gazette-hero-grid pointer-events-none absolute inset-0" />
      <div aria-hidden="true" className="gazette-orb gazette-orb-one" />
      <div aria-hidden="true" className="gazette-orb gazette-orb-two" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-24 pt-12 sm:px-8 sm:pb-28 sm:pt-20 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <div className="gazette-dark-glass gazette-enter inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[10px] font-bold uppercase tracking-[.18em] text-indigo-100"><span className="gazette-status-dot" /><BookOpen size={13} />{si ? 'ඩිජිටල් ගැසට් පුස්තකාලය' : 'The digital publication collection'}</div>
          <h1 className="gazette-enter mt-6 text-4xl font-black leading-[1.3] tracking-tight sm:text-6xl" style={{ animationDelay: '80ms' }}>{si ? 'ගැසට් පුස්තකාලය' : <>The Gazette<br /><span className="gazette-gradient-text">Library.</span></>}</h1>
          <p className="gazette-enter mt-4 text-lg font-semibold leading-relaxed text-amber-200 sm:text-xl" style={{ animationDelay: '140ms' }}>{si ? 'දැනුමට මඟ. අවස්ථාවට දොරටුව.' : 'Stay informed. Discover opportunities.'}</p>
          <p className="gazette-enter mt-4 max-w-xl text-sm leading-7 text-indigo-100/80" style={{ animationDelay: '200ms' }}>{si ? 'නවතම ගැසට් පත්‍ර එකම තැනකින් සොයන්න. අවශ්‍ය ගැසට් එක තෝරා මෙතැනම කියවන්න, නැතිනම් PDF පිටපත බාගන්න.' : 'Your next opportunity, a little easier to find. Explore the latest gazette publications, read online and keep the PDF you need.'}</p>
          <div className="gazette-enter mt-7 flex flex-wrap gap-2.5" style={{ animationDelay: '260ms' }}>
            <span className="gazette-dark-glass inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs text-indigo-50"><BookOpen size={15} className="text-amber-200" /><strong className="text-white">{available ? items.length : '—'}</strong>{si ? 'ප්‍රකාශන' : 'publications'}</span>
            <span className="gazette-dark-glass inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs text-indigo-50"><FileText size={15} className="text-indigo-200" />{si ? 'PDF කියවන්න සහ බාගන්න' : 'Read & download PDFs'}</span>
          </div>
        </div>
        <div aria-hidden="true" className="gazette-document-scene relative mx-auto hidden w-full max-w-[330px] lg:block">
          <div className="gazette-document-back absolute inset-0 translate-x-6 translate-y-3 rotate-[9deg] rounded-2xl" />
          <div className="gazette-document relative rounded-2xl bg-[#fffdf7] px-8 py-8 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-indigo-900/15 pb-4"><span className="rounded-xl bg-indigo-50 p-2.5 text-indigo-800"><BookOpen size={24} /></span><span className="text-[9px] font-extrabold tracking-[.19em] text-indigo-900">MPCS<br /><span className="text-[8px] font-medium tracking-[.12em] text-slate-500">PUBLICATIONS</span></span></div>
            <div className="mt-7 flex items-center gap-2 text-[9px] font-bold uppercase tracking-[.2em] text-indigo-600"><span className="h-px w-6 bg-amber-500" />Digital archive</div>
            <div className="mt-3 font-serif text-6xl leading-[1.04] tracking-tight text-indigo-950">The<br />Gazette<span className="text-amber-500">.</span></div>
            <div className="mt-6 space-y-2.5">{[100, 85, 95, 60].map((w, i) => <div key={i} className="h-1.5 rounded-full bg-indigo-950/10" style={{ width: w + '%' }} />)}</div>
            <div className="mt-7 flex items-center justify-between border-t border-indigo-900/15 pt-4 text-[9px] font-bold tracking-[.1em] text-indigo-900"><span>READ. DISCOVER. KEEP.</span><ArrowUpRight size={20} /></div>
          </div>
          <span className="gazette-document-tag gazette-dark-glass absolute -left-12 bottom-9 flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold text-white"><span className="rounded-lg bg-amber-300/15 p-2 text-amber-200"><FileText size={18} /></span><span>PDF collection<span className="mt-0.5 block text-[9px] font-normal text-indigo-100/75">Always within reach</span></span></span>
        </div>
      </div>
    </section>

    <section className="relative mx-auto max-w-7xl px-5 pb-16 sm:px-8" aria-label={si ? 'ගැසට් සෙවීම සහ ප්‍රකාශන' : 'Gazette search and publications'}>
      <div className="gazette-filter-bar gazette-glass gazette-enter relative z-10 -mt-10 rounded-2xl p-4 sm:rounded-3xl sm:p-5" style={{ animationDelay: '120ms' }}>
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          <span className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.16em] text-indigo-900"><SlidersHorizontal size={13} />{si ? 'ඔබට අවශ්‍ය ගැසට් පත්‍රය සොයන්න' : 'Find your next read'}</span>
          {activeFilters && <button type="button" onClick={reset} className="gazette-reset inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"><X size={12} />{si ? 'ඉවත් කරන්න' : 'Reset filters'}</button>}
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <label className="relative min-w-0 flex-1"><Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-indigo-400" /><span className="sr-only">{si ? 'ගැසට් සොයන්න' : 'Search gazettes'}</span><input type="search" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder={si ? 'මාතෘකාවෙන් ගැසට් සොයන්න…' : 'Search by title or keyword…'} className="gazette-control w-full rounded-xl py-3.5 pl-11 pr-4 text-sm text-slate-800 placeholder:text-slate-400" /></label>
          <div className="grid min-w-0 grid-cols-2 gap-3 md:w-auto md:shrink-0">
            <label className="sr-only" htmlFor="gazette-year">{si ? 'වසර' : 'Year'}</label><select id="gazette-year" value={year} onChange={e => { setYear(e.target.value); setPage(1); }} className="gazette-control min-w-0 rounded-xl px-3 py-3.5 text-xs font-semibold text-slate-600"><option value="">{si ? 'සියලු වසර' : 'All years'}</option>{years.map(y => <option key={y}>{y}</option>)}</select>
            <label className="sr-only" htmlFor="gazette-language">{si ? 'භාෂාව' : 'Language'}</label><select id="gazette-language" value={language} onChange={e => { setLanguage(e.target.value); setPage(1); }} className="gazette-control min-w-0 rounded-xl px-3 py-3.5 text-xs font-semibold text-slate-600"><option value="">{si ? 'සියලු භාෂා' : 'All languages'}</option>{Object.entries(gazetteLanguages).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
        </div>
      </div>

      <div className="mb-7 mt-11 flex flex-wrap items-end justify-between gap-4"><div><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-indigo-600"><span className="h-px w-6 bg-amber-500" />{si ? 'ප්‍රකාශන එකතුව' : 'Browse the collection'}</p><h2 className="mt-2 text-2xl font-extrabold leading-relaxed text-slate-900 sm:text-3xl">{si ? 'සියලු ගැසට් පත්‍ර' : 'Explore the latest issues'}</h2></div><span role="status" aria-live="polite" aria-atomic="true" className="gazette-glass rounded-full px-3.5 py-2 text-xs font-semibold text-slate-600">{available ? `${filtered.length} ${si ? 'ප්‍රතිඵල' : 'results'}` : (si ? 'තාවකාලිකව නොමැත' : 'Currently unavailable')}</span></div>
      {!available ? <div role="status" className="gazette-glass rounded-2xl border-amber-200 p-8 text-center text-sm leading-7 text-amber-900">{si ? 'ගැසට් පුස්තකාලය තාවකාලිකව ලබාගත නොහැක. කරුණාකර මඳ වේලාවකින් නැවත බලන්න.' : 'The gazette library is temporarily unavailable. Please try again shortly.'}</div> : filtered.length === 0 ? <div className="gazette-glass gazette-enter rounded-3xl px-6 py-16 text-center"><span className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-indigo-50 text-indigo-700"><BookOpen size={34} /></span><h3 className="mt-5 text-lg font-extrabold text-slate-900">{items.length ? (si ? 'ගැළපෙන ගැසට් පත්‍ර නැහැ' : 'No matching publications') : (si ? 'ගැසට් පත්‍ර ඉදිරියේදී මෙහි පළ වේ' : 'New publications will appear here')}</h3><p className="mx-auto mt-2 max-w-md text-sm leading-7 text-slate-500">{items.length ? (si ? 'වෙනත් සෙවුම් වචනයක් හෝ පෙරහනක් තෝරා නැවත උත්සාහ කරන්න.' : 'Try a different keyword, year or language to find the issue you need.') : (si ? 'අලුත් ගැසට් එකතු කළ විට මෙතැනින් කියවීමට සහ බාගැනීමට හැක.' : 'Read and download gazettes here as soon as they are published.')}</p>{items.length > 0 && <button type="button" className="btn btn-outline mt-5" onClick={reset}>{si ? 'පෙරහන් ඉවත් කරන්න' : 'Clear filters'}</button>}</div> : <div key={`${current}-${language}-${year}`} className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((g, index) => <article key={g.id} className="gazette-card gazette-enter group flex min-w-0 flex-col overflow-hidden rounded-3xl" style={{ animationDelay: `${index * 65}ms` }}>
        <Link href={href(g.id)} className="gazette-cover relative block overflow-hidden px-10 pb-0 pt-7" aria-label={`${si ? 'කියවන්න' : 'Read'}: ${g.title}`}>
          <span aria-hidden="true" className="gazette-cover-glow" />
          <div className="absolute left-4 top-4 z-10 rounded-lg border border-white/80 bg-white/85 px-2.5 py-1.5 text-[9px] font-bold tracking-wide text-indigo-950 backdrop-blur-md">{gazetteLanguages[g.language]}</div>
          {items[0]?.id === g.id && <span className="gazette-latest absolute right-4 top-4 z-10 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[9px] font-extrabold uppercase tracking-wider"><Sparkles size={10} />{si ? 'නවතම' : 'Latest'}</span>}
          <div aria-hidden="true" className="gazette-card-document relative mx-auto min-h-[202px] translate-y-5 rotate-[-4deg] rounded-t-xl border border-white/80 bg-[#fffdf7] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-indigo-950/15 pb-3 text-indigo-800"><FileText size={20} /><span className="text-[8px] font-bold tracking-[.18em]">GAZETTE / {g.issue_date.slice(0, 4)}</span></div><div className="mt-5 line-clamp-2 break-words text-lg font-black leading-relaxed text-slate-800">{g.title}</div><div className="mt-4 h-1 w-10 rounded-full bg-amber-500" /><div className="mt-3 space-y-1.5"><div className="h-1 w-full rounded-full bg-slate-200" /><div className="h-1 w-4/5 rounded-full bg-slate-200" /></div>
          </div>
          <span aria-hidden="true" className="gazette-cover-shine" />
        </Link>
        <div className="flex flex-1 flex-col p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-medium text-slate-500"><span className="flex items-center gap-1.5"><CalendarDays size={12} className="text-indigo-400" />{date(g.issue_date)}</span><span className="rounded-md bg-indigo-50 px-2 py-1 font-semibold text-indigo-600">PDF · {gazetteSize(g.file_size)}</span></div><h3 className="mt-3 line-clamp-2 break-words text-lg font-extrabold leading-relaxed text-slate-900"><Link href={href(g.id)} className="transition-colors hover:text-indigo-700">{g.title}</Link></h3>{g.description && <p className="mt-2 line-clamp-2 break-words text-xs leading-6 text-slate-500">{g.description}</p>}
          <div className="mt-auto flex items-center gap-2 pt-6"><Link href={href(g.id)} className="gazette-read-button flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-4 py-3.5 text-xs font-bold text-white"><span>{si ? 'ගැසට් එක කියවන්න' : 'Read gazette'}</span><ArrowUpRight size={16} className="shrink-0" /></Link>{g.download_enabled!==false&&<a href={`/api/gazettes/${g.id}/file?download=1`} className="gazette-download-button rounded-xl border p-3.5 text-indigo-600" title={si ? 'PDF බාගන්න' : 'Download PDF'} aria-label={`${si ? 'බාගන්න' : 'Download'}: ${g.title}`}><ArrowDownToLine size={17} /></a>}</div>
        </div>
      </article>)}</div>}
      {pages > 1 && <nav aria-label="Gazette pagination" className="mt-10 flex items-center justify-center gap-5"><button type="button" disabled={current === 1} onClick={() => setPage(current - 1)} className="gazette-glass gazette-page-button rounded-xl p-3 disabled:opacity-30" aria-label="Previous page"><ChevronLeft size={18} /></button><span className="text-xs font-semibold text-slate-600">{current} / {pages}</span><button type="button" disabled={current === pages} onClick={() => setPage(current + 1)} className="gazette-glass gazette-page-button rounded-xl p-3 disabled:opacity-30" aria-label="Next page"><ChevronRight size={18} /></button></nav>}
      <div className="mt-12 flex items-center justify-center gap-2 text-center text-[10px] leading-5 text-slate-500"><ShieldCheck size={14} className="shrink-0 text-indigo-500" />{si ? 'එකම තැනකින් සොයන්න. කියවන්න. PDF පිටපත තබාගන්න.' : 'One collection. Easy reading. A PDF to keep.'}</div>
    </section>
  </main>;
}
