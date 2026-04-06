/**
 * Build https://wa.me/ links (official). Requires international digits only (no +).
 * Local Israeli 05… numbers are normalized to 972…
 */
export function phoneDigitsForWhatsApp(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  if (!d) return null;

  if (d.startsWith('972')) {
    return d.length >= 11 && d.length <= 13 ? d : null;
  }

  // Israeli mobile: 05X XXXXXXX (10 digits)
  if (d.length === 10 && d.startsWith('0')) {
    return `972${d.slice(1)}`;
  }

  // 5XXXXXXXX without leading 0
  if (d.length === 9 && d.startsWith('5')) {
    return `972${d}`;
  }

  return null;
}

export function buildWhatsAppMeUrl(phoneRaw: string, message: string): string | null {
  const digits = phoneDigitsForWhatsApp(phoneRaw);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
