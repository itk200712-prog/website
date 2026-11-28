import { notFound } from 'next/navigation';
import Link from 'next/link';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { GazetteReader } from '@/components/gazette-reader';
import { getPublicGazette } from '@/lib/gazettes-server';
export const dynamic='force-dynamic';
export const metadata={title:'Read Gazette | Panduwasnuwara MPCS'};
export default async function GazettePage({params}:{params:Promise<{id:string}>}){
 const {id}=await params;let item;
 try{item=await getPublicGazette(id);}catch{return <><SiteHeader/><main className="mx-auto max-w-xl px-5 py-20 text-center"><h1 className="text-2xl font-bold">Gazette තාවකාලිකව ලබාගත නොහැක</h1><p className="mt-3 text-sm text-slate-500">Please try again shortly.</p><Link className="btn btn-outline mt-5" href="/gazettes">Back to library</Link></main><SiteFooter/></>;}
 if(!item)notFound();return <><SiteHeader/><GazetteReader item={item}/><SiteFooter/></>;
}
