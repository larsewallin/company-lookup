// Every settings file in this folder, required one by one so the hosting platform bundles them with the functions
// (a folder read at run time may not be). tests/lists.test.js checks this list matches the folder.
'use strict';

module.exports = [
  require('./us-fdic-banks.json'),
  require('./us-ncua-credit-unions.json'),
  require('./usia.json'),
];
