// NCUA federally insured credit unions: the quarterly list (a ZIP holding one .xlsx) linked from the NCUA call-report
// data page. US government work, no licence stated. Checked on 2026-12-18 (September 2026 file, 4,215 credit unions).
// Columns: Charter number | Year and quarter | Credit Union name | Street | City | State | Zip code (mailing address) |
// Credit Union type | NCUA region | Low-income designation | Members | Total assets | Total loans | Total deposits.
'use strict';

const zip = require('../bulk/zip');
const xlsx = require('../bulk/xlsx');
const { userAgent } = require('../ua');

const PAGE = 'https://ncua.gov/analysis/credit-union-corporate-call-report-data';
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const TYPES = { FCU: 'Federal credit union', FISCU: 'Federally insured state-chartered credit union' };

// Header names -> positions (the header cells carry line breaks, e.g. "City \n(Mailing address)").
const COLS = { charter: /^charter number/i, quarter: /^year and quarter/i, name: /^credit union name/i, street: /^street/i, city: /^city/i,
  state: /^state/i, zip: /^zip/i, type: /^credit union type/i, members: /^members/i, assets: /^total assets/i };

function toRecord(r, col) {
  const number = clean(r[col.charter]).replace(/\.0+$/, ''); const name = clean(r[col.name]);
  if (!/^\d+$/.test(number) || !name) return null;
  const city = clean(r[col.city]); const state = clean(r[col.state]);
  const type = clean(r[col.type]);
  return { number, name, status: 'active', status_label: 'Active federally insured credit union',
    registered_address: [clean(r[col.street]), [city, state, clean(r[col.zip])].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null,
    city: [city, state].filter(Boolean).join(', ') || null, legal_form: TYPES[type] || type || null,
    extra: [['NCUA charter number', number], col.quarter != null && clean(r[col.quarter]) ? ['Quarter of the list', clean(r[col.quarter])] : null,
      col.members != null && clean(r[col.members]) ? ['Members', Number(r[col.members]).toLocaleString('en-US')] : null].filter(Boolean) };
}

async function addRows(rowsIter, add) {
  let col = null; let n = 0;
  for await (const r of rowsIter) {
    if (!col) {
      const found = {};
      r.forEach((h, i) => { const k = Object.keys(COLS).find((c) => COLS[c].test(clean(h))); if (k && found[k] == null) found[k] = i; });
      if (found.charter == null || found.name == null) continue; // title rows before the header
      col = found; continue;
    }
    const x = toRecord(r, col); if (x) { add(x); n++; }
  }
  if (!col) throw new Error('NCUA list: header row not found');
  return n;
}

async function importAll(fetchFn, add) {
  const r = await fetchFn(PAGE, { headers: { 'User-Agent': userAgent() } });
  const html = await r.text();
  const path = (html.match(/\/files\/publications\/analysis\/federally-insured-credit-union-list-[a-z]+-\d{4}\.zip/i) || [])[0];
  if (!path) throw new Error(`No credit union list linked from the NCUA page (HTTP ${r.status})`);
  const url = `https://ncua.gov${path}`;
  const outer = await zip.fetchWhole(fetchFn, url, 50e6);
  const entry = zip.entriesFromBuffer(outer).find((e) => /\.xlsx$/i.test(e.name));
  if (!entry) throw new Error('No .xlsx inside the NCUA ZIP');
  const book = zip.bytesFromBuffer(outer, entry);
  const list = zip.entriesFromBuffer(book);
  const read = (name) => { const e = list.find((x) => x.name === name); if (!e) throw new Error(`${name} missing`); return zip.textFromBuffer(book, e); };
  const sheet = (list.find((e) => e.name === 'xl/worksheets/sheet1.xml') || list.find((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)) || {}).name;
  if (!sheet) throw new Error('No worksheet in the NCUA list');
  const count = await addRows(xlsx.rows(read, sheet), add);
  return { count, url, file: entry.name };
}

module.exports = { PAGE, toRecord, addRows, importAll };
