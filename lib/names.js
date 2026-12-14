// The company name key (version 1, 13 Dec 2026): the one way Company Lookup and Trade Credit Monitor clean a company
// name before comparing it, so the same company gets the same key in both. Trade Credit Monitor keeps an identical
// copy (src/lib/companyName.ts); both are tested against tests/fixtures/name-key-cases.json, which must be the same
// file in both repositories. Change the rules only together, and bump the version.
//
//   1. Lower case; accents removed (é -> e); dots removed ("S.A." -> "sa"); "A/S" and "S/A" joined; "&" read as "and".
//   2. Everything that is not a letter or digit (in any script) becomes a space.
//   3. Legal-form and filler words are dropped (Ltd, GmbH, SA, Tbk, OOO, "and", "the"...).
//   4. Spaces collapsed.
// The key is for matching only; it is never shown and never used as an identifier.
'use strict';

const NAME_KEY_VERSION = 1;

const FORM_WORDS = new Set([
  // Company Lookup's GLEIF ranking words
  'ag', 'aktiengesellschaft', 'gmbh', 'mbh', 'kg', 'co', 'ohg', 'se', 'sa', 'sas', 'sarl', 'srl', 'spa', 'bv', 'nv',
  'ab', 'publ', 'as', 'asa', 'oy', 'oyj', 'aps', 'ltd', 'limited', 'plc', 'llp', 'lp', 'llc', 'inc', 'incorporated', 'corp',
  'corporation', 'company', 'the', 'holding', 'holdings', 'group', 'kk', 'pty', 'pte', 'sl', 'sp', 'zoo', 'ev', 'eg', 'ug',
  // presence-data extras
  'tbk', 'pt', 'cv', 'ud', 'sau', 'slu', 'slne', 'sccl', 'scs', 'sca', 'snc', 'sasu', 'eurl', 'sprl', 'srls',
  'sapa', 'scarl', 'lda', 'ltda', 'eireli', 'me', 'epp', 'bhd', 'sdn', 'pvt', 'private', 'pjsc', 'jsc', 'ooo', 'zao', 'oao', 'sro', 'spol',
  'kft', 'zrt', 'nyrt', 'doo', 'dd', 'ad', 'ead', 'ood', 'ehf', 'hf', 'ky', 'tmi', 'ou', 'uab', 'sia', 'tov', 'fze', 'fzco',
  'wll', 'est', 'gk', 'yk', 'cia', 'y', 'e', 'et', 'und', 'and',
]);

/** The company name key: see the header. Returns '' for a name with nothing left. */
function companyNameKey(s) {
  return String(s || '')
    .normalize('NFKD').replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ').replace(/\./g, '').replace(/(?<![\p{L}\p{N}])(\p{L})\/(\p{L})(?![\p{L}\p{N}])/gu, '$1$2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ').filter((w) => w && !FORM_WORDS.has(w)).join(' ');
}

module.exports = { companyNameKey, NAME_KEY_VERSION, FORM_WORDS };
