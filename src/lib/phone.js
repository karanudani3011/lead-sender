export function cleanIndianMobile(value = '') {
  let digits = String(value).replace(/[\s+\-()]/g, '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return /^91[6-9]\d{9}$/.test(digits) ? digits : null;
}
export function normalizePhone(value = '') { return cleanIndianMobile(value) || ''; }
export function isValidPhone(value = '') { return Boolean(cleanIndianMobile(value)); }
export function guessCategory(value = '') {
  const text = String(value).toLowerCase();
  if (/dentist|dental/.test(text)) return 'dentist';
  if (/tour|travel/.test(text)) return 'tours';
  if (/doctor|clinic|hospital/.test(text)) return 'doctor';
  if (/restaurant|dhaba|food/.test(text)) return 'restaurant';
  if (/cafe|café|coffee/.test(text)) return 'cafe';
  if (/hotel|resort|stay/.test(text)) return 'hotel';
  if (/salon|saloon|beauty|spa|parlour/.test(text)) return 'salon';
  if (/gym|fitness/.test(text)) return 'gym';
  if (/tuition|classes/.test(text)) return 'tuition';
  if (/coaching|institute|academy/.test(text)) return 'coaching';
  if (/interior/.test(text)) return 'interior';
  if (/real estate|realtor|estate|property/.test(text)) return 'real_estate';
  return 'other';
}
