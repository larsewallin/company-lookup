// FDIC insured banks: the FDIC BankFind institutions API (public domain, no key), active institutions only.
// Checked on 2026-12-18: 4,191 active institutions; fields include CERT (FDIC certificate number), NAME, ADDRESS,
// CITY, STALP, ZIP, WEBADDR, ESTYMD (mm/dd/yyyy), LEI, FED_RSSD, NAMEHCR (holding company) and REGAGNT (regulator).
'use strict';

const { getJson } = require('../http');

const API = 'https://api.fdic.gov/banks/institutions';
const FIELDS = 'CERT,NAME,ADDRESS,CITY,STALP,ZIP,WEBADDR,ESTYMD,LEI,FED_RSSD,NAMEHCR,REGAGNT';
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const date = (s) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean(s)); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };

function toRecord(d) {
  const number = clean(d.CERT); const name = clean(d.NAME);
  if (!number || !name) return null;
  const city = [clean(d.CITY), clean(d.STALP)].filter(Boolean).join(', ');
  const out = { number, name, status: 'active', status_label: 'Active FDIC-insured institution', incorporated: date(d.ESTYMD),
    registered_address: [clean(d.ADDRESS), [clean(d.CITY), clean(d.STALP), clean(d.ZIP)].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null,
    city: city || null, website: clean(d.WEBADDR) || null, lei: /^[A-Z0-9]{20}$/.test(clean(d.LEI)) ? clean(d.LEI) : null,
    extra: [['FDIC certificate', number], d.FED_RSSD ? ['Federal Reserve RSSD ID', clean(d.FED_RSSD)] : null,
      d.NAMEHCR ? ['Holding company (as listed)', clean(d.NAMEHCR)] : null, d.REGAGNT ? ['Primary regulator', clean(d.REGAGNT)] : null].filter(Boolean) };
  return out;
}

// All active institutions, 1,000 a page.
async function importAll(fetchFn, add) {
  let n = 0; let total = null;
  for (let offset = 0; total == null || offset < total; offset += 1000) {
    const d = await getJson(fetchFn, `${API}?filters=ACTIVE:1&fields=${FIELDS}&limit=1000&offset=${offset}&sort_by=CERT&sort_order=ASC`, { source: 'FDIC BankFind', timeoutMs: 60000 });
    if (!d || !Array.isArray(d.data)) throw new Error('FDIC API gave no data');
    total = d.meta && Number(d.meta.total);
    if (!Number.isFinite(total)) throw new Error('FDIC API gave no total');
    for (const x of d.data) { const r = toRecord(x.data || {}); if (r) { add(r); n++; } }
    if (!d.data.length) break;
  }
  return { count: n, total };
}

module.exports = { API, toRecord, importAll };
