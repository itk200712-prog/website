// ============================================================================
// Businesses overview — all divisions
// ============================================================================

export const dynamic = "force-dynamic"; // ✅ admin දත්ත දැම්ම ගමන් ම ප්‍රධාන site එකේ පේනවා

import { BusinessesHeading, PublicDirectoryHeading } from "@/components/public-page-headings";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SectionHead } from "@/components/site-sections";
import { BusinessCard } from "@/components/home-client";
import { getBusinesses } from "@/lib/data";

export const metadata = { title: "Businesses | Panduwasnuwara MPCS" };

export default async function BusinessesPage() {
  const businesses = await getBusinesses();
  const publicBusinesses = businesses.filter((b) => b.active);

  return (
    <>
      <SiteHeader />
      <section className="hero-dark text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <BusinessesHeading count={publicBusinesses.length} />
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <PublicDirectoryHeading kind="businesses" />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {publicBusinesses.map((b) => (
            <BusinessCard key={b.slug} b={b} />
          ))}
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
