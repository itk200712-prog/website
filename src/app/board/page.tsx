// ============================================================================
// Board of Directors page
// ============================================================================

export const dynamic = "force-dynamic"; // ✅ admin දත්ත දැම්ම ගමන් ම ප්‍රධාන site එකේ පේනවා

import { BoardHeading, PublicDirectoryHeading } from "@/components/public-page-headings";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SectionHead, PersonCard } from "@/components/site-sections";
import { BoardGroups } from "@/components/board-groups";
import { getBoard } from "@/lib/data";

export const metadata = { title: "Board of Directors | Panduwasnuwara MPCS" };

export default async function BoardPage() {
  const board = await getBoard();
  return (
    <>
      <SiteHeader />
      <section className="hero-dark text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <BoardHeading />
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <PublicDirectoryHeading kind="board" />
        <BoardGroups board={board} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 mt-8">
          {board.map((p) => (
            // ✅ id (DB primary key) — order/name duplicate වුණත් key එක unique
            <PersonCard key={p.id ?? `${p.order}-${p.name_en}`} person={p} />
          ))}
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
