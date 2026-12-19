'use strict';
// Company-name lists (lib/lists) and the Iowa register import.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const lists = require('../lib/lists');
const generic = require('../lib/bulk/generic');
const S = Object.fromEntries(generic.load().map((s) => [s.code, s]));
const index = require('../lib/bulk/index');
const { createImport } = require('../api/bulk-import');
const { createHandlers } = require('../lib/handlers');

const TOKEN = 'vercel_blob_rw_AbCdStore1_secret';
const PUBLIC = 'https://abcdstore1.public.blob.vercel-storage.com';
const ENV = { BLOB_READ_WRITE_TOKEN: TOKEN };
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

function fakeBlob(routes = {}) {
  const store = new Map();
  const clock = Date.parse('2026-12-18T12:00:00Z');
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const ok = (obj) => json(200, obj);
    if (u.host === 'vercel.com' && u.pathname === '/api/blob/' && init.method === 'PUT') {
      const p = u.searchParams.get('pathname'); store.set(p, { body: init.body, uploadedAt: new Date(clock).toISOString() });
      return ok({ url: `${PUBLIC}/${p}`, pathname: p });
    }
    if (u.host === 'vercel.com' && u.pathname === '/api/blob' && !init.method) {
      const pre = u.searchParams.get('prefix');
      return ok({ blobs: [...store].filter(([p]) => p.startsWith(pre)).map(([p, v]) => ({ pathname: p, url: `${PUBLIC}/${p}`, uploadedAt: v.uploadedAt })), hasMore: false });
    }
    if (u.host === 'vercel.com' && u.pathname === '/api/blob/delete') { JSON.parse(init.body).urls.forEach((x) => store.delete(new URL(x).pathname.slice(1))); return ok({}); }
    if (u.origin === PUBLIC) {
      const v = store.get(u.pathname.slice(1));
      return v ? { ok: true, status: 200, json: async () => JSON.parse(v.body), text: async () => v.body } : json(404, {});
    }
    for (const [k, v] of Object.entries(routes)) if (url.includes(k)) return v(url, init);
    return json(404, {});
  };
  return { store, fetchFn, now: () => clock };
}
const mres = () => ({ statusCode: 200, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = JSON.parse(b); } });

const FDIC_ROWS = [
  { CERT: 3511, NAME: 'Wells Fargo Bank, National Association', ADDRESS: '3201 N 4th Ave', CITY: 'Sioux Falls', STALP: 'SD', ZIP: '57104', WEBADDR: 'www.wellsfargo.com', ESTYMD: '01/01/1870', LEI: 'KB1H1DSPRFMYMCUFXT09', FED_RSSD: '451965', NAMEHCR: 'WELLS FARGO&COMPANY', REGAGNT: 'OCC' },
  { CERT: 10004, NAME: 'Ergo Bank', ADDRESS: '1 Main St', CITY: 'Markesan', STALP: 'WI', ZIP: '53946', WEBADDR: 'www.ergobank.com', ESTYMD: '01/20/1910', FED_RSSD: '599643', REGAGNT: 'FDIC' },
];
const fdicRoute = () => ({ 'api.fdic.gov/banks/institutions': (url) => {
  const offset = Number(new URL(url).searchParams.get('offset'));
  return json(200, { meta: { total: FDIC_ROWS.length }, data: offset ? [] : FDIC_ROWS.map((d) => ({ data: d })) });
} });

test('Settings files: every source passes the checks; the due cron picks the most overdue', async () => {
  assert.ok(require('../vercel.json').crons.some((c) => c.path === '/api/bulk-import?due=1'), 'the due cron is scheduled');
  const { dueSource } = require('../api/bulk-import');
  const day = 86400e3; const nowMs = Date.parse('2026-12-19T00:00:00Z');
  const uploaded = { 'lists/a-new/': null, 'lists/b-old/': nowMs - 40 * day, 'lists/c-fresh/': nowMs - 5 * day, 'bulk/zzzz/': nowMs - 35 * day };
  const fetchFn = async (url) => {
    const pre = new URL(url).searchParams.get('prefix').replace('manifest.json', '');
    const at = uploaded[pre];
    return json(200, { blobs: at == null ? [] : [{ pathname: pre + 'manifest.json', url: 'x', uploadedAt: new Date(at).toISOString() }], hasMore: false });
  };
  const src = (code, kind = 'list') => ({ code, kind });
  assert.equal((await dueSource(fetchFn, { token: TOKEN, storeId: 'abcdstore1' }, nowMs, [src('c-fresh'), src('b-old'), src('a-new')])).code, 'a-new');
  assert.equal((await dueSource(fetchFn, { token: TOKEN, storeId: 'abcdstore1' }, nowMs, [src('c-fresh'), src('b-old'), src('zzzz', 'register')])).code, 'b-old');
  assert.equal(await dueSource(fetchFn, { token: TOKEN, storeId: 'abcdstore1' }, nowMs, [src('c-fresh')]), null);
  assert.deepEqual(generic.load().map((s) => `${s.code}.json`).sort(), generic.filesInFolder(), 'sources/index.js lists every settings file');
  assert.throws(() => generic.check({ ...S['us-fdic-banks'], names_individuals: true }), /names_individuals must be false/);
  assert.throws(() => generic.check({ ...S['us-fdic-banks'], names_individuals: undefined }), /names_individuals must be false/);
  assert.throws(() => generic.check({ ...S['us-fdic-banks'], category: '' }), /needs a category/);
});

test('General importer, JSON pages (FDIC): records with certificate number, LEI, website and dates', async () => {
  const got = []; const info = await generic.run(async (u) => fdicRoute()['api.fdic.gov/banks/institutions'](u), { ...S['us-fdic-banks'], expected_min: 1 }, (r) => got.push(r));
  assert.equal(info.count, 2);
  assert.deepEqual(got.map((r) => [r.number, r.lei || null, r.incorporated, r.city]), [['3511', 'KB1H1DSPRFMYMCUFXT09', '1870-01-01', 'Sioux Falls, SD'], ['10004', null, '1910-01-20', 'Markesan, WI']]);
  assert.equal(got[0].registered_address, '3201 N 4th Ave, Sioux Falls SD 57104');
  assert.deepEqual(got[0].extra[0], ['FDIC certificate', '3511']);
  await assert.rejects(generic.run(async (u) => fdicRoute()['api.fdic.gov/banks/institutions'](u), S['us-fdic-banks'], () => {}), /Only 2 records \(expected at least 3500\)/);
});

test('General importer, rows (NCUA): header found after title rows; blank rows skipped; codes mapped', () => {
  const header = ['Charter number', 'Year and quarter', 'Credit Union name', 'Street \n(Mailing address)', 'City \n(Mailing address)', 'State (Mailing address)', 'Zip code (Mailing address)', 'Credit Union type', 'NCUA region', 'Low-income designation', 'Members', 'Total assets'];
  const make = generic.reader(header);
  const s = S['us-ncua-credit-unions'];
  const x = generic.toRecord(s, make(['1', '2026.3', 'MORRIS SHEPPARD TEXARKANA', '419 W 4TH ST', 'TEXARKANA', 'TX', '75501', 'FCU', '2', 'Yes', '1244', '13632539']));
  assert.equal(x.number, '1');
  assert.equal(x.legal_form, 'Federal credit union');
  assert.equal(x.registered_address, '419 W 4TH ST, TEXARKANA TX 75501');
  assert.deepEqual(x.extra[2], ['Members', '1,244']);
  assert.equal(generic.toRecord(s, make(['', '', '', '', '', '', '', '', '', '', '', ''])), null);
});

test('General importer, CSV in a ZIP (Iowa register): columns by name; registered agents never read', async () => {
  const csv = 'corp_number,legal_name,corporation_type,effective_date,registered_agent,ra_address_1,ra_address_2,ra_city,ra_state,ra_zip,ra_latitude,ra_longitude,ra_location,home_office,ho_address_1,ho_address_2,ho_city,ho_state,ho_zip,ho_country,ho_latitude,ho_longitude,ho_location\n'
    + '662502,!MPACT LTD CO,34 - DOMESTIC LIMITED LIABILITY COMPANY,2021-03-26,ROB VILLARS,312 CARTER ST,,SHENANDOAH,IA,51601,40.7,-95.3,POINT(-95.3 40.7),,312 EAST CARTER STREET,,SHENANDOAH,IA,51601,USA,40.7,-95.3,POINT(-95.3 40.7)\n';
  // A stored (uncompressed) ZIP with one entry.
  const name = Buffer.from('rows.csv'); const data = Buffer.from(csv);
  const crc = zlib.crc32 ? zlib.crc32(data) : 0;
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
  const cdOff = local.length + name.length + data.length; const cdLen = cd.length + name.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cdLen, 12); end.writeUInt32LE(cdOff, 16);
  const file = Buffer.concat([local, name, data, cd, name, end]);
  const fetchFn = async () => ({ ok: true, status: 200, headers: { get: () => String(file.length) }, arrayBuffer: async () => file });
  const got = []; await generic.run(fetchFn, { ...S.usia, expected_min: 1 }, (r) => got.push(r));
  assert.deepEqual(got, [{ number: '662502', name: '!MPACT LTD CO', status: 'active', status_label: 'Active', legal_form: 'Domestic limited liability company',
    incorporated: '2021-03-26', registered_address: '312 EAST CARTER STREET, SHENANDOAH IA 51601', city: 'SHENANDOAH, IA' }]);
});

test('List import: ?list=us-fdic-banks builds lists/us-fdic-banks/; search, card and ids work', async () => {
  S['us-fdic-banks'].expected_min = 1; // the fixture has 2 banks
  const b = fakeBlob(fdicRoute());
  const res = mres();
  await createImport({ fetchFn: b.fetchFn, blobFetch: b.fetchFn, env: ENV, now: b.now })({ query: { list: 'us-fdic-banks' } }, res);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.count, 2);
  assert.equal(res.body.library_id, 'us-fdic-bankfind-api');
  assert.ok(b.store.has('lists/us-fdic-banks/manifest.json'));
  const unknown = mres(); await createImport({ fetchFn: b.fetchFn, blobFetch: b.fetchFn, env: ENV, now: b.now })({ query: { list: 'nope' } }, unknown);
  assert.equal(unknown.statusCode, 404);
  index._resetManifests();

  const hits = await lists.search(b.fetchFn, ENV, 'ergo bank', 'US');
  assert.deepEqual(hits.map((h) => [h.id, h.tier, h.city]), [['us-fdic-banks:10004', 'listed', 'Markesan, WI']]);
  assert.match(hits[0].notice, /Not an official register record/);
  assert.deepEqual(await lists.search(b.fetchFn, ENV, 'ergo bank', 'GB'), [], 'other countries: no US lists');
  assert.deepEqual(lists.parseId('us-fdic-banks:10004').number, '10004');
  assert.equal(lists.parseId('gb:01234567'), null);
  assert.equal(lists.parseId('xx-unknown:1'), null);

  // A list-only record: same card layout, no verdict, no company status, labelled.
  const NOW = new Date('2026-12-18T12:00:00Z');
  const h = createHandlers({ fetchFn: b.fetchFn, env: ENV, now: () => NOW });
  const r = mres();
  await h.company({ method: 'GET', query: { id: 'us-fdic-banks:10004' }, headers: {}, socket: {} }, r);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(r.body.tier, 'listed');
  assert.equal(r.body.verdict, null);
  assert.deepEqual(r.body.flags, []);
  assert.equal(r.body.identity.status, null);
  assert.equal(r.body.identity.legal_name, 'Ergo Bank');
  assert.equal(r.body.listed.category, 'FDIC-insured bank');
  assert.match(r.body.notice, /^Listed in FDIC insured banks\. Not an official register record\.$/);
  assert.ok(r.body.gaps.some((g) => /Not found in an official register/.test(g)));
  // Unknown number: 404.
  const r404 = mres(); await h.company({ method: 'GET', query: { id: 'us-fdic-banks:999' }, headers: {}, socket: {} }, r404);
  assert.equal(r404.statusCode, 404);

  // Search: the list record follows the legal entities in `listed`.
  const s = mres(); await h.search({ method: 'GET', query: { q: 'Ergo Bank', country: 'US' }, headers: {}, socket: {} }, s);
  assert.equal(s.statusCode, 200, JSON.stringify(s.body));
  assert.deepEqual(s.body.listed.map((x) => [x.id, x.linked_entity]), [['us-fdic-banks:10004', null]]);
});

test('List record that prints an LEI opens the legal entity card, which lists it under listed_in', async () => {
  S['us-fdic-banks'].expected_min = 1;
  const LEI = 'KB1H1DSPRFMYMCUFXT09';
  const gleifRecord = { data: { id: LEI, attributes: { lei: LEI, entity: { legalName: { name: 'Wells Fargo Bank, National Association' }, legalAddress: { addressLines: ['101 N Phillips Ave'], city: 'Sioux Falls', region: 'US-SD', country: 'US', postalCode: '57104' }, headquartersAddress: { addressLines: ['101 N Phillips Ave'], city: 'Sioux Falls', country: 'US' }, status: 'ACTIVE', legalForm: { id: 'XXXX' }, otherNames: [] }, registration: { status: 'ISSUED' } }, relationships: {} } };
  const b = fakeBlob({ ...fdicRoute(), [`api.gleif.org/api/v1/lei-records/${LEI}`]: (u) => (/(direct|ultimate)-(parent|children)|relationship/.test(u) ? json(404, {}) : json(200, gleifRecord)) });
  await createImport({ fetchFn: b.fetchFn, blobFetch: b.fetchFn, env: ENV, now: b.now })({ query: { list: 'us-fdic-banks' } }, mres());
  index._resetManifests();
  const h = createHandlers({ fetchFn: b.fetchFn, env: ENV, now: () => new Date('2026-12-18T12:00:00Z') });
  const r = mres();
  await h.company({ method: 'GET', query: { id: 'us-fdic-banks:3511' }, headers: {}, socket: {} }, r);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(r.body.id, `lei:${LEI}`);
  assert.deepEqual((r.body.listed_in || []).map((x) => [x.id, x.evidence]), [['us-fdic-banks:3511', 'LEI printed on the list']]);
  assert.ok(r.body.sources.some((x) => x.name === 'FDIC insured banks'));
});
