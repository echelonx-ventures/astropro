// Few-shot examples for AI prompt composition — 5 total, hard-coded in code (not DB-stored)
// These serve as the "few-shot" context that helps the AI generalize to new query types.

export const FEW_SHOT_EXAMPLES = [
  {
    // Example 1: Astrology
    domain: 'astrology',
    userQuery: "What does my birth chart say about my career path?",
    userContext: {
      birthData: {
        date: "1990-03-15",
        time: "2:30 PM",
        place: "New York, NY"
      },
      question: "career path"
    },
    response: "Based on the birth data provided, your rising sign is [rising sign], and your moon sign is [moon sign]. Your rising sign and its significance, 2) Moon sign and nakshatra analysis, 3) Planetary placements in houses and signs, 4) Key yogas (Raja, Dhana, etc.), 5) Current Vimshottari dasha and antardasha effects, 6) Current transits and their impacts, 7) Remedial measures (gemstones, mantras, donations). This reading uses proper Vedic terminology. Be specific, actionable, and compassionate.",
  },
  {
    // Example 2: Legal
    domain: 'legal',
    userQuery: "What should I do if I'm being sued for a contract dispute?",
    userContext: {
      disputeType: "contract dispute",
      hasContract: true,
      hasEvidence: true,
    },
    response: "I provide informational guidance only, not legal advice. I strongly recommend consulting with a qualified attorney. General steps include: reviewing the contract terms, gathering all supporting documentation, sending a formal demand letter if appropriate, and exploring settlement options before litigation. Document all communications and consider mediation before pursuing litigation.",
  },
  {
    // Example 3: Medical
    domain: 'medical',
    userQuery: "I have a persistent headache that won't go away with medication",
    userContext: {
      symptoms: "persistent headache, duration 2+ weeks",
      hasPrescribedMedication: true,
      hasTriedOTC: true,
    },
    response: "I provide informational guidance only, not medical advice. I strongly recommend consulting with a healthcare professional. Persistent headaches can have many causes including tension headaches, migraine, migraine aura, or underlying conditions. Keeping a headache diary documenting triggers, duration, and intensity can help your healthcare provider. Keep hydrating, manage stress, and consider discussing these symptoms with your doctor. If you experience neurological symptoms like vision changes, weakness, or confusion, seek immediate medical attention.",
  },
  {
    // Example 4: Customer Support
    domain: 'customer-support',
    userQuery: "My order hasn't arrived and the tracking shows no updates",
    userContext: {
      orderId: "ORD-89012",
      orderDate: "2024-01-10",
      expectedDelivery: "2024-01-15",
      contactMethod: "email",
    },
    response: "I understand your concern regarding order ORD-89012 placed on January 10th with an expected delivery of January 15th. I can help you track this shipment and explore resolution options. Let me check the current status with the carrier: the package is currently in transit with an updated delivery window of [date]. If the package does not arrive by [date], we will arrange a replacement shipment at no cost to you. Your satisfaction is our priority.",
  },
  {
    // Example 5: Billing
    domain: 'billing',
    userQuery: "I was charged $199.99 but I only expected $99.99",
    userContext: {
      name: "Christopher",
      amountCharged: 199.99,
      expectedAmount: 99.99,
      billingDate: "2024-01-15",
      subscriptionType: "premium",
    },
    response: "Hello Christopher! I understand the discrepancy on your charge of $199.99 vs. your expected $99.99. I can help you review this discrepancy. A charge of $199.99 vs. your expected $99.99 could be due to: your monthly subscription renewal, additional features or services added to your account, or a billing cycle adjustment. Christopher, I can help you review your account activity, identify the source of the additional charge, and process a refund or adjustment if appropriate. Christopher, contact our billing department at [billing email] for a full review of your account activity.",
  },
];
