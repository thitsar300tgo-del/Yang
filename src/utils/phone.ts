export function normalizePhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const stripped = trimmed.replace(/[\s\-().]/g, '');
  let digits = stripped.startsWith('+') ? stripped.slice(1) : stripped;
  digits = digits.replace(/\D/g, '');

  if (digits.startsWith('9509')) {
    digits = `09${digits.slice(4)}`;
  } else if (digits.startsWith('959')) {
    digits = `09${digits.slice(3)}`;
  } else if (digits.startsWith('9') && digits.length >= 8 && digits.length <= 11) {
    digits = `0${digits}`;
  }
  return digits;
}

export function deriveUserIdFromPhone(phone: unknown): string {
  const normalized = normalizePhone(phone);
  return `usr_${normalized || Date.now()}`;
}
