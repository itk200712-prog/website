import type { BusinessUnit } from '@/lib/types';

/** Owner-requested brand spelling, presentation only. Never mutates stored rows,
 * names, contacts, filenames, English copy, URLs or unrelated business units. */
export function withBusinessSinhalaCopy(business: BusinessUnit): BusinessUnit {
  if (!['maliban-biscuits', 'maliban-kiri'].includes(business.slug)) return business;
  const brand = (text: string) => text?.replace(/මාලිබන්/g, 'මැලිබන්');
  return {
    ...business,
    name_si: brand(business.name_si),
    tagline_si: brand(business.tagline_si),
    desc_si: brand(business.desc_si),
    services: business.services.map(service => ({
      ...service,
      title_si: brand(service.title_si),
      desc_si: brand(service.desc_si),
      features_si: service.features_si.map(brand),
    })),
  };
}
