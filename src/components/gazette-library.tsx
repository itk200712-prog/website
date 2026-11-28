"use client";
import Link from 'next/link';
import { useMemo,useState } from 'react';
import { ArrowDownToLine,ArrowUpRight,BookOpen,CalendarDays,ChevronLeft,ChevronRight,FileText,Search,SlidersHorizontal,Sparkles } from 'lucide-react';
import { useLang } from '@/lib/i18n';
import { filterGazettes,gazetteLanguages,gazetteSize,type Gazette } from '@/lib/gazettes';
const PAGE_SIZE=9;
export function GazetteLibrary({items,available}:{items:Gazette[];available:boolean}){
 const {lang}=useLang();const si=lang==='si';const [q,setQ]=useState('');const [language,setLanguage]=useState('');const [year,setYear]=useState('');const [page,setPage]=useState(1);
 const filtered=useMemo(()=>filterGazettes(items,q,language,year),[items,q,language,year]);
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));const current=Math.min(page,pages);const years=[...new Set(items.map(g=>g.issue_date.slice(0,4)))].sort().reverse();
 const date=(value:string)=>new Date(value+'T00:00:00Z').toLocaleDateString(si?'si-LK':'en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const href=(id:string)=>`/${lang}/gazettes/${id}`;
 return <main className="min-h-[70vh] bg-[#f5f7f4]">
  <section className="relative overflow-hidden bg-[#102d27] text-white">
   <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{backgroundImage:'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)',backgroundSize:'56px 56px'}} />
   <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.4fr_1fr]">
    <div><div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/20 bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.23em] text-emerald-200"><BookOpen size={13}/> Document library</div>
     <h1 className="mt-6 text-4xl font-black leading-[1.25] tracking-tight sm:text-6xl">{si?'ගැසට් පුස්තකාලය':'The Gazette Library'}<span className="mt-3 block text-xl font-medium text-emerald-200/80 sm:text-2xl">{si?'දැනුමට මඟ. අවස්ථාවට දොරටුව.':'Stay informed. Discover opportunities.'}</span></h1>
     <p className="mt-5 max-w-xl text-sm leading-7 text-emerald-50/65">{si?'නවතම ගැසට් පත්‍ර එකම තැනකින් සොයන්න. අවශ්‍ය ගැසට් එක තෝරා මෙතැනම කියවන්න, නැතිනම් PDF පිටපත බාගන්න.':'Browse the latest gazette publications in one place. Open an issue to read it here, or download the PDF to keep a copy.'}</p>
     <div className="mt-7 flex flex-wrap gap-6 text-xs"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-300"/>{available?items.length:'—'} {si?'ප්‍රකාශන':'publications'}</span><span className="flex items-center gap-2 text-emerald-100/65"><FileText size={15}/> PDF {si?'කියවීම සහ බාගැනීම':'reading & downloads'}</span></div>
    </div>
    <div aria-hidden className="relative mx-auto hidden w-full max-w-[310px] lg:block">
     <div className="absolute -inset-10 rounded-full bg-emerald-400/10 blur-3xl"/>
     <div className="absolute inset-0 translate-x-4 translate-y-3 rotate-[7deg] rounded-xl border border-white/15 bg-[#356052]"/>
     <div className="relative -rotate-3 rounded-xl bg-[#faf8ef] px-8 py-8 text-[#143c31] shadow-2xl">
      <div className="flex items-center justify-between border-b border-[#143c31]/20 pb-4"><BookOpen size={26}/><span className="text-[9px] font-bold tracking-[.2em]">MPCS · PUBLICATIONS</span></div>
      <div className="mt-8 text-[10px] font-bold uppercase tracking-[.3em] text-[#678575]">Digital archive</div><div className="mt-3 font-serif text-5xl leading-tight">The<br/>Gazette.</div>
      <div className="mt-6 space-y-2.5">{[100,85,95,60].map((w,i)=><div key={i} className="h-1.5 rounded-full bg-[#143c31]/10" style={{width:w+'%'}}/>)}</div>
      <div className="mt-8 flex items-center justify-between border-t border-[#143c31]/20 pt-4 text-[10px] font-semibold"><span>READ. DISCOVER. KEEP.</span><ArrowUpRight size={20}/></div>
     </div>
    </div>
   </div>
  </section>
  <section className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
   <div className="relative -mt-6 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-lg shadow-slate-900/5 sm:flex-row sm:items-center sm:p-5">
    <label className="relative min-w-0 flex-1"><Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"/><span className="sr-only">{si?'ගැසට් සොයන්න':'Search gazettes'}</span><input value={q} onChange={e=>{setQ(e.target.value);setPage(1);}} placeholder={si?'මාතෘකාවෙන් ගැසට් සොයන්න…':'Search by title or keyword…'} className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10"/></label>
    <div className="grid grid-cols-2 gap-3 sm:flex"><label className="sr-only" htmlFor="gazette-year">Year</label><select id="gazette-year" value={year} onChange={e=>{setYear(e.target.value);setPage(1);}} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold"><option value="">{si?'සියලු වසර':'All years'}</option>{years.map(y=><option key={y}>{y}</option>)}</select><label className="sr-only" htmlFor="gazette-language">Language</label><select id="gazette-language" value={language} onChange={e=>{setLanguage(e.target.value);setPage(1);}} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold"><option value="">{si?'සියලු භාෂා':'All languages'}</option>{Object.entries(gazetteLanguages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
   </div>
   <div className="mb-6 mt-10 flex items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.23em] text-emerald-700">Browse the collection</p><h2 className="mt-2 text-2xl font-extrabold text-slate-900">{si?'සියලු ගැසට් පත්‍ර':'Explore the latest issues'}</h2></div><span className="shrink-0 text-xs text-slate-500">{filtered.length} {si?'ප්‍රතිඵල':'results'}</span></div>
   {!available?<div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center text-sm text-amber-900">{si?'ගැසට් පුස්තකාලය තාවකාලිකව ලබාගත නොහැක. කරුණාකර මඳ වේලාවකින් නැවත බලන්න.':'The gazette library is temporarily unavailable. Please try again shortly.'}</div>:filtered.length===0?<div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center"><BookOpen className="mx-auto text-emerald-700" size={36}/><h3 className="mt-4 text-lg font-bold">{items.length?(si?'ගැළපෙන ගැසට් පත්‍ර නැහැ':'No matching publications'):(si?'ගැසට් පත්‍ර ඉදිරියේදී මෙහි පළ වේ':'New publications will appear here')}</h3><p className="mt-2 text-sm text-slate-500">{si?'අලුත් ගැසට් එකතු කළ විට මෙතැනින් කියවීමට සහ බාගැනීමට හැක.':'Read and download gazettes here as soon as they are published.'}</p>{items.length>0&&<button className="btn btn-outline mt-5" onClick={()=>{setQ('');setLanguage('');setYear('');setPage(1);}}>{si?'පෙරහන් ඉවත් කරන්න':'Clear filters'}</button>}</div>:<div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{filtered.slice((current-1)*PAGE_SIZE,current*PAGE_SIZE).map((g,index)=><article key={g.id} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-emerald-950/5">
    <Link href={href(g.id)} className="relative block overflow-hidden bg-[#e9eee5] px-10 pb-0 pt-7" aria-label={`${si?'කියවන්න':'Read'}: ${g.title}`}>
     <div className="absolute left-4 top-4 z-10 rounded-md border border-white/70 bg-white/85 px-2.5 py-1 text-[9px] font-bold tracking-wide text-emerald-950">{gazetteLanguages[g.language]}</div>
     {items[0]?.id===g.id&&<span className="absolute right-4 top-4 z-10 inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-white"><Sparkles size={10}/>{si?'නවතම':'Latest'}</span>}
     <div aria-hidden className="mx-auto min-h-[192px] translate-y-4 rotate-[-3deg] rounded-t-lg border border-slate-200 bg-[#fffdf5] p-6 shadow-lg transition-transform duration-500 group-hover:translate-y-1 group-hover:rotate-0">
      <div className="flex items-center justify-between border-b border-emerald-950/20 pb-3 text-emerald-900"><FileText size={20}/><span className="text-[8px] font-bold tracking-[.18em]">GAZETTE / {g.issue_date.slice(0,4)}</span></div><div className="mt-5 line-clamp-2 text-lg font-black leading-relaxed text-slate-800">{g.title}</div><div className="mt-4 h-1 w-10 bg-emerald-700"/><div className="mt-3 space-y-1.5"><div className="h-1 w-full bg-slate-200"/><div className="h-1 w-4/5 bg-slate-200"/></div>
     </div>
    </Link>
    <div className="flex flex-1 flex-col p-6"><div className="flex items-center justify-between gap-2 text-[10px] font-medium text-slate-500"><span className="flex items-center gap-1.5"><CalendarDays size={12}/>{date(g.issue_date)}</span><span>PDF · {gazetteSize(g.file_size)}</span></div><h3 className="mt-3 line-clamp-2 text-lg font-extrabold leading-relaxed text-slate-900"><Link href={href(g.id)} className="hover:text-emerald-700">{g.title}</Link></h3>{g.description&&<p className="mt-2 line-clamp-2 text-xs leading-6 text-slate-500">{g.description}</p>}
     <div className="mt-auto flex items-center gap-2 pt-6"><Link href={href(g.id)} className="flex flex-1 items-center justify-between gap-2 rounded-xl bg-[#143d31] px-4 py-3 text-xs font-bold text-white transition hover:bg-emerald-900">{si?'ගැසට් එක කියවන්න':'Read gazette'}<ArrowUpRight size={16}/></Link><a href={`/api/gazettes/${g.id}/file?download=1`} className="rounded-xl border border-slate-200 p-3 text-slate-600 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800" title={si?'PDF බාගන්න':'Download PDF'} aria-label={`${si?'බාගන්න':'Download'}: ${g.title}`}><ArrowDownToLine size={17}/></a></div>
    </div>
   </article>)}</div>}
   {pages>1&&<nav aria-label="Gazette pagination" className="mt-10 flex items-center justify-center gap-5"><button disabled={current===1} onClick={()=>setPage(current-1)} className="rounded-xl border bg-white p-3 disabled:opacity-30" aria-label="Previous page"><ChevronLeft size={18}/></button><span className="text-xs font-semibold text-slate-600">{current} / {pages}</span><button disabled={current===pages} onClick={()=>setPage(current+1)} className="rounded-xl border bg-white p-3 disabled:opacity-30" aria-label="Next page"><ChevronRight size={18}/></button></nav>}
  </section>
 </main>;
}
