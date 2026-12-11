import { cleanIndianMobile } from './phone.js';

const emptyValues = new Set(['', 'n/a', 'na', '-', '—', '–']);
const aliases = {
  name: ['business name', 'name'], phone: ['whatsapp number', 'contact number', 'mobile', 'phone', 'contact'],
  email: ['email address', 'email'], website: ['website', 'web site', 'url'], category: ['category'],
  area: ['area/locality', 'area', 'locality'], address: ['complete address', 'address'],
  google_rating: ['google rating', 'rating'], reviews_count: ['number of reviews', 'reviews count', 'reviews'],
  priority: ['priority score', 'priority'], suggested_features: ['suggested website features', 'features'],
  maps_link: ['google maps link', 'maps link'], notes: ['why good prospect', 'notes'],
  website_claim: ['has website (yes/no)', 'has website'],
};
const key = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export function isPlaceholder(value) { const v = String(value ?? '').trim().toLowerCase(); return emptyValues.has(v) || v.startsWith('not publicly available') || v.startsWith('not found'); }
const clean = value => isPlaceholder(value) ? '' : String(value ?? '').trim();
const headersMap = headers => Object.fromEntries(headers.map(header => [key(header), header]));

export async function readWorkbook(file) {
  const { parseWorkbook } = await import('./xlsxReader.js');
  return parseWorkbook(file);
}
export function guessMapping(headers) {
  const byKey = headersMap(headers);
  return Object.fromEntries(Object.entries(aliases).map(([field, choices]) => [field, choices.map(key).map(candidate => byKey[candidate]).find(Boolean) || '']));
}

export function normalizeCategory(value) {
  const text = String(value || '').toLowerCase();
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
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const get = (row, mapping, name) => clean(mapping[name] ? row[mapping[name]] : '');

export function prepareRows(rows, mapping, existing = [], fallbackCity = 'Rajkot', sheetName = '') {
  const seen = new Set();
  const existingKeys = new Set(existing.flatMap(row => [row.phone ? `p:${row.phone}` : '', !row.phone ? `n:${key(row.name)}` : ''].filter(Boolean)));
  return rows.map(row => {
    const name = get(row, mapping, 'name');
    const originalPhone = get(row, mapping, 'phone');
    let phone = cleanIndianMobile(originalPhone);
    const notes = get(row, mapping, 'notes');
    const noteParts = notes ? [notes] : [];
    if (originalPhone && !phone) noteParts.push(`Phone not usable for WhatsApp: ${originalPhone}`);
    const address = get(row, mapping, 'address');
    const cityMatch = address.match(/,\s*([^,]+),\s*Gujarat\b/i);
    const city = cityMatch?.[1]?.trim() || clean(mapping.city ? row[mapping.city] : '') || fallbackCity;
    const website = get(row, mapping, 'website');
    const websiteClaim = get(row, mapping, 'website_claim');
    const website_status = /^yes\b/i.test(websiteClaim) || website ? 'has_website' : 'no_website';
    const categorySource = get(row, mapping, 'category') || sheetName;
    const emailValue = get(row, mapping, 'email').toLowerCase();
    const email = validEmail(emailValue) ? emailValue : null;
    const rowKey = phone ? `p:${phone}` : `n:${key(name)}`;
    const duplicate = !name || seen.has(rowKey) || existingKeys.has(rowKey);
    if (name) seen.add(rowKey);
    const rating = get(row, mapping, 'google_rating');
    const reviewCount = get(row, mapping, 'reviews_count');
    const priority = get(row, mapping, 'priority');
    return {
      name, phone: phone || null, email, category: normalizeCategory(categorySource), city,
      area: get(row, mapping, 'area') || null, address: address || null, website: website || null,
      website_status, google_rating: rating ? Number(rating) || null : null,
      reviews_count: reviewCount ? Number(String(reviewCount).replace(/\D/g, '')) || 0 : 0,
      priority: priority || null, suggested_features: get(row, mapping, 'suggested_features') || null,
      maps_link: get(row, mapping, 'maps_link') || null, source_sheet: sheetName || null,
      notes: noteParts.join('\n') || null,
      valid: Boolean(name), duplicate,
    };
  });
}
