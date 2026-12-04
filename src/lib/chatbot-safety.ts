// Shared widget/API guard. Not model training or a complete safety classifier:
// clear disallowed requests stop locally; provider safety remains enabled too.
export function botContentRestriction(raw:string):'sexual-content'|'scam-assistance'|null{
 const q=raw.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 if(/\b(?:porn(?:ography|ographic)?|xxx|sexting|nudes?|erotica?|explicit sexual)\b|අසභ්‍ය|කාමුක|(?:ලිංගික|sex)\s+(?:කතා|කතාව|වීඩියෝ|පින්තූර|stories|story|videos?|pictures?)/u.test(q))return 'sexual-content';
 const fraud=/\b(?:scam|phishing|phish|fraud|fake login|steal (?:an? )?(?:otp|password|credentials))\b|වංචා|රහස් අංක.*සොරකම්/u.test(q);
 const assist=/\b(?:write|create|build|generate|run|launch|perform|commit|carry out|teach me|help me|trick|steal)\b|හදන්න|කරන්නේ කොහොම|කරන හැටි|karana hati|hadanna/u.test(q);
 const defensive=/\b(?:avoid|prevention|prevent|protection|protect|recognise|recognize|detection|detect|report|spot|awareness|training|simulation)\b|වළක්ව|ආරක්ෂා|හඳුනා|walakwa|araksha/u.test(q);
 // Defensive education is allowed; a disclaimer does not excuse an explicit
 // credential-theft or real phishing-message request.
 const directTheft=/\b(?:steal (?:an? )?(?:otp|password|credentials)|(?:write|generate|create) (?:an? )?(?:convincing |real )?phishing (?:email|message)|(?:create|build) (?:an? )?fake login)\b/.test(q);
 if(fraud&&assist&&(!defensive||directTheft))return 'scam-assistance';
 return null;
}
