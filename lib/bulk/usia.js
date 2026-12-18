// Iowa: Secretary of State "Active Iowa Business Entities" (Iowa Data Hub dataset 554, CC BY 4.0), monthly.
// The rows.csv address answers with a ZIP holding one CSV. Layout checked on 2026-12-18 (354,369 rows):
//   corp_number, legal_name, corporation_type ("34 - DOMESTIC LIMITED LIABILITY COMPANY"), effective_date (yyyy-mm-dd),
//   registered_agent, ra_address_1, ra_address_2, ra_city, ra_state, ra_zip, ra_latitude, ra_longitude, ra_location,
//   home_office, ho_address_1, ho_address_2, ho_city, ho_state, ho_zip, ho_country, ho_latitude, ho_longitude, ho_location
// Every row is an active business entity (Iowa registers no sole proprietors). Registered agents are often private
// persons, so the agent columns are not kept; the address kept is the home office.
'use strict';

const { rows } = require('./csv');

const URL = 'https://idh-be.iowa.gov/api/v1/datasets/554/rows.csv';
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
// "34 - DOMESTIC LIMITED LIABILITY COMPANY" -> "Domestic limited liability company"
const form = (s) => { const x = clean(s).replace(/^\d+\s*-\s*/, '').toLowerCase(); return x ? x.charAt(0).toUpperCase() + x.slice(1) : null; };

function row(f, col) {
  const number = clean(f[col.corp_number]).replace(/\D/g, ''); const name = clean(f[col.legal_name]);
  if (!number || !name) return null;
  const date = clean(f[col.effective_date]);
  const city = clean(f[col.ho_city]); const state = clean(f[col.ho_state]);
  const addr = [clean(f[col.ho_address_1]), clean(f[col.ho_address_2]), [city, state, clean(f[col.ho_zip])].filter(Boolean).join(' '),
    clean(f[col.ho_country]) && clean(f[col.ho_country]) !== 'USA' ? clean(f[col.ho_country]) : ''].filter(Boolean).join(', ');
  const out = { number, name, legal_form: form(f[col.corporation_type]), status: 'active', status_label: 'Active',
    incorporated: /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : null };
  if (addr) out.registered_address = addr;
  if (city) out.city = state ? `${city}, ${state}` : city;
  return out;
}

async function addFile(chunks, add) {
  let col = null; let n = 0;
  for await (const f of rows(chunks)) {
    if (!col) {
      col = Object.fromEntries(f.map((h, i) => [clean(h).replace(/^\uFEFF/, ''), i]));
      for (const k of ['corp_number', 'legal_name', 'corporation_type', 'effective_date', 'ho_city']) if (!(k in col)) throw new Error(`Iowa file has no ${k} column`);
      continue;
    }
    const x = row(f, col); if (x) { add(x); n++; }
  }
  return n;
}

module.exports = { URL, addFile, row };
