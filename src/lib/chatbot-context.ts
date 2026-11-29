// Ephemeral conversation choices. Never re-search a number or treat it as a member ID.
import { cleanText } from './chatbot';
export type KnowledgeChoices={ids:string[];labels:string[];si:boolean};
export function choiceNumber(raw:string):number|null{
 const q=cleanText(raw.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-0xff10))).replace(/^(?:මට|mata|please)\s+/u,'').replace(/\s+(?:දෙන්න|පෙන්වන්න|denna|please)$/u,'').replace(/\s+(?:එක|eka|option)$/u,'');
 const match=q.match(/^(?:(?:option|number|no|අංක|තේරීම)\s*)?(\d{1,2})(?:st|nd|rd|th|\s*වැනි|\s*වෙනි|\s*වන)?$/);
 if(match)return Number(match[1]);
 const words=['one','two','three','four','five','first','second','third','fourth','fifth','පළමු','දෙවන','තුන්වන','හතරවන','පස්වන'];
 const i=words.indexOf(q);if(i>=0)return i%5+1;
 const local:Record<string,number>={'එක':1,'දෙක':2,'තුන':3,'හතර':4,'පහ':5,'පළවෙනි':1,'දෙවෙනි':2,'දෙවැනි':2,'තුන්වෙනි':3,'හතරවෙනි':4,'පස්වෙනි':5,palaweni:1,deweni:2,thunweni:3,hatharaweni:4,pasweni:5};
 return local[q.replace(/^(?:අංක|number|option)\s+/,'')]??null;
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
