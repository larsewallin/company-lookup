// Company-name lists: official lists that name companies but are not company registers (licensed banks, credit
// unions, ...). Tier "listed", below registers and GLEIF and above presence data. Rules: docs/name-lists.md.
//
// Each list is imported into the Blob store with the same index builder as the hosted-index registers, under
// lists/<code>/ (see api/bulk-import.js, ?list=<code>). A list record is shown in search with its own id
// "<code>:<number>" and opens a company card in the same layout as a register record, labelled "Listed in <list>.
// Not an official register record." with no verdict, flags or company status (Lars, 18 Dec 2026).
//
// Lists that name individuals (natural persons, sole traders, or people mixed with companies) are never imported.
'use strict';

const index = require('../bulk/index');
const { storeBase } = require('../blob');
const { record } = require('../registers/_common');
const { companyNameKey } = require('../names');
const fdic = require('./fdic');
const ncua = require('./ncua');

const ROOT = 'lists';
// library_id: the source's entry in the Trade Credit Monitor library (registry id), so the library can show that
// Company Lookup searches it.
const LISTS = [
  {
    code: 'us-fdic-banks', country: 'US', name: 'FDIC insured banks', publisher: 'Federal Deposit Insurance Corporation (FDIC)',
    category: 'FDIC-insured bank', licence: 'Public domain (US government work)', url: 'https://banks.data.fdic.gov/bankfind-suite/bankfind',
    library_id: 'us-fdic-bankfind-api', number_label: 'FDIC certificate', importer: fdic.importAll,
  },
  {
    code: 'us-ncua-credit-unions', country: 'US', name: 'NCUA federally insured credit unions', publisher: 'National Credit Union Administration (NCUA)',
    category: 'Federally insured credit union', licence: 'US government work (no copyright, 17 USC 105)', url: ncua.PAGE,
    library_id: 'us-ncua-credit-union-list', number_label: 'NCUA charter number', importer: ncua.importAll,
  },
];
const byCode = Object.fromEntries(LISTS.map((l) => [l.code, l]));
const notice = (l) => `Listed in ${l.name}. Not an official register record.`;
const ID_RE = /^([a-z]{2}-[a-z0-9-]+):(.+)$/i;

// "us-fdic-banks:3511" -> { list, number }
function parseId(id) {
  const m = ID_RE.exec(String(id || '').trim());
  if (!m) return null;
  const list = byCode[m[1].toLowerCase()];
  const number = list ? m[2].trim().replace(/[^0-9A-Za-z-]/g, '') : '';
  return list && number ? { list, number } : null;
}

// Search row: [number, name, active, incorporated, { city, lei }]
const rowOf = (r) => [r.number, r.name, r.status === 'active' ? 1 : 0, r.incorporated || null, { city: r.city || null, lei: r.lei || null }];

// Search every list of a country (or every list when no country is given). Lists not imported yet are skipped.
async function search(fetchFn, env, q, country = null, limit = 10) {
  const base = storeBase(env);
  if (!base) return [];
  const lists = LISTS.filter((l) => !country || l.country === country);
  const found = await Promise.all(lists.map((l) => index.search(fetchFn, base, l.code, q, limit, { root: ROOT }).catch(() => null)));
  const out = [];
  lists.forEach((l, i) => {
    for (const r of found[i] || []) {
      const x = r.extra || {};
      out.push({ id: `${l.code}:${r.number}`, tier: 'listed', source: l.name, list: l.code, category: l.category, name: r.name, country: l.country,
        city: x.city || null, number: r.number, status: r.status, notice: notice(l), ...(x.lei ? { lei: x.lei } : {}) });
    }
  });
  return out;
}

async function get(fetchFn, env, list, number) {
  const base = storeBase(env);
  if (!base) return null;
  return index.get(fetchFn, base, list.code, number, { root: ROOT });
}

async function manifest(fetchFn, env, list) {
  const base = storeBase(env);
  return base ? index.manifest(fetchFn, base, list.code, ROOT) : null;
}

// A list record as a register-shaped record (lib/registers/_common.js), so the same card builder can use it.
function asRecord(list, r) {
  return record({
    register: { name: list.name, number: r.number, url: list.url },
    legal_name: r.name,
    legal_form: r.legal_form || null,
    status: 'active',
    status_label: r.status_label || 'On the list',
    incorporated: r.incorporated || null,
    registered_address: r.registered_address || null,
    website: r.website || null,
    extra: r.extra || [[list.number_label, r.number]],
    officers: [],
  });
}

// Strong link from a list record to a legal entity: the list prints the entity's LEI (lists/README rules: the same
// register number, an LEI, or the same website domain with a similar name).
const strongLink = (r) => (r && r.lei ? { id: `lei:${r.lei}`, evidence: 'LEI printed on the list' } : null);

// "Listed in" entries for a legal-entity card: list records whose LEI is the card's LEI (strong), and records with the
// same name key in the same country (probable: shown as "possibly listed", never merged).
async function listedFor(fetchFn, env, card) {
  const country = card.identity && card.identity.country;
  const name = card.identity && card.identity.legal_name;
  if (!country || !name || !LISTS.some((l) => l.country === country)) return { listed_in: [], possibly_listed_in: [] };
  const key = companyNameKey(name);
  const hits = (await search(fetchFn, env, name, country, 5)).filter((h) => companyNameKey(h.name) === key);
  const lei = card.ids && card.ids.lei;
  const listed = []; const possible = [];
  for (const h of hits.slice(0, 5)) {
    const r = await get(fetchFn, env, byCode[h.list], h.number).catch(() => null);
    const item = { id: h.id, list: h.source, category: h.category, number: h.number, notice: h.notice };
    if (lei && r && r.lei === lei) listed.push({ ...item, evidence: 'LEI printed on the list' }); else possible.push(item);
  }
  return { listed_in: listed, possibly_listed_in: possible };
}

module.exports = { LISTS, byCode, ROOT, ID_RE, parseId, search, get, manifest, asRecord, strongLink, listedFor, notice, rowOf };
