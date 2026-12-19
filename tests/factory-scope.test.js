const test = require('node:test');
const assert = require('node:assert');
const { outOfScope } = require('../scripts/factory-scope');

test('factory pull requests may only change source settings files', () => {
  assert.deepStrictEqual(outOfScope(['sources/us-fdic-banks.json', 'sources/index.js']), []);
  assert.deepStrictEqual(
    outOfScope(['sources/x.json', 'lib/bulk/generic.js', '.github/workflows/factory-scope.yml', 'sources/../lib/a.json', 'package.json']),
    ['lib/bulk/generic.js', '.github/workflows/factory-scope.yml', 'sources/../lib/a.json', 'package.json']
  );
});
