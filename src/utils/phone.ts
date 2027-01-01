/**
 * Normalize and validate an Indian mobile number.
 * Accepts 10 digits starting with 6-9, optionally prefixed with +91/91 or 0.
 * Returns the canonical 10-digit number, or null when invalid.
 */
export function normalizeIndianMobile(raw?: string | null): string | null {
  const digits = (raw || '').replace(/\D/g, '');
  let ten = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    ten = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    ten = digits.slice(1);
  }
  if (ten.length !== 10) return null;
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  return ten;
}

export function isValidIndianMobile(raw?: string | null): boolean {
  return normalizeIndianMobile(raw) !== null;
}
