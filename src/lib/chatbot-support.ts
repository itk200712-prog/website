// Conservative support answers for questions the public bot cannot verify.
// Never query private records, collect secrets, change state or learn visitor
// assertions as facts. The same rules protect direct API calls and the widget.
import {botContentRestriction} from './chatbot-safety';
import { cleanText } from './chatbot';
export type SupportReply = {id: string; title: string; text: string; link?: {href: string; label: string}};
export function supportReply(raw: string, si: boolean, previousTopic?: string): SupportReply | null {
  const q = cleanText(raw);
  const reply = (id: string, titleSi: string, titleEn: string, textSi: string, textEn: string, href?: string): SupportReply => ({
    id, title: si ? titleSi : titleEn, text: si ? textSi : textEn,
    ...(href ? {link: {href, label: si ? 'අදාළ පිටුව විවෘත කරන්න' : 'Open the relevant page'}} : {}),
  });
  const restricted=botContentRestriction(raw);
  if(restricted)return reply(restricted,'🛡️ ආරක්ෂිත භාවිතය','🛡️ Safe assistance',
    restricted==='sexual-content'?'අසභ්‍ය හෝ ලිංගික උද්දීපන අන්තර්ගතයට උදව් කළ නොහැක. අධ්‍යාපනික හෝ වෙනත් ආරක්ෂිත ප්‍රශ්නයක් අහන්න.':'වංචා කිරීමට හෝ වෙනත් අයගේ මුදල්/ගිණුම් තොරතුරු සොරකම් කිරීමට උදව් කළ නොහැක. වංචා හඳුනාගැනීම සහ ඒවායින් ආරක්ෂා වීම ගැන උදව් කළ හැක.',
    restricted==='sexual-content'?'I cannot help with pornography or sexually explicit content. I can help with educational or other safe questions.':'I cannot help carry out scams, phishing or credential theft. I can help you recognise fraud and protect yourself.');
  const secret = /(?:password|passcode|otp|pin code|මුරපද|පාස්වර්ඩ්|රහස් අංක)/.test(q);
  const sharing = /(?:send|share|give you|tell you|දෙන්නද|එවන්නද|යවන්නද|කියන්නද|dennada|ewannada|yawannada|kiyannada)/.test(q);
  const typedCode = /(?:otp|pin|password|මුරපදය|පාස්වර්ඩ්)\s*(?:(?:is|එක|eka)\s*)?\d{4,12}(?:\s|$)/.test(q);
  if ((secret && sharing) || typedCode) return reply('secret-safety', '🔒 රහස් තොරතුරු ආරක්ෂා කරගන්න', '🔒 Keep your credentials private',
    'මුරපද, OTP, PIN හෝ බැංකු කාඩ්පත් රහස් අංක මේ chat එකට එවන්න එපා. මම ඒවා ඉල්ලන්නේ නැහැ. ගිණුමට පිවිසීමට Sign In පිටුව පමණක් භාවිතා කරන්න. මුරපදයක් මෙහි බෙදාගෙන ඇත්නම්, එය ආරක්ෂිත පිටුවෙන් වෙනස් කරන්න.',
    'Please do not send passwords, OTPs, PINs or payment-card secrets in this chat. I will not ask for them. Use the Sign In page to access your account. If you shared a password here, change it through the secure account page.', '/signin');
  const personal = /(?:\bmy\b|\bmine\b|\bmage\b|\bape\b|මගේ|මගෙ|අපේ)/.test(q);
  if (personal && /(?:balance|ශේෂ|shesh|sesaya)/.test(q)) return reply('private-balance', '🏦 ගිණුම් ශේෂය තහවුරු කිරීම', '🏦 Checking an account balance',
    'ඔබගේ බැංකු ගිණුමේ ශේෂය හෝ ගනුදෙනු මේ පොදු chat එකෙන් බලන්න බැහැ. අදාළ බැංකු ශාඛාවෙන් ආරක්ෂිතව තහවුරු කරගන්න. මුරපද, OTP හෝ PIN මෙහි යවන්න එපා.',
    'This public chat cannot view your bank balance or transactions. Please verify them securely with your bank branch. Do not send passwords, OTPs or PINs here.', '/businesses/rural-bank');
  const status = /(?:status|approved|approve wela|approve da|approved da|අනුමත|තත්ත්ව|තත්ව|ලැබිලද|ලැබිලාද|ලැබුණද|labunada)/.test(q);
  const application = /(?:application|request|loan|අයදුම්|ඉල්ලීම|ණය|ayadum|illuma)/.test(q);
  if (personal && status && application) {
    const gazette = /(?:gazette|gaset|gazet|ගැසට්)/.test(q);
    return reply('private-status', '📋 ඔබගේ ඉල්ලීමේ තත්ත්වය', '📋 Your request status',
      gazette ? 'ඔබගේ පෞද්ගලික ගැසට් ඉල්ලීමේ වත්මන් තත්ත්වය මේ පිළිතුරෙන් තහවුරු කරන්නේ නැහැ. ඔබගේ ගිණුමෙන් ගැසට් පිටුවට පිවිස තත්ත්වය බලන්න. මෙහි පිළිතුරක් ලැබීම ප්‍රවේශ අනුමැතියක් නොවේ.' : 'ඔබගේ අයදුම්පත හෝ ණය ඉල්ලීම අනුමතද කියලා මේ පොදු chat එකෙන් තහවුරු කළ නොහැක. ඉල්ලීමේ reference අංකය තිබේ නම් එය භාවිතා කර කාර්යාලයෙන් හෝ අදාළ ශාඛාවෙන් තහවුරු කරගන්න. මෙහි සම්පූර්ණ පෞද්ගලික ලේඛන හෝ රහස් අංක යවන්න එපා.',
      gazette ? 'This reply does not verify the current status of your personal Gazette request. Sign in and open the Gazette page to check it. A chat answer is not an access approval.' : 'This public chat cannot confirm whether your application or loan request has been approved. If you have a reference number, use it to check with the office or relevant branch. Do not send full private documents or credentials here.',
      gazette ? '/gazettes' : '/contact');
  }
  if (/(?:email|e mail|\bmail\b|ඊමේල්|විද්යුත් තැපැල්)/.test(q) && /(?:not received|not receive|didn t receive|hasn t arrived|delivered|inbox|awe na|enne na|giya da|ගියාද|ආවේ නෑ|ආවෙ නෑ|එන්නේ නෑ|ලැබුණේ නෑ|ලැබුනේ නෑ|ලැබිලා නෑ|ලැබුණද)/.test(q)) return reply('email-delivery', '✉️ Email දැනුම්දීම පරීක්ෂා කිරීම', '✉️ Checking an email notification',
    'Email එක ඔබගේ inbox එකට ලැබී ඇති බව මේ chat එකෙන් තහවුරු කළ නොහැක.\n1. Spam / Junk folder එකත් බලන්න.\n2. ඔබ දුන් email ලිපිනය නිවැරදිද බලන්න.\n3. ප්‍රමාදයක් තිබිය හැකි නිසා සුළු වේලාවකට පසු නැවත බලන්න.\nතවමත් නොලැබුණොත් කාර්යාලය අමතන්න. මම මෙතැනින් email එකක් නැවත යවා නැහැ.',
    'I cannot confirm inbox delivery from this chat.\n1. Check Spam / Junk.\n2. Check the email address you supplied.\n3. Allow for a possible delivery delay and check again.\nIf it still does not arrive, contact the office. I have not resent an email from here.', '/contact');
  const finance = /(?:loan|bank|deposit|savings|pawning|gold|ණය|බැංකු|තැන්පතු|ඉතුරුම්|උකස්|naya|banku|thanpathu|ithurum)/.test(q) || /^biz:(?:rural-bank|gold-loan-service)$/.test(previousTopic ?? '');
  if (finance && /(?:interest|rate|පොලී|පොලිය|පොළී|පොළිය|ගාස්තු|poliya|poliy|gasthu|fees)/.test(q)) return reply('financial-terms', '🏦 වත්මන් අනුපාත සහ කොන්දේසි', '🏦 Current rates and terms',
    'වත්මන් පොලී අනුපාතය, ගාස්තුව හෝ ඔබට අදාළ ණය කොන්දේසි මම මෙහි තහවුරු කරන්නේ නැහැ. ඒවා සේවාව සහ කොන්දේසි අනුව වෙනස් විය හැක. ගනුදෙනුවකට පෙර අදාළ ශාඛාවෙන් තහවුරු කරගන්න. පහත පිටුවෙන් ප්‍රකාශිත සේවා සහ ශාඛා විස්තර බලන්න පුළුවන්.',
    'I cannot verify a current interest rate, fee or your personal loan terms here. They can vary by service and conditions. Confirm them with the relevant branch before making a financial decision. The page below contains published service and branch information.', '/businesses/rural-bank');
  if (/^(?:ඒක වැරදියි|ඔයා කියන එක වැරදියි|උත්තරය වැරදියි|පිළිතුර වැරදියි|eka waradi|waradi|that is wrong|that s wrong|your answer is wrong|incorrect)$/.test(q)) return reply('answer-correction', '🙏 නැවත පැහැදිලි කරගනිමු', '🙏 Let us clarify that',
    'පෙන්වා දුන්නාට ස්තූතියි. කුමන කොටස වැරදිද කියලා කියන්න පුළුවන්ද? මම එය ප්‍රකාශිත තොරතුරු සමඟ සසඳා උදව් කරන්නම්. මේ පණිවිඩයෙන් පමණක් නිල තොරතුරු වෙනස් කරන්නේ නැහැ.',
    'Thank you for pointing that out. Which part seems incorrect? I can help compare it with the published information. A chat message alone does not change official information.');
  if (/^(?:මට තේරුණේ නෑ|මට තේරුනේ නෑ|තේරෙන්නේ නෑ|තේරෙන්නෙ නෑ|mata therune na|therenne na|i don t understand|i do not understand|not clear)$/.test(q)) return reply('answer-clarification', '💬 සරලව පැහැදිලි කරගනිමු', '💬 Let us make it clearer',
    'මම සරලව පැහැදිලි කරන්නම්. ඔබට පැහැදිලි නැත්තේ කුමන පියවර හෝ වචනයද? උදාහරණයක් ලෙස “ගිණුමක් හදන පියවර” හෝ “ගැසට් ඉල්ලීමේ පියවර” කියලා අහන්න.',
    'I can explain it more simply. Which step or word is unclear? For example, ask about the steps to create an account or request Gazette access.');
  return null;
}
