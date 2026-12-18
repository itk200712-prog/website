"use client";

import { useLang } from '@/lib/i18n';
import { SectionHead } from '@/components/site-sections';

export function BusinessesHeading({count}:{count:number}) {
  const {lang}=useLang(); const si=lang==='si';
  return <>
    <div className="section-badge !text-amber-300">{si?'අපගේ ව්‍යාපාර අංශ':'Our Business Divisions'}</div>
    <h1 className="mt-3 text-3xl sm:text-5xl font-black">{si?'ව්‍යාපාර අංශ':'Business Divisions'}</h1>
    <p className="mt-3 text-slate-300 max-w-2xl">{si
      ? `ව්‍යාපාර අංශ ${count}ක් ඔස්සේ බැංකු, පාරිභෝගික, වෙළෙඳ නියෝජිත, ඉන්ධන සහ සුබසාධන සේවා එකම තැනකින්.`
      : `${count} business divisions — banking, retail, agencies, fuel and welfare services under one roof.`}</p>
  </>;
}

export function BoardHeading() {
  const {lang,t}=useLang();
  return <>
    <div className="section-badge !text-amber-300">{lang==='si'?'අපගේ නායකත්වය':'Leadership'}</div>
    <h1 className="mt-3 text-3xl sm:text-5xl font-black">{t.boardPage.title}</h1>
    <p className="mt-3 text-slate-300 max-w-2xl">{t.boardPage.sub}</p>
  </>;
}

export function PublicDirectoryHeading({kind}:{kind:'businesses'|'board'}) {
  const {lang}=useLang();const si=lang==='si';
  return kind==='businesses'
    ? <SectionHead badge={si?'ව්‍යාපාර අංශ':'Business Divisions'} title={si?'සියලු ව්‍යාපාර':'All Businesses'} sub={si?'වැඩිදුර තොරතුරු සඳහා අදාළ අංශය තෝරන්න':'Choose a division to explore its services'} />
    : <SectionHead badge={si?'අධ්‍යක්ෂ මණ්ඩලය':'Board of Directors'} title={si?'සියලු නිලධාරීන්':'All Officers'} sub={si?'සභාපති, උප සභාපති, අධ්‍යක්ෂවරුන් සහ පරිපාලන නිලධාරීන්':'Chairman, Vice Chairman, Directors and Administrative Officers'} />;
}
