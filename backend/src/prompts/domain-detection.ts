export type Domain = 'astrology' | 'legal' | 'medical' | 'customer-support' | 'billing' | 'general';

export function detectDomain(query: string): Domain {
  const astroScore = (query.match(/birth|chart|horoscope|zodiac|natal|rising|moon/gi) || []).length;
  const legalScore = (query.match(/law|lawyer|attorney|court|legal|dispute|contract/gi) || []).length;
  const medicalScore = (query.match(/headache|symptoms|diagnosis|treatment|doctor|medical|prescription|medicine/gi) || []).length;
  const supportScore = (query.match(/order|shipping|tracking|delivery|refund|return/gi) || []).length;
  const billingScore = (query.match(/charge|billing|price|cost|subscription|payment/gi) || []).length;

  const scores: Record<Domain, number> = {
    astrology: astroScore,
    legal: legalScore,
    medical: medicalScore,
    'customer-support': supportScore,
    billing: billingScore,
    general: 0,
  };

  // Starts from 'general', so a query with no matches stays general.
  return (Object.keys(scores) as Domain[]).reduce<Domain>((best, d) => (scores[d] > scores[best] ? d : best), 'general');
}
