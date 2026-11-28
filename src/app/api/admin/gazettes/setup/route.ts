import { NextRequest } from 'next/server';
import { GAZETTE_INSTALL_SQL } from '@/lib/gazette-sql.generated';
import { gazetteError,gazetteJson,requireGazetteAdmin } from '@/lib/gazettes-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){try{await requireGazetteAdmin(req);return gazetteJson({ok:true,sql:GAZETTE_INSTALL_SQL});}catch(e){return gazetteError(e);}}
