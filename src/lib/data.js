import { supabase } from './supabaseClient.js';

const LEAD_COLUMNS = 'id,user_id,name,phone,email,category,city,area,address,website,website_status,google_rating,reviews_count,priority,suggested_features,maps_link,source_sheet,notes,status,do_not_contact,email_status,email_step,wa_step,email_first_at,wa_first_at,last_emailed_at,last_whatsapp_at,email_message_id,email_first_subject,dedupe_key,created_at,updated_at';
const LEAD_WRITE_COLUMNS = ['name','phone','email','category','city','area','address','website','website_status','google_rating','reviews_count','priority','suggested_features','maps_link','source_sheet','notes','status','do_not_contact','email_status','email_step','wa_step','email_first_at','wa_first_at','last_emailed_at','last_whatsapp_at','email_message_id','email_first_subject'];
const IMPORT_COLUMNS = ['name','phone','email','category','city','area','address','website','website_status','google_rating','reviews_count','priority','suggested_features','maps_link','source_sheet','notes'];
const OPTIONAL_IMPORT_TEXT = new Set(['phone','email','area','address','website','priority','suggested_features','maps_link','source_sheet','notes']);
const FOLLOW_UP_COLUMNS = 'lead_id,name,phone,email,category,website_status,channel,step,due_at';
const PROFILE_COLUMNS = 'id,email,full_name,company_name,phone,avatar_url,last_sign_in_at,sign_in_count,created_at,updated_at';
const leadWritePayload = value => Object.fromEntries(LEAD_WRITE_COLUMNS.filter(column => Object.hasOwn(value || {}, column)).map(column => [column, value[column]]));
const importLeadPayload = value => Object.fromEntries(IMPORT_COLUMNS.flatMap(column => {
  if (!Object.hasOwn(value || {}, column) || value[column] === undefined) return [];
  const fieldValue = OPTIONAL_IMPORT_TEXT.has(column) && typeof value[column] === 'string' && !value[column].trim() ? null : value[column];
  return [[column, fieldValue]];
}));
let redirectingForExpiredSession = false;
export function readableError(error) {
  const raw = String(error?.message || error?.error_description || error?.details || error || 'Something went wrong. Please try again.');
  const normalized = `${raw} ${error?.code || ''}`.toLowerCase();
  if (normalized.includes('permission denied') || normalized.includes('42501') || normalized.includes('insufficient_privilege')) {
    return new Error("You don't have access to this data. Please sign out and sign in again.");
  }
  if (normalized.includes('jwt expired') || normalized.includes('jwt is invalid') || normalized.includes('invalid jwt') || normalized.includes('invalid_token') || normalized.includes('pgrst301') || normalized.includes('invalid refresh token')) {
    if (!redirectingForExpiredSession) {
      redirectingForExpiredSession = true;
      supabase.auth.signOut().finally(() => { window.location.assign('/login'); });
    }
    return new Error('Your session expired. Please sign in again.');
  }
  return new Error(raw);
}
const ensure = result => {
  if (!result || typeof result !== 'object') throw new Error('The server returned an unexpected response. Please try again.');
  if (result.error) throw readableError(result.error);
  return result.data;
};
const WA_STOP_STATUSES = new Set(['replied', 'interested', 'not_interested', 'do_not_contact']);
const priorityRank = value => ({ high: 0, medium: 1, low: 2 }[String(value || '').toLowerCase()] ?? 3);
function buildWhatsAppQueue(leads, followUps, now = Date.now()) {
  const byId = new Map(leads.map(lead => [String(lead.id), lead]));
  const active = lead => lead && !lead.do_not_contact && !WA_STOP_STATUSES.has(lead.status);
  const due = followUps.filter(item => item.channel === 'whatsapp' && new Date(item.due_at).getTime() <= now).filter(item => active(byId.get(String(item.lead_id))) && Boolean(item.phone)).sort((a, b) => new Date(a.due_at) - new Date(b.due_at)).map(item => {
    const lead = byId.get(String(item.lead_id)) || {};
    return { ...lead, ...item, id: lead.id || item.lead_id, queue_type: 'followup' };
  });
  const firstMessages = leads.filter(lead => Boolean(lead.phone) && Number(lead.wa_step || 0) === 0 && !lead.do_not_contact && !WA_STOP_STATUSES.has(lead.status)).sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || Number(b.reviews_count || 0) - Number(a.reviews_count || 0)).map(lead => ({ ...lead, lead_id: lead.id, step: 'first', queue_type: 'new' }));
  return [...due, ...firstMessages];
}
function istMidnightISO(date = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(part => [part.type, part.value]));
  return new Date(`${values.year}-${values.month}-${values.day}T00:00:00+05:30`).toISOString();
}
function mondayIstMidnightISO(date = new Date()) {
  const dateText = istMidnightISO(date).slice(0, 10);
  const monday = new Date(`${dateText}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return new Date(`${monday.toISOString().slice(0, 10)}T00:00:00+05:30`).toISOString();
}
function emitWhatsAppQueueChanged() {
  if (typeof window !== 'undefined') { window.dispatchEvent(new Event('quantaq:whatsapp-queue-changed')); window.dispatchEvent(new Event('quantaq:data-changed')); }
}
export function getWhatsAppDailyTarget() {
  try { const stored = localStorage.getItem('quantaq.waDailyTarget'); if (stored === null) { localStorage.setItem('quantaq.waDailyTarget', '20'); return 20; } const value = Number(stored); return Number.isFinite(value) && value > 0 ? Math.floor(value) : 20; } catch { return 20; }
}
export function saveWhatsAppDailyTarget(value) {
  const target = Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : 20;
  try { localStorage.setItem('quantaq.waDailyTarget', String(target)); } catch { /* Storage may be unavailable in private browsing. */ }
  return target;
}
export function getWhatsAppOpenMode() {
  try { return localStorage.getItem('quantaq.whatsappOpenMode') === 'web' ? 'web' : 'desktop'; } catch { return 'desktop'; }
}
export function saveWhatsAppOpenMode(value) {
  const mode = value === 'web' ? 'web' : 'desktop';
  try { localStorage.setItem('quantaq.whatsappOpenMode', mode); } catch { /* Storage may be unavailable in private browsing. */ }
  return mode;
}
export function getWhatsAppQueueTipDismissed() {
  try { return localStorage.getItem('quantaq.whatsappQueueTipDismissed') === 'true'; } catch { return false; }
}
export function dismissWhatsAppQueueTip() {
  try { localStorage.setItem('quantaq.whatsappQueueTipDismissed', 'true'); } catch { /* Storage may be unavailable in private browsing. */ }
}
async function getCurrentUser() {
  const result = ensure(await supabase.auth.getUser());
  if (!result?.user) throw new Error('Sign in to continue.');
  return result.user;
}

export async function getSession() { return ensure(await supabase.auth.getSession()).session; }
export function onAuthStateChange(callback) { const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session)); return () => data.subscription.unsubscribe(); }
export async function signIn(email, password) { return ensure(await supabase.auth.signInWithPassword({ email, password })); }
export async function signOut() { ensure(await supabase.auth.signOut()); redirectingForExpiredSession = false; }
export async function getProfile() {
  const user = await getCurrentUser();
  return ensure(await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).maybeSingle());
}
export async function updateProfile({ full_name, company_name, phone }) {
  const user = await getCurrentUser();
  return ensure(await supabase.from('profiles').update({ full_name, company_name, phone }).eq('id', user.id).select(PROFILE_COLUMNS).single());
}
export async function seedDefaultTemplates() { ensure(await supabase.rpc('seed_default_templates')); }

export async function getLeads() {
  const rows = ensure(await supabase.from('leads').select(LEAD_COLUMNS));
  const priority = { high: 0, medium: 1, low: 2 };
  return [...rows].sort((a, b) => (priority[String(a.priority || '').toLowerCase()] ?? 3) - (priority[String(b.priority || '').toLowerCase()] ?? 3) || Number(b.reviews_count || 0) - Number(a.reviews_count || 0));
}
export async function getLead(id) { return ensure(await supabase.from('leads').select(LEAD_COLUMNS).eq('id', id).maybeSingle()); }
export async function importLeads(rows, onProgress = () => {}) {
  await getCurrentUser();
  let imported = 0;
  let processed = 0;
  const failures = [];
  const validRows = rows.filter(row => {
    if (typeof row?.name === 'string' && row.name.trim()) return true;
    failures.push({ sheet: row?.source_sheet || 'Unknown sheet', business: '(missing business name)', error: 'Business name is required; row was not sent.' });
    processed++;
    onProgress(processed, rows.length);
    return false;
  });
  for (let i = 0; i < validRows.length; i += 200) {
    const sourceRows = validRows.slice(i, i + 200);
    const batch = sourceRows.map(importLeadPayload);
    let batchResult;
    try { batchResult = await supabase.from('leads').upsert(batch, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }).select('id'); }
    catch (error) { batchResult = { error }; }
    const { data, error } = batchResult;
    if (!error) {
      imported += data?.length || 0;
      processed += sourceRows.length;
      onProgress(processed, rows.length);
      continue;
    }
    for (let index = 0; index < sourceRows.length; index++) {
      const row = sourceRows[index];
      try {
        const single = await supabase.from('leads').upsert([batch[index]], { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }).select('id');
        if (single.error) failures.push({ sheet: row.source_sheet || 'Unknown sheet', business: row.name || '(missing business name)', error: readableError(single.error).message });
        else imported += single.data?.length || 0;
      } catch (singleError) {
        failures.push({ sheet: row.source_sheet || 'Unknown sheet', business: row.name || '(missing business name)', error: readableError(singleError).message });
      }
      processed++;
      onProgress(processed, rows.length);
    }
  }
  const duplicates = Math.max(0, rows.length - imported - failures.length);
  emitWhatsAppQueueChanged();
  return { imported, duplicates, failed: failures.length, failures };
}
export async function findLeads(criteria) {
  const { data, error } = await supabase.functions.invoke('find-leads', { body: criteria });
  if (error) {
    let detail;
    try { detail = await error.context?.json?.(); } catch { /* Function may return a non-JSON response. */ }
    throw readableError(detail?.error || detail?.message || data?.error || error);
  }
  if (data?.error || data?.ok === false) throw readableError(data.error || 'Lead search failed. Please try again.');
  return data;
}
export async function importFoundLeads(rows, onProgress = () => {}) {
  let inserted = 0;
  let skipped = 0;
  let total = 0;
  for (let offset = 0; offset < rows.length; offset += 200) {
    const batch = rows.slice(offset, offset + 200).map(row => Object.fromEntries(
      ['name','phone','email','category','city','area','address','website','website_status','maps_link','source_sheet','external_id','notes']
        .filter(key => row[key] !== undefined)
        .map(key => [key, typeof row[key] === 'string' && !row[key].trim() ? null : row[key]])
    ));
    try {
      const result = ensure(await supabase.rpc('import_leads', { p_rows: batch }));
      total += Number(result?.total ?? batch.length);
      inserted += Number(result?.inserted || 0);
      skipped += Number(result?.skipped || 0);
      onProgress(Math.min(offset + batch.length, rows.length), rows.length);
    } catch (error) {
      throw new Error(`Import stopped after ${inserted} imported and ${skipped} duplicates: ${readableError(error).message}`);
    }
  }
  emitWhatsAppQueueChanged();
  return { total, inserted, skipped };
}
export async function updateLead(id, patch) {
  const updated = ensure(await supabase.from('leads').update(leadWritePayload(patch)).eq('id', id).select(LEAD_COLUMNS).single());
  if (['status', 'do_not_contact', 'wa_step', 'phone'].some(key => Object.hasOwn(patch || {}, key))) emitWhatsAppQueueChanged();
  return updated;
}

export async function getTemplates() {
  const data = ensure(await supabase.from('message_templates').select('category,website_status,whatsapp_text,email_subject,email_body'));
  return Object.fromEntries(data.map(row => [`${row.category}:${row.website_status}`, row]));
}
export async function saveTemplate(key, value) {
  const [category, website_status] = key.split(':');
  await getCurrentUser();
  return ensure(await supabase.from('message_templates').upsert({ category, website_status, whatsapp_text: value.whatsapp_text, email_subject: value.email_subject, email_body: value.email_body }, { onConflict: 'user_id,category,website_status' }).select('category,website_status,whatsapp_text,email_subject,email_body').single());
}
export async function createTemplate(key, value) { return saveTemplate(key, value); }
export async function getFollowUpTemplates() { return ensure(await supabase.from('follow_up_templates').select('id,user_id,step,whatsapp_text,email_subject,email_body,created_at,updated_at')); }
export async function saveFollowUpTemplate(value) {
  await getCurrentUser();
  const payload = { step: value.step, whatsapp_text: value.whatsapp_text, email_subject: value.email_subject, email_body: value.email_body };
  return ensure(await supabase.from('follow_up_templates').upsert(payload, { onConflict: 'user_id,step' }).select('id,user_id,step,whatsapp_text,email_subject,email_body,created_at,updated_at').single());
}
export async function logWhatsApp(leadId, step, message) {
  const result = ensure(await supabase.rpc('log_whatsapp', { p_lead_id: leadId, p_step: step, p_message: message }));
  emitWhatsAppQueueChanged();
  return result;
}
export async function undoLastWhatsApp(leadId) {
  const result = ensure(await supabase.rpc('undo_last_whatsapp', { p_lead_id: leadId }));
  emitWhatsAppQueueChanged();
  return result;
}
export async function sendEmail(leadId, step, subject, body) {
  const { data, error } = await supabase.functions.invoke('send-email', { body: { leadId, step, subject, body } });
  if (error) {
    let detail;
    try { detail = await error.context?.json?.(); } catch { /* The function may return a non-JSON error. */ }
    throw readableError(detail?.error || detail?.message || data?.error || error);
  }
  if (data?.error) throw readableError(data.error);
  emitWhatsAppQueueChanged();
  return data;
}
export async function getLogs() {
  const [email, whatsapp] = await Promise.all([
    supabase.from('email_logs').select('id,lead_id,to_email,subject,message,status,error,step,sent_at,lead:leads(name)'),
    supabase.from('whatsapp_logs').select('id,lead_id,phone,message,step,sent_at,lead:leads(name)'),
  ]);
  const emails = ensure(email).map(row => ({ ...row, lead_name: row.lead?.name || 'Business', type: 'email', channel: 'email' }));
  const messages = ensure(whatsapp).map(row => ({ ...row, lead_name: row.lead?.name || 'Business', status: 'sent', type: 'whatsapp', channel: 'whatsapp' }));
  return [...emails, ...messages].sort((a, b) => new Date(b.sent_at) - new Date(a.sent_at));
}
export async function getStats() {
  const [leads, logs, followUps] = await Promise.all([getLeads(), getLogs(), getFollowUpsDue()]);
  const todayStart = istMidnightISO();
  const todays = logs.filter(log => log.sent_at && new Date(log.sent_at) >= new Date(todayStart));
  const weekStart = mondayIstMidnightISO();
  return { total: leads.length, whatsapp_today: todays.filter(row => row.channel === 'whatsapp').length, emails_today: todays.filter(row => row.channel === 'email' && row.status === 'sent').length, replied: leads.filter(row => row.status === 'replied').length, replied_week: leads.filter(row => row.status === 'replied' && row.updated_at && new Date(row.updated_at) >= new Date(weekStart)).length, interested: leads.filter(row => row.status === 'interested').length, not_interested: leads.filter(row => row.status === 'not_interested').length, new_leads: leads.filter(row => row.status === 'new'), follow_ups_today: followUps.filter(row => new Date(row.due_at) <= new Date()).length, whatsapp_queue_count: buildWhatsAppQueue(leads, followUps).length };
}
export async function getSettings() {
  const user = await getCurrentUser();
  const result = await supabase.from('settings').select('my_name,daily_email_limit,follow_up_1_days,follow_up_2_days').eq('user_id', user.id).maybeSingle();
  if (result.error) throw readableError(result.error);
  if (result.data) return result.data;
  return ensure(await supabase.from('settings').upsert({ my_name: '', daily_email_limit: 30, follow_up_1_days: 3, follow_up_2_days: 7 }, { onConflict: 'user_id' }).select('my_name,daily_email_limit,follow_up_1_days,follow_up_2_days').single());
}
export async function saveSettings(value) {
  await getCurrentUser();
  return ensure(await supabase.from('settings').upsert({ my_name: value.my_name, daily_email_limit: value.daily_email_limit, follow_up_1_days: value.follow_up_1_days, follow_up_2_days: value.follow_up_2_days }, { onConflict: 'user_id' }).select('my_name,daily_email_limit,follow_up_1_days,follow_up_2_days').single());
}
export async function getFollowUpsDue() { return ensure(await supabase.from('follow_ups_due').select(FOLLOW_UP_COLUMNS).order('due_at')); }
export async function getWhatsAppQueueItems() {
  const [leads, followUps] = await Promise.all([getLeads(), getFollowUpsDue()]);
  return buildWhatsAppQueue(leads, followUps);
}
export async function getWhatsAppQueueCount() { return (await getWhatsAppQueueItems()).length; }
export async function getWhatsAppSentToday() {
  const result = await supabase.from('whatsapp_logs').select('id', { count: 'exact', head: true }).gte('sent_at', istMidnightISO());
  if (result.error) throw readableError(result.error);
  return result.count || 0;
}
