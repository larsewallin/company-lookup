# Company-name lists: how they are stored and linked

Status: agreed with Lars on 13 Dec 2026. First imports: the New York and Colorado business-entity registers.

Trade Credit Monitor's factory finds open lists that name companies: state and national registers that publish only
files, licensed banks and insurers, importers and exporters, customs-approved traders, public-procurement winners,
chamber member lists. Company Lookup stores and searches them; Trade Credit Monitor gives each company its permanent
ID. Each name is stored once, in Company Lookup, and refreshed by one import job.

## Who does what

| | Company Lookup | Trade Credit Monitor |
| --- | --- | --- |
| Stores | The records of every list, in its Blob store, as search indexes | No list data. The company ID (`kov_`), the crosswalk of identifiers, events and news links |
| Finds a company | Search by name, number or domain across registers, GLEIF, places and lists | Asks Company Lookup |
| Links records | Decides when two records are the same legal entity (rules below) | Attaches what Company Lookup links to one `kov_` ID; merges leave pointers |
| Cleans names | The shared name key, `lib/names.js` | The same key, `src/lib/companyName.ts` |

## Two kinds of list

1. **Registers that publish only files** (a state's business-entity register, a national register's bulk download).
   These are official records with a register number. They are imported as hosted-index registers, the same way as
   the fifteen in [lib/bulk/README.md](../lib/bulk/README.md): an importer `lib/bulk/<code>.js`, an adapter
   `lib/registers/<code>.js`, results labelled with the register's name. US states use the code `us-<state>`
   (`us-ny`, `us-co`); their record ids are `us-ny:<DOS ID>`, `us-co:<entity ID>`.
2. **Other lists** (licensed firms, importers, procurement winners, members). These name a company but are not a
   register. They are imported with the same index builder under `lists/<list id>/`, and shown in search in a separate
   `listed` array, each result labelled **"Listed in &lt;list name&gt;. Not an official record."** with the list's
   publisher, licence and date. A list record never overwrites a register fact.

## What may be imported

- **Licence.** Only lists that are public domain or openly licensed (for example CC0, CC BY, the Open Government
  Licence, Apache 2.0, CDLA Permissive), or official public registers whose terms allow reuse. The licence is recorded
  in the library entry's `terms` and in the index manifest.
- **Share-alike data stays apart.** A list under ODbL or another share-alike licence gets its own index and is never
  merged into other records or into Trade Credit Monitor's database.
- **Never collected:** lists whose terms forbid copying or automated access (Google Maps, Facebook, most paid
  directories) and OpenStreetMap. These stay link-only in the library.
- **Companies only.** Individuals and sole traders are left out at import (for example private owners in Germany's
  energy-plant register). An importer must say how it recognises them; when it cannot, the list is not imported.
- **Fields kept:** name, other names, the list's own record number, legal form, status, address (business address
  only), website, the list's category (for example "bank licence"), date first and last seen, source URL. Nothing
  else, and no personal data beyond what an official register publishes about officers.

## Linking a list record to a legal entity

The same rules as presence data (README, "Linking to legal entities"):

- **Strong match, linked:** the same register number printed on the list; or the same website domain and a similar
  name in the same country; or an LEI.
- **Probable match, shown, never merged:** a similar name and the same street or postcode, or the same domain with a
  very different name. Shown as "possibly the same as…".
- **Brand alone never matches.**
- Names are compared with the shared name key (below), never raw.
- A wrong link can be reported (`POST /api/presence-report` for places; the same review for lists) and is held out
  until reviewed.

When Company Lookup links a list record to a register record, Trade Credit Monitor attaches both to the same `kov_`
ID. A list record with no register match can still get a `kov_` ID (status "name"), when it is first looked up,
named in a story or uploaded; it is attached to the register record later if one turns up.

## The shared name key

`lib/names.js`, version 1. Lower case; accents removed; dots removed; "A/S" and "S/A" joined; "&" read as "and";
every character that is not a letter or digit (in any script) becomes a space; legal-form and filler words dropped.
Trade Credit Monitor keeps an identical copy. Both repositories test against the same cases file
(`tests/fixtures/name-key-cases.json` here, `scripts/fixtures/name-key-cases.json` in Trade Credit Monitor). Change
the rules only in both at once, with a new version number.

## Size and cost

Each import reports its record count and index size in its manifest. The Blob store has a spend limit (set for the
places pilot at $10 a month); a list that would take the store past it waits for Lars's decision.

## Adding a list

1. The factory records the list in Trade Credit Monitor's library (topic `counterparty.company-name-lists`) with its
   licence.
2. Check this page's rules: licence, companies only, fields.
3. Write the importer and its test with a small fixture; check the record count against the publisher's own figure.
4. Add it to `COUNTRIES.md` (registers) or to the list table below, and to the import schedule.

| List | Kind | Code | Licence | Status |
| --- | --- | --- | --- | --- |
| New York active corporations | Register | `us-ny` | To check: NY open-data portal terms | Next |
| Colorado business entities | Register | `us-co` | To check: Colorado open-data portal terms | Next |
