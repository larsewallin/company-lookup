#!/usr/bin/env node
// Scope check for factory pull requests (branches factory/*), written by Trade Credit Monitor's factory runs.
// They may only add or change source settings files: sources/<code>.json and the list in sources/index.js.
// Any other file (code, tests, docs, workflows, package files) fails the check. The rule that a source must not
// name individuals is enforced by lib/bulk/generic.js check() and npm test; this check keeps runs from changing it.
// Lars can let one pull request through by adding the label scope-ok.
//
// Usage in CI: GITHUB_TOKEN=... node scripts/factory-scope.js <owner/repo> <pr number>
// Local: node scripts/factory-scope.js --files path1 path2 ...

const ALLOWED = [/^sources\/[a-z0-9-]+\.json$/, /^sources\/index\.js$/];

const outOfScope = (paths) => paths.filter((p) => !ALLOWED.some((re) => re.test(p)));

async function gh(token, url) {
  const out = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/${url}${url.includes('?') ? '&' : '?'}per_page=100&page=${page}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' },
    });
    if (!res.ok) throw new Error(`GitHub ${res.status} for ${url}`);
    const body = await res.json();
    if (!Array.isArray(body)) return body;
    out.push(...body);
    if (body.length < 100) return out;
  }
}

async function main(argv) {
  if (argv[0] === '--files') {
    const bad = outOfScope(argv.slice(1));
    bad.forEach((p) => console.log(`${p}: not a file factory runs may change`));
    process.exit(bad.length ? 1 : 0);
  }
  const [repo, number] = argv;
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !number || !token) {
    console.error('usage: GITHUB_TOKEN=... node scripts/factory-scope.js <owner/repo> <pr number>');
    process.exit(2);
  }
  const pr = await gh(token, `repos/${repo}/pulls/${number}`);
  if (!/^factory\//.test(pr.head.ref)) return console.log(`${pr.head.ref} is not a factory branch: nothing to check.`);
  if ((pr.labels || []).some((l) => l.name === 'scope-ok')) return console.log('Label scope-ok: Lars let this pull request through.');
  const files = (await gh(token, `repos/${repo}/pulls/${number}/files`)).map((f) => f.filename);
  const bad = outOfScope(files);
  if (!bad.length) return console.log(`All ${files.length} changed files are source settings files.`);
  console.log(`${bad.length} file(s) outside sources/ changed:`);
  bad.forEach((p) => console.log(`::error file=${p}::factory runs may only change files in sources/`));
  console.log('Fix it in the next run, or Lars adds the label scope-ok to let it through.');
  process.exit(1);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(2);
  });
}

module.exports = { outOfScope };
