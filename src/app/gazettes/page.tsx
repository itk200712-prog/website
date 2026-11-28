import { cookies } from 'next/headers';
import { GazetteAccessGate } from '@/components/gazette-access-gate';
import { gazetteAccessState, GAZETTE_AUTH_COOKIE, openGazetteSession } from '@/lib/gazette-access-server';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { GazetteLibrary } from '@/components/gazette-library';
import { getPublishedGazettes } from '@/lib/gazettes-server';
export const dynamic='force-dynamic';
export const metadata={title:'Gazette Library | Panduwasnuwara MPCS',description:'Browse, read and download gazette publications. ගැසට් පත්‍ර කියවන්න සහ PDF බාගන්න.'};
export default async function GazettesPage(){
 const token=openGazetteSession((await cookies()).get(GAZETTE_AUTH_COOKIE)?.value);let state=null;
 try{state=await gazetteAccessState(token);}catch{/* Fail closed until session/configuration is recovered. */}
 const result=state?.allowed?await getPublishedGazettes(token):null;
 return <><SiteHeader/><GazetteAccessGate initial={state}>{result?<GazetteLibrary {...result}/>:null}</GazetteAccessGate><SiteFooter/></>;
}
