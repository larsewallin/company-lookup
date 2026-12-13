'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { companyNameKey } = require('../lib/names');
const cases = require('./fixtures/name-key-cases.json');

test('shared company name key: every fixture case', () => {
  for (const [input, want] of cases.cases) assert.equal(companyNameKey(input), want, input);
});
