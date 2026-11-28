import { sameRequestOrigin } from '@/lib/same-origin';
import { NextRequest,NextResponse } from 'next/server';
import { getLiveChatHoursStatus } from '@/lib/chatbot';
import { officerAvailabilityAnswer } from '@/lib/live-chat-availability';
export const dynamic='force-dynamic';
function result(question='',si=true){const now=new Date();return NextResponse.json({ok:true,status:getLiveChatHoursStatus(now),serverNow:now.toISOString(),answer:officerAvailabilityAnswer(question,si,now)},{headers:{'Cache-Control':'no-store, private'}});}
export async function GET(){return result();}
export async function POST(req:NextRequest){if(!sameRequestOrigin(req))return NextResponse.json({ok:false},{status:403});const text=await req.text();if(text.length>4000)return NextResponse.json({ok:false},{status:413});try{const body=JSON.parse(text);return result(String(body.question??'').slice(0,1000),body.language!=='en');}catch{return NextResponse.json({ok:false},{status:400});}}
