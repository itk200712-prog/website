import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { GazetteLibrary } from '@/components/gazette-library';
import { getPublishedGazettes } from '@/lib/gazettes-server';
export const dynamic='force-dynamic';
export const metadata={title:'Gazette Library | Panduwasnuwara MPCS',description:'Browse, read and download gazette publications. ගැසට් පත්‍ර කියවන්න සහ PDF බාගන්න.'};
export default async function GazettesPage(){const result=await getPublishedGazettes();return <><SiteHeader/><GazetteLibrary {...result}/><SiteFooter/></>;}
