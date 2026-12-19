#!/usr/bin/env node
// Try a source before writing or merging its settings file. Reads the real file; writes nothing.
//
//   node scripts/try-source.js peek <url> [--zip <regex>] [--format csv|xlsx|json] [--delimiter ';'] [--encoding latin1]
//       The header and the first rows, to see the column names (ZIP: also the entries in it).
//   node scripts/try-source.js run sources/<code>.json
//       Runs the settings file: record count, 5 sample records, and records whose name has no company word
//       (a sample to look at for individuals: sole traders, owners, contacts). Prints JSON.
//
// Needs internet access to the publisher (the factory runs it in a Vercel sandbox).
'use strict';

const path = require('path');
const generic = require('../lib/bulk/generic');
const zip = require('../lib/bulk/zip');

// Words that mark a company or other organisation in many languages. A name without any is not necessarily a person,
// but a list where many names lack them must be looked at by eye.
const ORG = /\b(inc|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|lp|llp|pllc|pc|gmbh|ag|kg|ohg|ug|mbh|e\.?v|eg|se|sa|s\.a|sas|sarl|srl|s\.r\.l|spa|s\.p\.a|bv|b\.v|nv|n\.v|ab|as|a\/s|asa|oy|oyj|aps|kft|zrt|sp\.? z o\.?o|s\.?a\.?c|ltda|sl|s\.l|sccl|pty|pvt|bhd|sdn|kk|k\.k|jsc|ojsc|pjsc|ooo|zao|tov|d\.o\.o|a\.d|bank|trust|group|holdings?|association|cooperative|co-?op|credit union|university|college|school|hospital|clinic|foundation|society|church|council|authority|agency|institute|services|partners|enterprises?|industries|international|trading|systems|solutions|technologies|capital|investments?|insurance|assurance|securities|fund|federal|national|state|city|county|municipal|district)\b/i;

async function peek(url, opt) {
  const res = { url };
  const maxBytes = 250e6;
  if (opt.zip || opt.format === 'xlsx' || /\.(zip|xlsx)(\?|$)/i.test(url)) {
    const buf = await zip.fetchWhole(fetch, url, maxBytes);
    const entries = zip.entriesFromBuffer(buf);
    res.bytes = buf.length;
    res.entries = entries.slice(0, 30).map((e) => `${e.name} (${e.size} bytes)`);
  }
  const s = { code: 'peek', kind: 'list', fetch: { url, format: opt.format || (/\.xlsx(\?|$)/i.test(url) ? 'xlsx' : 'csv'), zip: opt.zip, delimiter: opt.delimiter, encoding: opt.encoding } };
  const rows = [];
  if (s.fetch.format === 'json') {
    res.sample = await (await fetch(url)).text().then((x) => x.slice(0, 3000));
  } else {
    // Read the first rows through the general importer's own reader (header detection is left to the reader).
    const it = generic.tableRows(fetch, s.fetch, url);
    for await (const r of it) { rows.push(r); if (rows.length >= 8) break; }
    res.rows = rows;
  }
  return res;
}

async function run(file) {
  const s = generic.check(require(path.resolve(file)), path.basename(file));
  const sample = []; const noOrgWord = []; let n = 0;
  const t = Date.now();
  const info = await generic.run(fetch, { ...s, expected_min: 0 }, (r) => {
    n++;
    if (sample.length < 5) sample.push(r);
    if (!ORG.test(r.name) && noOrgWord.length < 40) noOrgWord.push(r.name);
  });
  return { code: s.code, kind: s.kind, count: info.count, rows_read: info.rows, url: info.url, seconds: Math.round((Date.now() - t) / 1000),
    expected_min: s.expected_min || null, sample, names_without_a_company_word: noOrgWord };
}

(async () => {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  const opt = {};
  for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = rest[i + 1];
  if (cmd === 'peek' && arg) console.log(JSON.stringify(await peek(arg, opt), null, 1));
  else if (cmd === 'run' && arg) console.log(JSON.stringify(await run(arg), null, 1));
  else { console.error('Usage: node scripts/try-source.js peek <url> [--zip re] [--format f] | run sources/<code>.json'); process.exit(2); }
})().catch((e) => { console.error(`Failed: ${e.message}`); process.exit(1); });
