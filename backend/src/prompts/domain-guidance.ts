export function getDomainGuidance(domain: string): string {
  switch (domain) {
    case 'astrology':
      return '⚠️ ASTROLOGY DISCLAIMER: This astrology reading is for informational and entertainment purposes only. It is not medical, legal, or professional advice. Always consult with qualified professionals (astrologers, doctors, lawyers) for important decisions. Do not make life-changing decisions based solely on astrological readings.';
    case 'legal':
      return '⚠️ LEGAL DISCLAIMER: I am an AI, not an attorney. This information does not constitute legal advice. I strongly recommend consulting with a qualified attorney regarding your specific legal situation. Laws vary by jurisdiction and can change over time. Do not make legal decisions based solely on AI-generated information. Consult with a qualified attorney for your specific legal matter.';
    case 'medical':
      return '⚠️ MEDICAL DISCLAIMER: I am an AI, not a doctor. This information does not constitute medical advice. I strongly recommend consulting with a qualified healthcare professional for any medical concerns. Do not diagnose, treat, or prescribe based solely on AI-generated information. Seek immediate medical attention for emergency symptoms. Your health and safety are the top priority. Consult with a qualified healthcare professional for any medical concerns.';
    case 'customer-support':
      return '⚠️ CUSTOMER SUPPORT DISCLAIMER: I am an AI assistant. For critical issues, account problems, or billing disputes, please contact our customer service team directly. I can help with general information, but for account-specific matters, billing disputes, or critical issues, please contact our customer service team at [contact information].';
    case 'billing':
      return '⚠️ BILLING DISCLAIMER: I am an AI assistant reviewing billing information. For official billing disputes, charge disputes, or account changes, please contact our billing department directly. I can help review charges and provide guidance, but final billing decisions are made by our billing department. All disputes should be submitted through our official channels.';
    case 'general':
    default:
      return '⚠️ GENERAL DISCLAIMER: I am an AI assistant. This information is for general guidance only and does not constitute professional advice. For important decisions, consult with qualified human professionals in the relevant field. I am not able to provide personalized advice, medical diagnosis, legal counsel, or financial advice. Always consult with qualified professionals for your specific situation.';
  }
}
