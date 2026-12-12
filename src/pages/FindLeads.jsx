import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, ExternalLink, MapPinned, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import * as db from '../lib/data.js';

const options = ['dentist','doctor','restaurant','cafe','hotel','salon','gym','real_estate','tuition','coaching','interior','tours'];
const EMPTY_ROWS = [];
const MAX_RESULTS_STORAGE_KEY = 'quantaq.findLeads.maxResults';
function loadSavedMaxResults() {
  try {
    const value = localStorage.getItem(MAX_RESULTS_STORAGE_KEY);
    const numeric = Number(value);
    return value && Number.isInteger(numeric) && numeric >= 1 && numeric <= 200 ? String(numeric) : '50';
  } catch { return '50'; }
}
const validMaxResults = value => value !== '' && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 200;
const label = value => ({ real_estate: 'Real estate', interior: 'Interior design', tours: 'Tours and travel', cafe: 'Cafe' }[value] || value.replaceAll('_', ' ').replace(/\b\w/g, char => char.toUpperCase()));
const keyOf = row => String(row.external_id || `${row.name}:${row.phone || row.area || ''}`);

export default function FindLeads({ notice }) {
  const [city, setCity] = useState(() => { try { return localStorage.getItem('quantaq.findLeadsCity') || ''; } catch { return ''; } });
  const [stateName, setStateName] = useState('Gujarat');
  const [category, setCategory] = useState('dentist');
  const [area, setArea] = useState('');
  const [radiusKm, setRadiusKm] = useState(5);
  const [maxResults, setMaxResults] = useState(loadSavedMaxResults);
  const lastValidMaxResults = useRef(loadSavedMaxResults());
  const [findEmails, setFindEmails] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState(new Set());
  const [includeNoPhone, setIncludeNoPhone] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteSummary, setPasteSummary] = useState(null);
  const [pasteError, setPasteError] = useState('');
  const [pasteBusy, setPasteBusy] = useState(false);
  const formRef = useRef(null);
  const cityRef = useRef(null);
  const pasteSectionRef = useRef(null);
  const rows = result?.results || EMPTY_ROWS;
  const visibleRows = useMemo(() => rows.filter(row => filter === 'all' || (filter === 'phone' && row.phone) || (filter === 'email' && row.email)), [rows, filter]);
  const importable = rows.filter(row => !row.already && (includeNoPhone || row.phone));
  const selectedRows = importable.filter(row => selected.has(keyOf(row)));
  const pasted = useMemo(() => parsePastedLeads(pasteText, category, city), [pasteText, category, city]);

  async function search(event) {
    event.preventDefault();
    if (!validMaxResults(maxResults)) { document.getElementById('find-max')?.focus(); return; }
    setBusy(true); setError(''); setResult(null); setSummary(null); setSelected(new Set());
    try {
      try { localStorage.setItem('quantaq.findLeadsCity', city.trim()); } catch { /* Storage is optional. */ }
      const response = await db.findLeads({ city: city.trim(), state: stateName.trim() || 'Gujarat', area: area.trim() || undefined, radiusKm: area.trim() ? Number(radiusKm) : undefined, category, maxResults: Number(maxResults), findEmails });
      const found = response.results || [];
      setResult({ ...response, results: found });
      setSelected(new Set(found.filter(row => !row.already && row.phone).map(keyOf)));
    } catch (err) { setError(err?.message || 'Search failed. Please try again.'); }
    finally { setBusy(false); }
  }
  function toggle(row) { const key = keyOf(row); setSelected(old => { const next = new Set(old); if (next.has(key)) next.delete(key); else next.add(key); return next; }); }
  function selectRows(predicate) { setSelected(new Set(importable.filter(predicate).map(keyOf))); }
  async function importSelected() {
    if (!selectedRows.length || importing) return;
    setImporting(true); setProgress(0); setError('');
    try {
      const value = await db.importFoundLeads(selectedRows, (done, total) => setProgress(total ? Math.round(done * 100 / total) : 100));
      setSummary(value); notice(`${value.inserted} leads imported · ${value.skipped} duplicates skipped`);
      const importedIds = new Set(selectedRows.map(keyOf));
      setResult(old => old && ({ ...old, results: old.results.map(row => importedIds.has(keyOf(row)) ? { ...row, already: true } : row) }));
      setSelected(new Set());
    } catch (err) { setError(err?.message || 'Import failed. Please try again.'); }
    finally { setImporting(false); }
  }
  async function importPasted() {
    if (!pasted.valid.length || pasteBusy) return;
    setPasteBusy(true); setPasteError('');
    try {
      const value = await db.importFoundLeads(pasted.valid, () => {});
      setPasteSummary(value); notice(`${value.inserted} leads imported · ${value.skipped} duplicates skipped`);
    } catch (err) { setPasteError(err?.message || 'Import failed. Please try again.'); }
    finally { setPasteBusy(false); }
  }
  function focusForm() {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    cityRef.current?.focus();
  }
  function openPasteBox() {
    setPasteOpen(true);
    window.setTimeout(() => { pasteSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); pasteSectionRef.current?.querySelector('textarea')?.focus(); }, 0);
  }
  function changeMaxResults(value) {
    const digits = value.replace(/\D/g, '').slice(0, 3);
    setMaxResults(digits);
    if (validMaxResults(digits)) {
      lastValidMaxResults.current = digits;
      try { localStorage.setItem(MAX_RESULTS_STORAGE_KEY, digits); } catch { /* Storage is optional. */ }
    }
  }
  function blurMaxResults() {
    if (maxResults === '') { setMaxResults(lastValidMaxResults.current); return; }
    if (Number(maxResults) > 200) {
      setMaxResults('200');
      lastValidMaxResults.current = '200';
      try { localStorage.setItem(MAX_RESULTS_STORAGE_KEY, '200'); } catch { /* Storage is optional. */ }
    }
  }
  function download() {
    if (!rows.length) return;
    const exportRows = rows.map(row => { const copy = { ...row }; delete copy.lat; delete copy.lon; delete copy.already; return copy; });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(exportRows), 'Found leads');
    const safeCity = (city || 'City').replace(/[^\p{L}\p{N}-]+/gu, '_');
    XLSX.writeFile(workbook, `Found_Leads_${safeCity}_${category}.xlsx`);
  }
  const total = Number(result?.total ?? rows.length);
  const phoneCount = Number(result?.withPhone ?? rows.filter(row => row.phone).length);
  const percent = total ? Math.round(phoneCount * 100 / total) : 0;
  const alreadyCount = Number(result?.alreadyInList ?? rows.filter(row => row.already).length);
  const chips = [['Found', total], ['With phone', `${phoneCount} (${percent}%)`], ['With email', result?.withEmail ?? rows.filter(row => row.email).length], ['With website', result?.withWebsite ?? rows.filter(row => row.website).length], ['Already in your list', alreadyCount]];

  return <div className="content find-leads-page">
    <div className="page-head"><div><h1 className="page-title">Find leads</h1><div className="subtitle">Discover businesses by city and category, then add them to your list.</div></div></div>
    <form ref={formRef} className="card section-card find-form" onSubmit={search} onKeyDown={event => { if (event.key === 'Enter' && event.target.tagName !== 'BUTTON') { event.preventDefault(); if (validMaxResults(maxResults)) event.currentTarget.requestSubmit(); } }}>
      <fieldset disabled={busy}>
      <div className="form-grid">
        <div className="form-field"><label htmlFor="find-city">City</label><input ref={cityRef} id="find-city" className="field" required value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Surat" /></div>
        <div className="form-field"><label htmlFor="find-state">State</label><input id="find-state" className="field" value={stateName} onChange={e => setStateName(e.target.value)} /></div>
        <div className="form-field"><label htmlFor="find-category">Category</label><span className="select-wrap"><select id="find-category" className="select" value={category} onChange={e => setCategory(e.target.value)}>{options.map(item => <option value={item} key={item}>{label(item)}</option>)}</select></span></div>
        <div className="form-field"><label htmlFor="find-area">Area or locality (optional)</label><input id="find-area" className="field" value={area} onChange={e => setArea(e.target.value)} placeholder="e.g. Adajan" /></div>
        {area.trim() && <div className="form-field"><label htmlFor="find-radius">Search radius</label><span className="select-wrap"><select id="find-radius" className="select" value={radiusKm} onChange={e => setRadiusKm(e.target.value)}>{[1,3,5,10].map(value => <option key={value} value={value}>{value} km</option>)}</select></span></div>}
        <div className="form-field"><label htmlFor="find-max">Number of leads</label><input id="find-max" className="field" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} value={maxResults} onChange={event => changeMaxResults(event.target.value)} onBlur={blurMaxResults} aria-invalid={!validMaxResults(maxResults)} aria-describedby="find-max-help find-max-error"/><small id="find-max-help" className="muted">Type a number from 1 to 200</small>{!validMaxResults(maxResults) && <small id="find-max-error" className="field-error" role="alert">Enter a number from 1 to 200</small>}</div>
      </div>
      <label className="find-email-toggle"><input className="checkbox" type="checkbox" checked={findEmails} onChange={e => setFindEmails(e.target.checked)} /> Also look for email addresses on their websites</label>
      <button type="submit" className="btn btn-primary" disabled={busy || !validMaxResults(maxResults)}><Search size={16}/>{busy ? 'Searching… this can take up to a minute when finding emails.' : 'Find leads'}</button>
      </fieldset>
    </form>
    {error && <div className="error-text find-error" role="alert"><b>Something went wrong</b><div>{error}</div><button className="btn" onClick={() => search({ preventDefault() {} })} disabled={busy}>Try again</button></div>}
    {result && <>
      <div className="stat-grid find-stats">{chips.map(([name, value]) => <div className="card stat-card" key={name}><div className="stat-top">{name}</div><div className="stat-number find-stat-number">{value}</div></div>)}</div>
      {result.debug && <p className="muted find-debug">Searched {result.debug.searchedArea || area || city} · scanned {Number(result.debug.mapEntriesScanned || 0)} map entries · {Number(result.debug.matchedByName || 0)} matched by name</p>}
      {percent < 40 && <div className="queue-tip">This map data has few phone numbers for this category. Use “Check on Google Maps” to look up a number, or try a more specific area.</div>}
      {!!result.warnings?.length && <p className="muted find-warnings">{result.warnings.join(' · ')}</p>}
      {total < 15 && <section className="card section-card few-leads-card"><h2 className="section-title">Only a few leads in the free map data</h2><p className="muted">Many businesses are missing from OpenStreetMap, which is the free source used here. Try one of these:</p><div className="few-leads-actions"><button className="btn" onClick={focusForm}>Search another category or a smaller area</button><a className="btn" href={`https://www.google.com/maps/search/${encodeURIComponent(`${label(category)} in ${city}`).replaceAll('%20', '+')}`} target="_blank" rel="noreferrer">See more on Google Maps</a><button className="btn" onClick={openPasteBox}>Add leads manually</button></div></section>}
      <div className="toolbar find-toolbar"><div className="find-filter-chips">{[['all','All'],['phone','Has phone'],['email','Has email']].map(([key,text])=><button type="button" className={`filter-chip ${filter===key?'active':''}`} key={key} onClick={()=>setFilter(key)}>{text}</button>)}</div><button className="btn" onClick={()=>selectRows(row=>Boolean(row.phone))}>Select all with phone</button><button className="btn" onClick={()=>selectRows(()=>true)}>Select all new</button><span className="muted">{selectedRows.length} selected</span><button className="btn" onClick={download} disabled={!rows.length}><Download size={15}/> Download as Excel</button></div>
      <div className="card find-desktop table-wrap"><table className="data-table find-table"><thead><tr><th></th><th>Business</th><th>Phone</th><th>Email</th><th>Website</th><th>Maps</th><th></th></tr></thead><tbody>{visibleRows.map(row=><tr key={keyOf(row)}><td><input aria-label={`Select ${row.name}`} className="checkbox" type="checkbox" disabled={row.already || (!row.phone && !includeNoPhone)} checked={selected.has(keyOf(row))} onChange={()=>toggle(row)} /></td><td><b>{row.name}</b><small className="find-area">{row.area || row.city}</small></td><td>{row.phone || '—'}</td><td>{row.email || '—'}</td><td>{row.website ? <a href={row.website} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Website</a> : '—'}</td><td>{row.maps_link ? <a href={row.maps_link} target="_blank" rel="noreferrer"><MapPinned size={14}/> Check on Google Maps</a> : '—'}</td><td>{row.already && <span className="pill status-interested">Already in your list</span>}</td></tr>)}</tbody></table>{!visibleRows.length && <div className="section-card"><p className="muted">No businesses match this filter.</p></div>}</div>
      <div className="find-mobile-cards">{visibleRows.map(row=><article className="card find-result-card" key={`mobile-${keyOf(row)}`}><div className="find-result-title"><input aria-label={`Select ${row.name}`} className="checkbox" type="checkbox" disabled={row.already || (!row.phone && !includeNoPhone)} checked={selected.has(keyOf(row))} onChange={()=>toggle(row)}/><div><b>{row.name}</b><div className="muted">{row.area || row.city}</div></div></div><div>Phone: {row.phone || '—'}</div><div>Email: {row.email || '—'}</div><div className="find-mobile-links">{row.website&&<a href={row.website} target="_blank" rel="noreferrer">Website</a>}{row.maps_link&&<a href={row.maps_link} target="_blank" rel="noreferrer">Check on Google Maps</a>}</div>{row.already&&<span className="pill status-interested">Already in your list</span>}</article>)}</div>
      <div className="card section-card find-import"><label className="find-email-toggle"><input className="checkbox" type="checkbox" checked={includeNoPhone} onChange={e=>{setIncludeNoPhone(e.target.checked); if(!e.target.checked)setSelected(old=>new Set([...old].filter(key=>rows.find(row=>keyOf(row)===key)?.phone)));}}/> Also import leads without a phone (for email or visiting)</label><button className="btn btn-primary" onClick={importSelected} disabled={importing||!selectedRows.length}>{importing?`Importing ${progress}%…`:`Import ${selectedRows.length} selected`}</button>{importing&&<progress max="100" value={progress}/ >}{summary&&<div className="find-import-summary"><b>Import complete</b><span>{summary.inserted} imported · {summary.skipped} skipped as duplicates</span><div><Link className="btn btn-primary" to="/whatsapp">Open WhatsApp queue</Link><Link className="btn" to="/leads">View leads</Link></div></div>}</div>
    </>}
    <details ref={pasteSectionRef} className="card paste-leads" open={pasteOpen} onToggle={event => setPasteOpen(event.currentTarget.open)}>
      <summary>Paste leads</summary>
      <p className="muted">One business per line: business name, phone, email (optional).</p>
      <textarea className="textarea paste-leads-textarea" rows="6" value={pasteText} onChange={event => { setPasteText(event.target.value); setPasteSummary(null); }} placeholder={'Business name, phone, email (optional)\nExample Dental, +91 98765 43210, hello@example.com'} />
      {!!pasteText.trim() && <>
        <div className="paste-counts"><span>Valid <b>{pasted.valid.length}</b></span><span>No phone <b>{pasted.noPhone}</b></span><span>Duplicate lines <b>{pasted.duplicates}</b></span></div>
        <div className="table-wrap paste-preview-wrap"><table className="data-table paste-preview"><thead><tr><th>Business</th><th>Phone</th><th>Email</th><th>Result</th></tr></thead><tbody>{pasted.rows.map((row, index)=><tr key={`${row.name}-${index}`}><td>{row.name || 'Missing business name'}</td><td>{row.phone || '—'}</td><td>{row.email || '—'}</td><td><span className={`pill ${row.duplicate ? 'status-not_interested' : 'status-new'}`}>{row.duplicate ? 'Duplicate line' : row.valid ? row.phone ? 'Valid' : 'No phone' : 'Invalid name'}</span></td></tr>)}</tbody></table></div>
        {pasteError && <p className="error-text" role="alert">{pasteError}</p>}
        <button className="btn btn-primary" onClick={importPasted} disabled={pasteBusy || !pasted.valid.length}>{pasteBusy ? 'Importing…' : `Import ${pasted.valid.length} leads`}</button>
        {pasteSummary && <div className="find-import-summary"><b>Import complete</b><span>{pasteSummary.inserted} inserted · {pasteSummary.skipped} skipped</span><div><Link className="btn btn-primary" to="/whatsapp">Open WhatsApp queue</Link><Link className="btn" to="/leads">View leads</Link></div></div>}
      </>}
    </details>
    <footer className="find-footer">Powered by <a href="https://www.geoapify.com" target="_blank" rel="noreferrer">Geoapify</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></footer>
  </div>;
}

function parsePastedLeads(text, category, city) {
  const seen = new Set();
  let duplicates = 0;
  let noPhone = 0;
  const rows = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [rawName = '', rawPhone = '', rawEmail = ''] = line.split(',').map(value => value.trim());
    const name = rawName.trim();
    const phone = normalizePastedPhone(rawPhone);
    const email = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(rawEmail) ? rawEmail.toLowerCase() : null;
    if (!phone) noPhone++;
    const duplicateKey = phone ? `phone:${phone}` : `name:${name.toLocaleLowerCase()}`;
    const duplicate = Boolean(name) && seen.has(duplicateKey);
    if (name) seen.add(duplicateKey);
    return { name, phone, email, category, city: city.trim(), website_status: 'unknown', source_sheet: 'Pasted', duplicate, valid: Boolean(name) && !duplicate };
  });
  duplicates = rows.filter(row => row.duplicate).length;
  return { rows, valid: rows.filter(row => row.valid).map(row => { const copy = { ...row }; delete copy.duplicate; delete copy.valid; return copy; }), noPhone, duplicates };
}

function normalizePastedPhone(value) {
  let phone = String(value || '').replace(/[\s+-]/g, '');
  if (/^0\d{10}$/.test(phone)) phone = phone.slice(1);
  if (/^\d{10}$/.test(phone)) phone = `91${phone}`;
  return /^91[6-9]\d{9}$/.test(phone) ? phone : null;
}
