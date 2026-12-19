// The general importer: one settings file per source in sources/<code>.json, no code per source.
// Format: docs/sources.md. A source that needs more than this (logins, several joined files) keeps its own importer.
'use strict';

const fs = require('fs');
const path = require('path');
const { rows: csvRows } = require('./csv');
const xlsx = require('./xlsx');
const zip = require('./zip');
const { getJson } = require('../http');
const { userAgent } = require('../ua');

const DIR = path.join(__dirname, '..', '..', 'sources');
const CODE = /^[a-z]{2}(-[a-z0-9]+)*$|^[a-z]{4}$/;

// ---------- settings ----------

function check(s, file = '') {
  const err = (m) => { throw new Error(`${file || s.code}: ${m}`); };
  for (const k of ['code', 'kind', 'country', 'name', 'publisher', 'licence', 'url', 'fetch', 'columns']) if (s[k] == null || s[k] === '') err(`missing ${k}`);
  if (!CODE.test(s.code)) err(`bad code ${s.code}`);
  if (!['list', 'register'].includes(s.kind)) err('kind must be "list" or "register"');
  if (!/^[A-Z]{2}$/.test(s.country)) err('country must be ISO alpha-2');
  // Lists and registers that name individuals are never imported (Lars, 18 Dec 2026).
  if (s.names_individuals !== false) err('names_individuals must be false: sources that name individuals are not imported');
  if (!['csv', 'xlsx', 'json', 'json-pages'].includes(s.fetch.format)) err(`unknown fetch.format ${s.fetch.format}`);
  if (!s.fetch.url && !(s.fetch.page && s.fetch.link)) err('fetch needs url, or page and link');
  if (!s.columns.number || !s.columns.name) err('columns.number and columns.name are required');
  if (s.kind === 'list' && !s.category) err('a list needs a category');
  return s;
}

let cached = null;
// The settings files, from sources/index.js (one require per file, so they are bundled with the functions).
function load() {
  if (!cached) cached = require('../../sources').map((s) => check(s, `${s.code}.json`));
  return cached;
}
// The .json files actually in the folder (for the test that index.js lists them all).
const filesInFolder = () => fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

// ---------- reading values ----------

const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const norm = (h) => clean(h).replace(/^\uFEFF/, '').toLowerCase();
// A column spec is a header name, or { column, ... } with a transform. Header names match case-insensitively, and a
// header that starts with the name also matches ("City (Mailing address)" for "City").
function columnIndex(header, name) {
  const n = norm(name);
  let i = header.findIndex((h) => norm(h) === n);
  if (i < 0) i = header.findIndex((h) => norm(h).startsWith(n));
  return i;
}
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const specCol = (spec) => (isObj(spec) ? spec.column : spec);

function date(v, fmt) {
  const s = clean(v); if (!s) return null;
  let m;
  if (fmt === 'excel') return xlsx.excelDate(s);
  if (fmt === 'yyyy-mm-dd' && (m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
  if (fmt === 'mm/dd/yyyy' && (m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  if (fmt === 'dd/mm/yyyy' && (m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (fmt === 'yyyymmdd' && (m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function transform(raw, spec) {
  let v = clean(raw);
  if (!isObj(spec) || !v) return v || null;
  if (spec.strip) v = v.replace(new RegExp(spec.strip), '').trim();
  if (spec.map) v = spec.map[v] != null ? spec.map[v] : v;
  if (spec.date) return date(v, spec.date);
  if (spec.format === 'integer') { const n = Number(String(v).replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : v; }
  if (spec.case === 'sentence') v = v.charAt(0).toUpperCase() + v.slice(1).toLowerCase();
  return v || null;
}

// An accessor over one row: get(spec) for a column spec; join(parts) for ["a", ["b", "c"]] -> "a, b c".
function accessor(raw) {
  const get = (spec) => transform(raw(specCol(spec)), spec);
  const join = (parts, sep = ', ') => (Array.isArray(parts) ? parts.map((p) => (Array.isArray(p) ? join(p, ' ') : get(p))).filter(Boolean).join(sep) : get(parts)) || null;
  return { get, join };
}
// Table rows: columns by header name.
function reader(header) {
  const idx = new Map();
  const at = (name) => { if (!idx.has(name)) idx.set(name, columnIndex(header, name)); return idx.get(name); };
  return (row) => accessor((name) => { const i = at(name); return i < 0 ? null : row[i]; });
}
// JSON items: columns by key (case-insensitive).
function objectReader(obj) {
  const o = obj || {};
  const keys = Object.keys(o);
  return accessor((name) => { if (name in o) return o[name]; const k = keys.find((x) => norm(x) === norm(name)); return k ? o[k] : null; });
}

// The columns that must exist in the header row: number and name (the others are optional).
const required = (s) => [specCol(s.columns.number), specCol(s.columns.name)];

function toRecord(s, r) {
  const c = s.columns;
  const number = clean(r.get(c.number)).replace(/\.0+$/, '');
  const name = r.get(c.name);
  if (!number || !name) return null;
  if (s.number_pattern && !new RegExp(s.number_pattern).test(number)) return null;
  if (s.filter) {
    for (const [col, rule] of Object.entries(s.filter)) {
      const v = clean(r.get(col));
      if (rule.in && !rule.in.includes(v)) return null;
      if (rule.not_in && rule.not_in.includes(v)) return null;
    }
  }
  const out = { number, name, status: 'active', status_label: (c.status && r.get(c.status)) || s.status_label || 'Listed' };
  if (c.status_active) out.status = new RegExp(c.status_active.pattern, 'i').test(clean(r.get(c.status_active.column))) ? 'active' : 'inactive';
  const opt = { legal_form: c.legal_form, incorporated: c.incorporated, website: c.website };
  for (const [k, spec] of Object.entries(opt)) if (spec) { const v = r.get(spec); if (v) out[k] = v; }
  if (c.lei) { const v = clean(r.get(c.lei)).toUpperCase(); if (/^[A-Z0-9]{20}$/.test(v)) out.lei = v; }
  if (c.address) { const v = r.join(c.address); if (v) out.registered_address = v; }
  if (c.city) { const v = r.join(c.city); if (v) out.city = v; }
  const extra = (s.extra || []).map(([label, spec]) => [label, r.get(spec)]).filter(([, v]) => v);
  if (extra.length) out.extra = extra;
  return out;
}

// ---------- fetching ----------

async function* textOf(res, encoding) {
  const dec = new TextDecoder(encoding || 'utf-8');
  for await (const chunk of res.body) yield dec.decode(chunk, { stream: true });
  const tail = dec.decode(); if (tail) yield tail;
}

async function fileUrl(fetchFn, f) {
  if (f.url) return f.url;
  const r = await fetchFn(f.page, { headers: { 'User-Agent': userAgent() } });
  const html = await r.text();
  const m = new RegExp(f.link).exec(html);
  if (!m) throw new Error(`No file linked from ${f.page} (HTTP ${r.status})`);
  return new URL(m[0].replace(/&amp;/g, '&'), f.page).href;
}

// Rows (arrays) of a CSV or XLSX source, header row first.
async function* tableRows(fetchFn, f, url) {
  const maxBytes = (f.max_mb || 250) * 1e6;
  if (f.zip || f.format === 'xlsx') {
    // Read whole: many servers have no Range support, and an .xlsx is itself a ZIP.
    const buf = await zip.fetchWhole(fetchFn, url, maxBytes);
    let book = buf; let entryText = null;
    if (f.zip) {
      const e = zip.entriesFromBuffer(buf).find((x) => new RegExp(f.zip, 'i').test(x.name));
      if (!e) throw new Error(`No entry matching ${f.zip} in ${url.split('?')[0].split('/').pop()}`);
      if (f.format === 'xlsx') book = zip.bytesFromBuffer(buf, e); else entryText = zip.textFromBuffer(buf, e, f.encoding || 'utf-8');
    }
    if (f.format === 'xlsx') {
      const list = zip.entriesFromBuffer(book);
      const read = (name) => { const e = list.find((x) => x.name === name); if (!e) throw new Error(`${name} missing`); return zip.textFromBuffer(book, e); };
      const sheet = f.sheet || (list.find((e) => e.name === 'xl/worksheets/sheet1.xml') || list.find((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)) || {}).name;
      if (!sheet) throw new Error('No worksheet in the file');
      yield* xlsx.rows(read, sheet);
      return;
    }
    yield* csvRows(entryText, f.delimiter || ',', { quotes: f.quotes !== false });
    return;
  }
  const res = await fetchFn(url, { headers: { 'User-Agent': userAgent() } });
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}): ${url.split('?')[0].split('/').pop()}`);
  yield* csvRows(textOf(res, f.encoding), f.delimiter || ',', { quotes: f.quotes !== false });
}

const pick = (o, p) => (p ? String(p).split('.').reduce((x, k) => (x == null ? x : x[k]), o) : o);

// Items (objects) of a JSON source; columns are object keys.
async function* jsonItems(fetchFn, f, url) {
  if (f.format === 'json') {
    const d = await getJson(fetchFn, url, { source: 'source', timeoutMs: 60000, headers: { 'User-Agent': userAgent() } });
    for (const x of pick(d, f.items) || []) yield pick(x, f.item);
    return;
  }
  const size = f.page_size || 1000; let total = null;
  for (let offset = 0; total == null || offset < total; offset += size) {
    const d = await getJson(fetchFn, url.replace('{limit}', size).replace('{offset}', offset), { source: 'source', timeoutMs: 60000, headers: { 'User-Agent': userAgent() } });
    const items = pick(d, f.items);
    if (!Array.isArray(items)) throw new Error('The API gave no items');
    total = Number(pick(d, f.total));
    if (!Number.isFinite(total)) throw new Error('The API gave no total');
    for (const x of items) yield pick(x, f.item);
    if (!items.length) break;
  }
}

// Runs one source: add(record) for each record kept. Returns { count, url, ... } for the manifest.
async function run(fetchFn, s, add) {
  const f = s.fetch;
  const url = await fileUrl(fetchFn, f);
  let n = 0; let seen = 0;
  if (f.format === 'json' || f.format === 'json-pages') {
    for await (const item of jsonItems(fetchFn, f, url)) {
      seen++;
      const x = toRecord(s, objectReader(item)); if (x) { add(x); n++; }
    }
  } else {
    let make = null;
    const need = required(s);
    for await (const row of tableRows(fetchFn, f, url)) {
      if (!make) {
        // The header is the first row that has the number and name columns (title rows before it are skipped).
        if (need.every((c) => columnIndex(row, c) >= 0)) make = reader(row);
        continue;
      }
      seen++;
      const x = toRecord(s, make(row)); if (x) { add(x); n++; }
    }
    if (!make) throw new Error(`Header row not found (looked for ${need.join(', ')})`);
  }
  if (s.expected_min && n < s.expected_min) throw new Error(`Only ${n} records (expected at least ${s.expected_min}); the file may have changed`);
  return { count: n, rows: seen, url };
}

module.exports = { DIR, load, filesInFolder, tableRows, check, run, toRecord, reader, objectReader, columnIndex, date, transform };
