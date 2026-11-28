/** Exact user-supplied names and order. The source list's serial numbers are NOT area IDs. */
export const REGISTRATION_AREAS = [
  'පඬුවස්නුවර',
  'හෙට්ටිපොල',
  'කුරු/කඩවලගෙදර',
  'බණ්ඩාරකොස්වත්ත',
  'මිදියාල',
  'දිවුල්වැව',
  'මදුල්ල',
  'ටැකෑව',
  'මඩඉන',
  'අකුරණ',
  'මගුලාගම මැදගම',
  'මණ්ඩාපොල',
  'රඹෑව',
  'මොරගනෙ',
  'කනෝගම',
  'තිස්සව',
  'දුනුපොත',
  'මාවීහේන',
  'හිත්තරපොල',
  'දෙමටව',
  'කිරිමැටියාව',
  'හංවැල්ල',
  'විජය උදාගම',
  'ගල්ලැහැපිටිය',
  'අඩුක්කනෙ',
  'කන්දෙ මැදගම',
  'රත්මල්ල',
  'මූණමල්දෙනිය',
  'මඩිගෙ මිදියාල',
  'මොරගොල්ල',
  'මගුලාගම',
  'ගොමුගොමුව',
  'ඇපළදෙණිය',
  'කුලි/කඩවලගෙදර',
  'නින්දවෙල',
  'මල්වානෙගෙදර',
  'කඹුරාපොල',
  'බෝධිමුල්ල',
  'බරම්පොල',
  'දහනැක්ගෙදර',
  'වීදියාවෙල',
  'ඉහල පිහිඹිය',
  'බණ්ඩාර දම්පිටිය',
  'පහල පිහිඹිය',
  'කරඳව',
  'උඩගම',
  'කටගමුව',
  'මලගනේ කුරුඳුකුඹුර',
  'කෝන්වැව',
  'කහටවිල',
  'දොරබාවිල',
  'දෙමළදොර',
] as const;
export type RegistrationArea = typeof REGISTRATION_AREAS[number];
const AREA_SET: ReadonlySet<string> = new Set(REGISTRATION_AREAS);
export function isRegistrationArea(value: unknown): value is RegistrationArea {
  return typeof value === 'string' && AREA_SET.has(value);
}
export const UNSPECIFIED_AREA = '__unspecified__';
export function filterRegisteredAccounts<T extends { full_name: string; nic: string; phone: string; area?: string | null }>(rows: T[], query: string, area: string): T[] {
  const term = query.trim().toLocaleLowerCase();
  return rows.filter(row => (!area || (area === UNSPECIFIED_AREA ? !row.area : row.area === area)) &&
    (!term || [row.full_name, row.nic, row.phone, row.area ?? ''].some(value => value.toLocaleLowerCase().includes(term))));
}
export function registrationAreaCounts(rows: { area?: string | null }[]): Map<string, number> {
  const counts = new Map<string, number>(REGISTRATION_AREAS.map(area => [area, 0]));
  counts.set(UNSPECIFIED_AREA, 0);
  for (const row of rows) { const key = row.area || UNSPECIFIED_AREA; counts.set(key, (counts.get(key) ?? 0) + 1); }
  return counts;
}
