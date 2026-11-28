import { NextRequest } from 'next/server';
import { gazetteJson,gazetteError } from '@/lib/gazettes-server';
import { requireGazetteWorker } from '@/lib/gazette-access-server';
import { flushGazetteAccessMail } from '@/lib/gazette-access-mail';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=300;
export async function POST(req:NextRequest){try{await requireGazetteWorker(req);return gazetteJson({ok:true,...await flushGazetteAccessMail(undefined,4)});}catch(e){return gazetteError(e);}}
