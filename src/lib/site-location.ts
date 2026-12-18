// One verified head-office location shared by site icons, chatbot and emails.
import { cleanText } from './chatbot';
import { SITE } from './seed';

export function isSocietyLocationQuestion(raw: string): boolean {
  const q = cleanText(raw);
  if (/(?:email|e mail|ඊමේල්|විද්‍යුත් තැපැල්)/.test(q)) return false;
  // Do not send a named business/branch question to the head-office map.
  if (/(?:branch|ශාඛා|shakha|shaka|rural bank|ග්‍රාමීය බැංකු|hemas|maliban|හෙමාස්|මාලිබන්|මැලිබන්)/i.test(q) && !/(?:head office|ප්‍රධාන කාර්යාල)/.test(q)) return false;
  if (/^(?:(?:google )?maps?(?: link)?|location|address|directions|ලිපිනය|සිතියම|ලොකේෂන්|ලොකේශන්|මැප්)(?: එක| eka)?(?: දෙන්න| කියන්න| denna| kiyanna| please)?$/.test(q)) return true;
  if (/^where (?:are you|is your office)(?: located)?$/.test(q)) return true;
  const place = /(?:සම[ුූ]පකාර|සමිති|සමිතිය|කාර්යාල|පඬුවස්නුවර|panduwasnuwara|mpcs|co[ -]?op|society|samupakar|samoopakar|samithi|samiti|karyala|office|ඔයාලා|ඔයාලගේ|ඔබලා|oyala|oyalage)/.test(q);
  const location = /(?:කොහෙ|කොහේ|කොතන|කොතැන|පිහිට|ලිපින|සිතියම|ලොකේ[ෂශ]න්|යන්නෙ කොහොම|යන්නේ කොහොම|where|location|address|maps?|directions?|kohe|kothana|lipinaya|yanna)/.test(q);
  return place && location;
}

export function societyLocationAnswer(si: boolean) {
  return {
    title: si ? '📍 ප්‍රධාන කාර්යාලයේ පිහිටීම' : '📍 Head office location',
    text: si
      ? `${SITE.short_si}\n${SITE.address_si}\n\nමාර්ගය බැලීමට පහත Google Map Link එක ඔබන්න.`
      : `${SITE.short_en}\n${SITE.address_en}\n\nOpen Google Map Link below for directions.`,
    link: { href: SITE.map_url, label: 'Google Map Link' },
  };
}
