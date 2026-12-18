"use client";

import Link from "next/link";
import { ArrowRight, Home, Mail, Compass, ArrowUpRight } from "lucide-react";
import { useLang } from "@/lib/i18n";

export default function NotFound() {
  const { lang } = useLang();
  const si = lang === "si";
  const base = `/${lang}`;
  return (
    <main className="lost-page" aria-labelledby="lost-title">
      <div className="lost-glow lost-glow-one" aria-hidden="true" />
      <div className="lost-glow lost-glow-two" aria-hidden="true" />
      <div className="lost-shell">
        <Link href={base} className="lost-brand" aria-label={si ? "මුල් පිටුවට යන්න" : "Go to home page"}>
          <span className="lost-brand-icon"><Compass size={22} aria-hidden="true" /></span>
          <span>PANDUWASNUWARA <strong>MPCS</strong></span>
        </Link>

        <section className="lost-card">
          <div className="lost-art" aria-hidden="true">
            <div className="lost-orbit lost-orbit-outer" />
            <div className="lost-orbit lost-orbit-inner" />
            <span className="lost-spark lost-spark-one" />
            <span className="lost-spark lost-spark-two" />
            <span className="lost-coordinate">04° · 04′</span>
            <div className="lost-number"><span>4</span><span className="lost-zero"><Compass /></span><span>4</span></div>
            <span className="lost-art-tag"><span /> {si ? "මාර්ගය හමු නොවීය" : "ROUTE NOT FOUND"}</span>
          </div>

          <div className="lost-copy">
            <p className="lost-eyebrow">{si ? "දෝෂ කේතය 404" : "ERROR CODE 404"}</p>
            <h1 id="lost-title">{si ? "ඔබ සොයන පිටුව හමු නොවීය." : "A little off the beaten path."}</h1>
            <p className="lost-description">{si
              ? "මෙම පිටුව ඉවත් කර හෝ වෙනත් ස්ථානයකට ගෙන ගොස් තිබිය හැක. ලිපිනය නැවත පරීක්ෂා කරන්න, නැත්නම් මුල් පිටුවෙන් නැවත ආරම්භ කරන්න."
              : "The page you’re looking for may have moved, or the link may be incorrect. Check the address, or let’s get you back to familiar ground."}</p>
            <div className="lost-actions">
              <Link href={base} className="lost-button lost-button-primary"><Home size={17} aria-hidden="true" />{si ? "මුල් පිටුවට යන්න" : "Back to home"}<ArrowRight size={17} aria-hidden="true" /></Link>
              <Link href={`${base}/contact`} className="lost-button lost-button-secondary"><Mail size={17} aria-hidden="true" />{si ? "අප අමතන්න" : "Contact us"}</Link>
            </div>
            <div className="lost-shortcuts">
              <p>{si ? "ඔබට අවශ්‍ය විය හැකි පිටු" : "YOU MIGHT BE LOOKING FOR"}</p>
              <nav aria-label={si ? "වෙනත් ප්‍රයෝජනවත් පිටු" : "Other useful pages"}>
                <Link href={`${base}/businesses`}>{si ? "අපගේ සේවා" : "Our services"}<ArrowUpRight size={14} aria-hidden="true" /></Link>
                <Link href={`${base}/news`}>{si ? "පුවත්" : "Latest news"}<ArrowUpRight size={14} aria-hidden="true" /></Link>
                <Link href={`${base}/membership/members`}>{si ? "සාමාජික තොරතුරු" : "Member directory"}<ArrowUpRight size={14} aria-hidden="true" /></Link>
              </nav>
            </div>
          </div>
        </section>
        <footer className="lost-footer"><span>{si ? "පඬුවස්නුවර නව විවිධ සේවා සමූපකාර සමිතිය" : "Panduwasnuwara New Multi Purpose Co-operative Society"}</span><span>{si ? "එක්ව ඉදිරියට." : "Moving forward, together."}</span></footer>
      </div>
    </main>
  );
}
