// News & Notices page

export const dynamic = "force-dynamic"; // ✅ admin දත්ත දැම්ම ගමන් ම ප්‍රධාන site එකේ පේනවා

import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { NewsHero, NewsList } from "@/components/news-client";
import { getNews } from "@/lib/data";

export const metadata = { title: "News & Notices | Panduwasnuwara MPCS" };

export default async function NewsPage() {
  const news = await getNews();
  return (
    <>
      <SiteHeader />
      <NewsHero />
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
        <NewsList news={news} />
      </section>
      <SiteFooter />
    </>
  );
}
