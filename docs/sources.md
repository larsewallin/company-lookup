# Adding a register or list with a settings file

Most registers and lists are a CSV, an Excel file or a JSON API. Such a source needs no code: one settings file in
`sources/<code>.json` is read by the general importer (`lib/bulk/generic.js`). Rules for what may be imported:
[name-lists.md](name-lists.md).

## Steps

1. Look at the file itself, not only its web page: `node scripts/try-source.js peek <file url>` prints the columns
   and the first rows. Check three things:
   - the column names;
   - whether any row names a person (owners, sole traders, contacts);
   - the licence.
2. Write `sources/<code>.json` (fields below) and add it to `sources/index.js`. `names_individuals` must be `false`.
   A source that names people, even mixed with companies, is not imported (Lars, 18 Dec 2026).
3. `node scripts/try-source.js run sources/<code>.json` runs it without saving anything. It prints:
   - the record count, to compare with the publisher's own figure;
   - sample records;
   - up to 40 names with no company word, to look at for people.

   Write the count and the date in `checked`, and set `expected_min` to about 80% of the count.
4. `npm test` checks every settings file.
   Pull requests from Trade Credit Monitor's factory runs (branches `factory/*`) also get the "Factory scope" check
   (`scripts/factory-scope.js`): they may only change `sources/*.json` and `sources/index.js`. Code changes come from
   people. The check runs from main, so a pull request cannot change it; Lars can let one through with the label `scope-ok`.
5. No schedule to add: the import cron (`/api/bulk-import?due=1`, every two hours) imports any settings-file source
   that has never been imported, then each again after `refresh_days` (default 30).

A list is searchable as soon as it is imported. A register also needs its country's adapter to search the index; for
the US that is `lib/registers/us.js` (Iowa is the example).

## Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `code` | yes | Lower case: `<country>-<name>` for a list (`us-fdic-banks`), or the index code for a register (`usia`) |
| `kind` | yes | `list` (not an official register: tier `listed`) or `register` |
| `country` | yes | ISO alpha-2 |
| `name`, `publisher` | yes | As shown on cards and in search |
| `category` | lists | What being on the list means, e.g. `FDIC-insured bank` |
| `licence`, `url` | yes | The licence as stated, and the page it was read on |
| `library_id` | | The Trade Credit Monitor library entry (registry id) |
| `names_individuals` | yes | Must be `false` |
| `individuals_note` | | How individuals are kept out, e.g. columns not read |
| `checked` | | Date and what was checked: record count against the publisher's figure |
| `fetch` | yes | Where and how to read it (below) |
| `columns` | yes | Which column is which (below) |
| `number_pattern` | | A regular expression a record number must match, e.g. `^\d+$` to skip blank or total rows |
| `filter` | | `{ "<column>": { "in": [...] } }` or `{ "not_in": [...] }`: keep only some rows |
| `status_label` | | The status shown when the file has no status column, e.g. `Active` |
| `extra` | | `[["Label", column spec], ...]`: more facts for the card. The first label names the list's own number |
| `expected_min` | | Fewer records than this stops the import; the old index is kept |
| `refresh_days` | | Days between imports (default 30) |

### `fetch`

| Field | Meaning |
| --- | --- |
| `format` | `csv`, `xlsx`, `json` (one response) or `json-pages` (an API read page by page) |
| `url` | The file or API address. For `json-pages`, `{limit}` and `{offset}` are filled in |
| `page`, `link` | Instead of `url`: a page and a regular expression for the file link on it (for file names that change) |
| `zip` | The file is a ZIP: a regular expression for the entry to read |
| `max_mb` | Largest download accepted (default 250) |
| `encoding`, `delimiter`, `quotes`, `sheet` | CSV encoding (default UTF-8), separator (default `,`), `false` for files with stray quotes; the XLSX worksheet path |
| `items`, `item`, `total`, `page_size` | JSON: path to the list of items, the path inside each item, the path to the total count, items per page |

### `columns`

`number` and `name` are required; the header row is the first row that has both, so title rows above it are skipped.
The others are optional: `legal_form`, `incorporated`, `website`, `lei`, `status`, `status_active`, `address`, `city`.

- A column is named by its header, case-insensitively. A header that starts with the name also matches, so `City`
  finds `City (Mailing address)`.
- `address` and `city` can join columns: `["street", ["city", "state", "zip"]]` gives `street, city state zip`.
- A column can be an object with a transform:
  - `{ "column": "ESTYMD", "date": "mm/dd/yyyy" }`. Date formats: `yyyy-mm-dd`, `mm/dd/yyyy`, `dd/mm/yyyy`, `yyyymmdd`, `excel`.
  - `{ "column": "type", "map": { "FCU": "Federal credit union" } }`
  - `{ "column": "corporation_type", "strip": "^\\d+\\s*-\\s*", "case": "sentence" }`
  - `{ "column": "Members", "format": "integer" }`
- `status_active`: `{ "column": "Status", "pattern": "^active" }`. Records that don't match are marked inactive.

Examples: `sources/us-fdic-banks.json` (an API), `sources/us-ncua-credit-unions.json` (an Excel file in a ZIP whose
name changes each quarter), `sources/usia.json` (a CSV in a ZIP; a register).

## When a settings file is not enough

Write an importer in `lib/bulk/` instead when a source:

- needs a login or a key;
- joins several files (names in one, statuses in another);
- has several rows per company;
- is too large for one pass.

The national registers in `lib/bulk/` are such cases.
