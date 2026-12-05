/**
 * Detects attempts to share WhatsApp numbers/links, social media handles/platforms,
 * or move payment off Lekkxy Service Hub escrow.
 */
export function inspectMessagePolicy(text) {
  const value = (text || '').trim();
  if (!value) {
    return { blocked: false, reason: null, matchedSummary: null };
  }

  const rules = [
    {
      label: 'WhatsApp Contact / Link',
      regex: /(\bwa\.me\/|\bwhatsapp\b|\bw\.app\b|\bchat\.whatsapp\.com\b)/i,
    },
    {
      label: 'Phone Number Sharing',
      regex: /(?:\+?\d[\d\s\-().]{7,14}\d|\b0[789][01]\d[\s\-]?\d{3}[\s\-]?\d{4}\b)/,
    },
    {
      label: 'Social Media Handle or Platform',
      regex:
        /(?:@[a-zA-Z0-9._]{2,30}|\b(?:instagram|insta|ig|facebook|fb|tiktok|snapchat|telegram|t\.me|twitter|x\.com|linkedin)\b)/i,
    },
    {
      label: 'Off-Platform Payment Attempt',
      regex:
        /\b(?:pay\s*(?:outside|off\s*platform|direct|cash|transfer\s*outside)|bank\s*transfer|opay|palmpay|kuda|moniepoint|zelle|cashapp|venmo|outside\s*escrow)\b/i,
    },
  ];

  const triggered = rules.filter((r) => r.regex.test(value));

  if (triggered.length === 0) {
    return { blocked: false, reason: null, matchedSummary: null };
  }

  const reasons = triggered.map((t) => t.label).join(' & ');
  return {
    blocked: true,
    reason: `Blocked: ${reasons} is not permitted. All negotiations and payments must stay on LSHUB Escrow.`,
    matchedSummary: reasons,
  };
}
