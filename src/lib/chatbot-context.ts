// Ephemeral conversation choices. Never re-search a number or treat it as a member ID.
import { cleanText } from './chatbot';
export type KnowledgeChoices={ids:string[];labels:string[];si:boolean};
export function choiceNumber(raw:string):number|null{
 const q=cleanText(raw.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-0xff10)));
 const match=q.match(/^(?:(?:option|number|no|අංක|තේරීම)\s*)?(\d{1,2})(?:st|nd|rd|th|වෙනි|වන)?$/);
 if(match)return Number(match[1]);
 const words=['one','two','three','four','five','first','second','third','fourth','fifth','පළමු','දෙවන','තුන්වන','හතරවන','පස්වන'];
 const i=words.indexOf(q);return i<0?null:i%5+1;
}
export function resolveKnowledgeChoice(raw:string,pending:KnowledgeChoices):{kind:'selected';id:string;si:boolean}|{kind:'invalid'}|{kind:'new-question'}{
 const number=choiceNumber(raw);
 if(number!==null)return number>=1&&number<=pending.ids.length?{kind:'selected',id:pending.ids[number-1],si:pending.si}:{kind:'invalid'};
 const label=pending.labels.findIndex(v=>cleanText(v)===cleanText(raw));
 return label>=0?{kind:'selected',id:pending.ids[label],si:pending.si}:{kind:'new-question'};
}
export function officerConfirmationChoice(raw:string):'yes'|'no'|null{
 const n=choiceNumber(raw),q=cleanText(raw);
 if(n===1||/^(yes|yes please|ඔව්|ඔවු|ow|owu|hari|හා|හරි)$/.test(q))return 'yes';
 if(n===2||/^(no|no thanks|not now|නෑ|නැහැ|එපා|epa|na|naha|pas se|passe)$/.test(q))return 'no';
 return null;
}
