// Safe presentation only: recipients, delivery retries and authorization stay
// in the existing SMTP/outbox layers. Never accept arbitrary client HTML.
export type MailAppearance = 'notification' | 'gazette-approved' | 'gazette-requested' | 'backup' | 'membership' | 'livechat' | 'message' | 'inquiry' | 'business';
const MAIL_THEMES: Record<MailAppearance, {label: string; accent: string; alt: string}> = {
  notification: {label: 'WEBSITE NOTIFICATION · වෙබ් දැනුම්දීම', accent: '#4f46e5', alt: 'Website notification — envelope and document'},
  'gazette-approved': {label: 'GAZETTE LIBRARY', accent: '#047857', alt: 'Approved — green check-mark seal'},
  'gazette-requested': {label: 'GAZETTE LIBRARY', accent: '#4f46e5', alt: 'Gazette notification — envelope and document'},
  backup: {label: 'BACKUP REPORT · උපස්ථ වාර්තාව', accent: '#0369a1', alt: 'Backup report notification — envelope and document'},
  membership: {label: 'MEMBERSHIP APPLICATION · සාමාජික අයදුම්පත', accent: '#4338ca', alt: 'New membership application — envelope and document'},
  livechat: {label: 'LIVE CHAT & CALLBACK · සජීවී චැට් / ඇමතුම් ඉල්ලීම', accent: '#0f766e', alt: 'Live chat or callback request — envelope and document'},
  message: {label: 'WEBSITE MESSAGE · වෙබ් පණිවිඩය', accent: '#7e22ce', alt: 'Website message — envelope and document'},
  inquiry: {label: 'CONTACT INQUIRY · සම්බන්ධතා විමසුම', accent: '#1d4ed8', alt: 'Contact inquiry — envelope and document'},
  business: {label: 'BUSINESS INQUIRY · ව්‍යාපාරික අංශ විමසුම', accent: '#b45309', alt: 'Business division inquiry — envelope and document'},
};
/** Presentation follows the validated route, never words in visitor text.
 * Unknown/admin ad-hoc mail still gets the illustrated default design. */
export function mailAppearanceForRoute(route: string): MailAppearance {
  switch (route) {
    case 'backup': case 'membership': case 'livechat': case 'message': case 'inquiry': case 'business': return route;
    case 'gazette': return 'gazette-requested';
    default: return 'notification';
  }
}
export const MAIL_ART_CID = 'mpcs-notification-art@website';
const GAZETTES_URL = 'https://website-blond-eta-94.vercel.app/gazettes';
export function escapeMailHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
}
function richText(raw: string): string {
  return raw.split(/(https?:\/\/[^\s<>]+)/g).map(part => {
    if (!/^https?:\/\//.test(part)) return escapeMailHtml(part).replace(/\r?\n/g, '<br>');
    const url = part.replace(/[),.;!?]+$/, '');
    return `<a href="${escapeMailHtml(url)}" style="color:#4f46e5;text-decoration:underline;word-break:break-all;">${escapeMailHtml(url)}</a>${escapeMailHtml(part.slice(url.length))}`;
  }).join('');
}
export function buildProfessionalMail(subject: string, text: string, appearance: MailAppearance = 'notification') {
  const approved = appearance === 'gazette-approved';
  const gazette = approved || appearance === 'gazette-requested';
  const theme = MAIL_THEMES[appearance] ?? MAIL_THEMES.notification;
  const accent = theme.accent;
  const artwork = approved ? 'mail-approved.png' : 'mail-notification.png';
  const alt = theme.alt;
  const sections = text.split(/\r?\n\s*\r?\n/).filter(Boolean).map(p => `<p style="margin:0 0 18px;font-size:15px;line-height:1.9;overflow-wrap:anywhere;">${richText(p)}</p>`).join('');
  const html = `<!doctype html><html lang="si"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeMailHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;color:#1e293b;font-family:Arial,'Noto Sans Sinhala',sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;overflow:hidden;">
<tr><td style="padding:24px 28px;border-top:5px solid ${accent};"><div style="font-size:12px;font-weight:bold;letter-spacing:1.3px;color:${accent};">PANDUWASNUWARA NEW MPCS LTD</div><div style="margin-top:8px;font-size:12px;line-height:1.8;color:#64748b;">සී/ස පඬුවස්නුවර නව විවිධ සේවා සමූපකාර සමිතිය</div></td></tr>
<tr><td style="padding:0 24px;"><img src="cid:${MAIL_ART_CID}" alt="${alt}" width="552" style="display:block;width:100%;max-width:552px;height:auto;border:0;border-radius:14px;"></td></tr>
<tr><td style="padding:28px;"><div style="font-size:11px;letter-spacing:1.8px;font-weight:bold;color:${accent};margin-bottom:12px;">${theme.label}</div><h1 style="margin:0 0 24px;font-size:23px;line-height:1.6;color:#0f172a;">${escapeMailHtml(subject)}</h1>${sections}
${gazette ? `<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="${accent}" style="border-radius:10px;"><a href="${GAZETTES_URL}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">ගැසට් බලන්න · Open Gazette Library →</a></td></tr></table>` : ''}</td></tr>
<tr><td style="padding:20px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.8;color:#64748b;">වෙබ් අඩවියෙන් යවන ස්වයංක්‍රීය දැනුම්දීමකි.<br>Automated website notification · Please keep this message for your records.<br><span style="color:#94a3b8;">Panduwasnuwara New Multi Purpose Co-Operative Society LTD</span></td></tr>
</table></td></tr></table></body></html>`;
  return {html, artwork, alt} as const;
}

export function gazetteMailContent(job: {id: string; email: string; event: 'requested' | 'approved'; audience: 'user' | 'admin'}) {
  const approved = job.event === 'approved';
  return {
    subject: approved ? 'Gazette library / ගැසට් පුස්තකාලය' : 'Gazette access requested / ගැසට් ප්‍රවේශ ඉල්ලීම',
    text: [
      !approved ? 'ගැසට් ප්‍රවේශ ඉල්ලීම ලැබුණි. අවම තත්පර 60කට පසු ස්වයංක්‍රීයව අනුමත වේ. / Request received. Access becomes available after at least 60 seconds.' : '',
      job.audience === 'admin' ? `Requester notification email: ${job.email}` : '',
      `Reference: ${job.id.split(':')[0]}`,
      GAZETTES_URL,
      approved ? 'ප්‍රවේශය admin විසින් අවලංගු කළ හැක. / Access remains subject to administrator revocation.' : 'මෙම email එක ප්‍රවේශ අවසරයක් නොවේ. / This email is not an access credential.',
    ].filter(Boolean).join('\n\n'),
    appearance: approved ? 'gazette-approved' as const : 'gazette-requested' as const,
  };
}
