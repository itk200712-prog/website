// Curated Sinhala/Singlish conversation examples, not automatic learning from
// visitor messages. These helpers never change public facts or persist input.
import { cleanText } from './chatbot';

/** Keep the actual question when a visitor greets/thanks us in the same turn. */
export function conversationQuestion(raw: string): string {
  let text = raw.trim();
  const prefix = /^(?:good morning|good afternoon|good evening|සුබ උදෑසනක්|සුබ දවසක්|සුබ සන්ධ්‍යාවක්|hi+|hey+|hello|hellow|helo|ayubowan|aayubowan|ආයුබෝවන්|හායි|හයි|හෙලෝ|thanks|thank you|sthuthi|stuthi|ස්තූතියි|ස්තුතියි)(?:\s+baymax)?[\s,!.:;\-–—]+/iu;
  for (let i = 0; i < 3; i++) {
    const rest = text.replace(prefix, '').trim();
    if (!rest || rest === text) break;
    text = rest;
  }
  return text;
}

/** Does this turn need an earlier referent rather than a global site search? */
export function needsKnowledgeContext(raw: string): boolean {
  const q = cleanText(conversationQuestion(raw));
  const kind = knowledgeFollowUp(q);
  return kind !== null && (kind === 'details' || kind === 'language' || /^(?:එයා|ඒක|එහි|එතන|ඒ ගැන|ඒ අයගේ|ඒ ශාඛාව|ඒ අංශය|එය |eyage|eyagey|eke |eeke |eeka |eka |ethana|its |their |his |her |that |where is |where are )/.test(q));
}

export type KnowledgeFollowUp = 'details' | 'phone' | 'services' | 'location' | 'language';
/** Narrow full-turn forms only: a new named entity must not inherit old context. */
export function knowledgeFollowUp(raw: string): KnowledgeFollowUp | null {
  const q = cleanText(conversationQuestion(raw));
  if (/^(?:තව|වැඩි|වැඩිපුර|තවත්|සම්පූර්ණ)(?: විස්තර)?(?: දෙන්න| කියන්න| ඕනේ| ඕන)?$|^(?:ඒ ගැන|ඒක ගැන|එයා ගැන|ඒකේ විස්තර|එහි විස්තර)(?: කියන්න| දෙන්න)?$|^(?:thawa|tawa|wadi)(?: wisthara| visthara| details)?(?: kiyanna| denna)?$|^(?:tell me more|more|more details|explain more|details|කෙටියෙන්|කෙටියෙන් කියන්න|shorter|make it shorter)$/.test(q)) return 'details';
  if (/^(?:(?:එයාගේ|එයාගෙ|ඒකේ|ඒකෙ|එහි|එතන|ඒ අයගේ|eyage|eyagey|eke|eeke|ethana|its|their|his|her|that|the) )?(?:phone(?: number)?|contact number|telephone(?: number)?|number|නම්බර්(?: එක)?|නොම්බර(?:ය| එක)?|අංකය|දුරකථන අංකය|දුරකතන අංකය|දුරකථනය|nambare|nombare|number eka)(?: මොකක්ද| කීයද| දෙන්න| කියන්න| kiyanna| denna| mokakda)?$/.test(q)) return 'phone';
  if (/^(?:(?:ඒකේ|ඒකෙ|එහි|එතන|eke|eeke|ethana|its|their|the) )?(?:සේවා|සේවාවන්|sewa|sewawan|services)(?: මොනවාද| මොනවද| කියන්න| විස්තර| monawada| monada| details)?$/.test(q)) return 'services';
  if (/^(?:ඒක|එය|එතන|එයා|ඒ ශාඛාව|ඒ අංශය)(?: තියෙන්නේ| තියෙන්නෙ| ඉන්නේ)? (?:කොහෙද|කොහේද)$|^(?:ඒකේ|එහි|එතන|eke|eeke|ethana|its|their) (?:ලිපිනය|address|location)(?: කියන්න| මොකක්ද| kiyanna)?$|^(?:where is (?:it|that|he|she)|where are they|eeka koheda|eka koheda|ethana koheda)$/.test(q)) return 'location';
  if (/^(?:ඉංග්රීසියෙන්(?: කියන්න| දෙන්න)?|ඉංග්රිසියෙන්(?: කියන්න| දෙන්න)?|english walin(?: kiyanna| denna)?|english වලින්(?: කියන්න| දෙන්න)?|please reply in sinhala|reply in sinhala|සිංහලෙන්(?: කියන්න| දෙන්න| පැහැදිලි කරන්න)?|sinhala(?: please| kiyanna)?|sinhalen(?: kiyanna| denna)?|in sinhala|english please|in english|reply in english|answer in english)$/.test(q)) return 'language';
  return null;
}

/** Reviewed question examples point at existing, verified answers. Adding an
 * example never embeds account data, changes an answer or grants permission. */
export const SINHALA_QUESTION_EXAMPLES: Readonly<Record<string, readonly string[]>> = {
  'society-location': [
    'සමුපකාරෙ කොහෙද තියෙන්නේ', 'සමූපකාරය කොහෙද තියෙන්නේ', 'සමිතියේ ලිපිනය මොකක්ද',
    'samupakare koheda thiyenne', 'samithiye lipinaya kiyanna',
    'ප්‍රධාන කාර්යාලයට යන්නේ කොහොමද', 'සමූපකාරයේ Google Map එක දෙන්න', 'samithiyata yanna para kiyanna',
  ],
  'account-help': [
    'මට වෙබ් ගිණුමක් හදාගන්න ඕන', 'ගිණුමට ඇතුල් වෙන්න බැහැ',
    'පාස්වර්ඩ් එක අමතකයි', 'මුරපදේ අමතක වෙලා', 'password eka amathakai',
    'mage password eka amathaka una', 'login wenna ba', 'sign in wenna bari ai',
    'register wenne kohomada', 'ginumak hadaganne kohomada',
    'account ekak hadanna ona', 'register wenna email eka aniwaryada',
    'password reset karaganne kohomada', 'NIC eken login wenne kohomada', 'අලුත් ගිණුමක් හදාගන්නේ කොහොමද',
    'register wenakota area eka thoranne kohomada', 'දුරකථන අංකය දීලා register වෙන්න පුළුවන්ද',
    'මගේ මුරපදය වෙනස් කරන්නේ කොහොමද', 'ලියාපදිංචි වෙද්දී email එක ඕනමද',
  ],
  'gazette-access-help': [
    'ගැසට් බලන්නේ කොහොමද', 'ගැසට් එක බාගන්න බැහැ', 'ගැසට් එකට ඇතුල් වෙන්න බැහැ',
    'gazet balanne kohomada', 'gaset eka balanna ona', 'gazette download karanne kohomada',
    'gazette pdf eka download wenne na', 'request access dunna passe mokada karanne',
    'ගැසට් request එකෙන් පස්සේ කොච්චර වෙලා ඉන්න ඕනද', 'ගැසට් download button එක නැහැ',
    'gazette eka balanna login wenna onada', 'ගැසට් බලන්න email දෙන්න ඕනද', 'ගැසට් අවසරය නැවත ඉල්ලන්න ඕනද', 'gaset pdf baganna widiya kiyanna',
  ],
  'membership-apply': [
    'samajikayek wenne kohomada', 'samajikathwayata illanna ona liyakiyawili monawada',
    'සාමාජිකයෙක් වෙන්න ඕන ලියකියවිලි මොනවද', 'සාමාජික අයදුම්පත ගන්නේ කොහෙන්ද',
    'අයදුම්පතට රබර් මුද්‍රාවක් ඕනද', 'සාමාජික වෙන්න පෝරමය ගන්න තැන කියන්න', 'samajika wenna documents monawada',
    'සාමාජික ගාස්තුව කොච්චරද', 'samajika gasthuwa kiyada',
  ],
  'contact-hours': ['කාර්යාලයේ email ලිපිනය දෙන්න', 'කාර්යාලයේ වැඩ කරන වේලාවන්', 'office eke phone number eka kiyanna'],
  'society-about': ['සමිතිය ආරම්භ කළේ කවදාද', 'samithiye ithihasaya kiyanna', 'සමිතියේ ඉතිහාසය දැනගන්න ඕන'],
  'vision-mission': ['සමිතියේ දැක්ම සහ මෙහෙවර', 'samithiye dekma mehewara'],
  'rural-bank-branches': ['ග්‍රාමීය බැංකු ශාඛා ලැයිස්තුව', 'gramiya banku shakha keeyak thiyenawada', 'බැංකු ශාඛාවල විස්තර දෙන්න'],
  'biz-services:rural-bank': ['ග්‍රාමීය බැංකුවෙන් ලබාදෙන සේවා', 'gramiya bankuwe sewa tika kiyanna', 'බැංකුවේ ඉතුරුම් සහ ණය සේවා'],
  'biz:consumer': ['consumer section eka gana kiyanna', 'පාරිභෝගික අංශයේ විස්තර'],
  'service:consumer:1': ['තොග බඩු ගන්න ඕන'],
  'biz:transport': ['ප්‍රවාහන අංශයේ විස්තර කියන්න'],
  'service:transport:4': ['wahanayak kuliyata ganna ona', 'වාහන කුලියට ගන්න පුළුවන්ද'],
  'biz:fertilizer': ['පොහොර අංශය ගැන කියන්න', 'pohora ganna ona'],
  'biz:insurance': ['රක්ෂණ සේවාව ගැන කියන්න', 'rakshana sewa gana kiyanna'],
  'business-list': ['ව්‍යාපාරික අංශ මොනවාද', 'samithiye wyapara ansha monawada'],
  'f28-help': ['f28 kiyanne mokakda', 'F28 කියන්නේ මොකක්ද'],
  'membership-benefits': ['samajikathwayen labena prathilaba', 'සාමාජික වට්ටම් ගැන කියන්න', 'samajika unama labena wasi monawada', 'සාමාජික වුණාම ලැබෙන වාසි මොනවද'],
  'member-voter-lists': [
    'මගේ නම ලේඛනයේ තියෙනවද බලන්නේ කොහොමද', 'සාමාජික අංකය හොයාගන්නේ කොහොමද',
    'samajika ankaya hoyanne kohomada', 'chanda list eka balanne kohomada',
  ],
  'privacy-summary': ['මගේ පෞද්ගලික දත්ත ආරක්ෂිතද', 'mage data arakshithada'],
  'baymax-capabilities': ['ඔයාට කරන්න පුළුවන් දේවල් මොනවද', 'oyata monawada karanna puluwan'],
};
