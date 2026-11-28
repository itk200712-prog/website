// Shared deterministic schedule answers: live officer availability is never invented by an LLM.
import { getLiveChatHoursStatus,liveChatHoursText,nextLiveChatOpenPhrase,normalizeSinhalaText } from './chatbot';
const TARGET=/(officer|office|offis|ofis|opis|agent|staff|human|live\s*chat|niladari|niladhari|karyala|කාර්යාල|නිලධාරි|නිලදාරි|ඔෆිස්|සජීවී|ලයිව්)/i;
const TIME=/(\d{1,2}[.:]\d{2}|hours?|time|open|clos|available|availability|after|before|weekend|saturday|sunday|monday|friday|today|tomorrow|now|passe|pasu|kalin|dan|ahakida|puluwan|puluv|welaw|dawase|senasurada|irida|සෙනසුරාදා|ඉරිදා|අද|හෙට|දැන්|වේලා|වෙලා|කීයට|පස්සෙ|පස්සේ|පසු|කලින්|පුළුවන්|පුලුවන්|හැකි|විවෘත|වසා|වහන)/i;
export function isOfficerAvailabilityQuestion(raw:string):boolean{return TARGET.test(raw)&&TIME.test(raw)&&!/(phone number|contact number|දුරකථන අංක|දුරකතන අංක)/i.test(raw);}
const DAYS=[['sunday','irida','ඉරිදා'],['monday','sanduda','සඳුදා'],['tuesday','angaharuwada','අඟහරුවාදා'],['wednesday','badada','බදාදා'],['thursday','brahaspathinda','බ්‍රහස්පතින්දා'],['friday','sikurada','සිකුරාදා'],['saturday','senasurada','සෙනසුරාදා']];
const EN=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];const SI=['ඉරිදා','සඳුදා','අඟහරුවාදා','බදාදා','බ්‍රහස්පතින්දා','සිකුරාදා','සෙනසුරාදා'];
/** Short temporal follow-ups retain only the previous day, never a fabricated answer. */
export function officerAvailabilityFollowUp(raw:string,previous?:string):string|null{
 if(isOfficerAvailabilityQuestion(raw))return raw;
 if(!previous||raw.length>140||!/(\d{1,2}[.:]\d{2}|^(now|tomorrow|then|what about|dan|heta|ehenam|ethakota|දැන්|හෙට|එතකොට))/i.test(raw.trim())||/(weather|fuel|loan|news|කාලගුණ|ඉන්ධන|ණය)/i.test(raw))return null;
 const hasDay=DAYS.some(names=>names.some(day=>raw.toLowerCase().includes(day)));
 const day=hasDay?'':DAYS.flat().find(day=>previous.toLowerCase().includes(day))??'';
 return `officer contact ${raw} ${day}`.trim();
}
export function officerAvailabilityAnswer(raw:string,si:boolean,now=new Date()){
 const q=normalizeSinhalaText(raw).toLowerCase(),current=getLiveChatHoursStatus(now);
 const namedDay=DAYS.findIndex(names=>names.some(day=>q.includes(day)));let weekday=namedDay;if(weekday<0)weekday=/(tomorrow|heta|හෙට)/.test(q)?(current.weekday+1)%7:current.weekday;
 const matches=[...q.matchAll(/\b(\d{1,2})[.:](\d{2})/g)];const match=matches.at(-1);let minutes=current.minutes;
 if(match){let h=Number(match[1]),m=Number(match[2]);if(h>23||m>59)return {open:false,title:si?'🕘 වේලාව නැවත සඳහන් කරන්න':'🕘 Please clarify the time',text:si?'වලංගු වේලාවක් පෙ.ව. හෝ ප.ව. සමඟ දෙන්න. උදා: සෙනසුරාදා ප.ව. 1.40.':'Please give a valid time with AM or PM, for example Saturday 1:40 PM.'};
  if(h<12&&(/((?:^|[^a-z])p\.?\s*m\.?(?:[^a-z]|$)|ප[.]?\s*ව|hawasa|dawal|afternoon|evening)/.test(q)||(!/((?:^|[^a-z])a\.?\s*m\.?(?:[^a-z]|$)|පෙ[.]?\s*ව|ud[eae]|morning)/.test(q)&&h>=1&&h<=7)))h+=12;
  if(h===12&&/((?:^|[^a-z])a\.?\s*m\.?(?:[^a-z]|$)|පෙ[.]?\s*ව|midnight)/.test(q))h=0;minutes=h*60+m;
 }
 if(match&&/(before|kalin|කලින්|පෙර)/.test(q))minutes=Math.max(0,minutes-1);
 const closes=weekday===6?13*60+30:17*60+30;const open=weekday!==0&&minutes>=510&&minutes<closes;
 const specific=!!match||weekday!==current.weekday;
 const when=`${si?SI[weekday]:EN[weekday]} ${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')} (ශ්‍රී ලංකා / Sri Lanka)`;
 const dayOnly=namedDay>=0&&!match;
 const title=dayOnly?(si?`🕘 ${SI[weekday]} නිලධාරි සේවා වේලාවන්`:`🕘 ${EN[weekday]} officer service hours`):si?(open?'🕘 නිලධාරි සේවා වේලාව තුළයි':'🕘 මෙම වේලාවේ නිලධාරි සේවය වසා ඇත'):(open?'🕘 Within scheduled officer hours':'🕘 Outside officer service hours');
 const direct=dayOnly?(weekday===0?(si?'ඉරිදා නිලධාරි සේවය වසා ඇත.':'Officer service is closed on Sunday.'):(si?`${SI[weekday]} පෙ.ව. 8.30 සිට ${weekday===6?'ප.ව. 1.30':'ප.ව. 5.30'} දක්වා සේවය පවතී. වසා දැමෙන වේලාවේ සිට නව සම්බන්ධතා ලබාගත නොහැක.`:`${EN[weekday]} service hours are 8:30 AM to ${weekday===6?'1:30 PM':'5:30 PM'}. New officer connections are unavailable from closing time.`)):si?(open?`${specific?when+' — ':''}මෙය නිලධාරි සේවා වේලාව තුළයි. එහෙත් නිලධාරියෙකු ඒ මොහොතේ සිටින බව හෝ වහාම ඇමතුමක් ලැබෙන බව සහතික කළ නොහැක.`:`${specific?when+' — ':''}මෙම වේලාවේ Live Chat හරහා අලුත් නිලධාරි සම්බන්ධතාවක් ලබාගත නොහැක. සෙනසුරාදා ප.ව. 1.30 සිට සේවය වසා ඇත.`):(open?`${specific?when+' — ':''}This is within scheduled officer hours, but an available officer or immediate callback is not guaranteed.`:`${specific?when+' — ':''}A new live officer connection is unavailable at this time. Saturday service closes at 1:30 PM.`);
 const next=si?`දැන් ${current.open?'සේවා වේලාව තුළයි.':`වසා ඇත. ඊළඟට ${nextLiveChatOpenPhrase(true,now)} නැවත ඉල්ලන්න.`}`:`Right now: ${current.open?'within scheduled hours.':`closed. Please try again ${nextLiveChatOpenPhrase(false,now)}.`}`;
 return {open,title,text:[direct,si?'නිලධාරි සේවා වේලාවන් (ශ්‍රී ලංකා වේලාව):':'Officer service hours (Sri Lanka time):',liveChatHoursText(si),next,si?'Baymax සහ “පණිවිඩය” සේවය ඕනෑම වේලාවක භාවිත කළ හැක. රජයේ නිවාඩු/හදිසි වසා දැමීම් මෙහි ස්වයංක්‍රීයව තහවුරු නොකෙරේ.':'Baymax and the Message tab remain available at any time. Public holidays and exceptional closures are not automatically verified here.'].join('\n\n')};
}
