# Registers and company-name lists: one structure

Status: agreed with Lars on 13 Dec 2026, revised 18 Dec 2026. Plan: Claude Doc "Company sources: registers and lists,
one structure".

Trade Credit Monitor's factory finds open sources that name companies: state and national registers that publish only
files, licensed banks and insurers, importers and exporters, customs-approved traders, public-procurement winners.
**Trade Credit Monitor's library describes every one of them** (link, terms, what it gives); it stores no records.
**Company Lookup stores and searches the ones it imports**, and Trade Credit Monitor gives each company it meets its
permanent ID (`kov_`). Each record is stored once, in Company Lookup, and refreshed by one import job.

## Who does what

| | Company Lookup | Trade Credit Monitor |
| --- | --- | --- |
| Describes the source | Its code, publisher, licence and `library_id` (the library entry) | The library entry: link, terms, coverage, what it gives |
| Stores | The records, in its Blob store, as search indexes | No register or list data. The `kov_` ID, its crosswalk of identifiers, events and news links |
| Finds a company | Search by name, number or domain across registers, GLEIF, lists and places | Asks Company Lookup |
| Links records | Decides when two records are the same legal entity (rules below) | Attaches what Company Lookup links to one `kov_` ID |
| Says what is live | `/v1/coverage`: every register and list with its count, import date and `library_id` | Reads that to show "searchable in Company Lookup" |
| Cleans names | The shared name key, `lib/names.js` | The same key, `src/lib/companyName.ts` |

## Two kinds of source, one way of working

Both kinds use the same index builder (`lib/bulk/index.js`), the same record shape (`lib/registers/_common.js`) and
the same card builder (`lib/card.js`), so a company card looks the same whatever the source.

1. **Registers** (official records with a register number): a national register, or a US state's business-entity
   register. Tier `register`. A register published only as files gets an importer `lib/bulk/<code>.js` and is read
   by its country's adapter `lib/registers/<cc>.js`. US states are read by `lib/registers/us.js`, with ids like
   `us:ny-1393779` and `us:ia-662502`. A register that is a plain file or API needs only a settings file,
   `sources/<code>.json` ([sources.md](sources.md)); Iowa is the first.
2. **Lists** (name a company but are not a register: licensed firms, importers, procurement winners). Tier
   `listed`. Each list is one settings file, `sources/<code>.json`, read by the general importer
   (`lib/bulk/generic.js`, [sources.md](sources.md)); its index is stored under `lists/<code>/` and built by
   `/api/bulk-import?list=<code>`. Record ids are `<code>:<number>`, e.g.
   `us-fdic-banks:3511`.

## How a list record is shown

- **Search:** legal entities first. A list record that prints the LEI of a result sits under that result
  (`listed_in`). The others follow in a separate `listed` array, each labelled **"Listed in <list>. Not an official
  register record."**
- **Card for a list record that prints an LEI** (a strong link): the legal entity's card, with the list under
  `listed_in`.
- **Card for a list record with no strong link:** the same layout as a register card, labelled with the notice above
  (`tier: "listed"`, `listed` block with the list, publisher, category, licence and import date).
  - It has **no verdict, no flags and no company status**: list data never sets a company's status (Lars, 18 Dec
    2026, as for places). A possible sanctions match is still shown for review.
  - Register or GLEIF records with the same name key in the same country are shown as `possible_matches`, never
    merged.
- **Register and GLEIF cards** gain `listed_in` (strong links) and `possibly_listed_in` (the same name in the same
  country, not confirmed).
- A list record never overwrites a register fact.

## What may be imported

- **Licence.** Public domain or openly licensed (CC0, CC BY, the Open Government Licence, Apache 2.0, CDLA
  Permissive), or official public data whose terms allow reuse. The licence is recorded in the list entry, in the
  index manifest and in the library entry's `terms`.
- **Share-alike data stays apart.** ODbL and other share-alike data gets its own index and is never merged into
  other records or into Trade Credit Monitor's database.
- **Never collected:** sources whose terms forbid copying or automated access (Google Maps, Facebook, most paid
  directories) and OpenStreetMap. These stay link-only in the library.
- **No lists that name individuals** (Lars, 18 Dec 2026). A list that names natural persons, sole traders, or both
  people and companies is not imported, not even with a filter. Checked and left out on 18 Dec 2026, because each
  names individuals:
  - TTB alcohol permittees (owners include named people);
  - SEC broker-dealers (a few are individuals);
  - FDA device establishments (the file includes named contacts);
  - Bundesnetzagentur telecom providers (sole traders, "e.K.");
  - NPI healthcare providers, Texas sales-tax permits, SBA loan borrowers, loan-officer lists;
  - Germany's energy market register (private plant owners).

  Registers follow their own rule: sole traders are left out at import, as each importer already does.
- **Fields kept:** name, other names, the source's own record number, legal form, status, address (business address
  only), website, the list's category (for example "FDIC-insured bank"), dates, source URL, and an LEI or register
  number printed on the list. No personal data beyond what an official register publishes about officers.

## Linking a list record to a legal entity

The same rules as presence data (README, "Linking to legal entities"):

- **Strong match, linked:** the same register number printed on the list; an LEI; or the same website domain and a
  similar name in the same country.
- **Probable match, shown, never merged:** a similar name and the same street or postcode; the same domain with a
  very different name; or (for lists) the same name key in the same country. Shown as "possibly the same as…" or
  "possibly listed in…".
- **Brand alone never matches.** Names are compared with the shared name key (below), never raw.

When Company Lookup links a list record to a legal entity, Trade Credit Monitor attaches both to the same `kov_` ID.
A list record with no link gets a `kov_` ID (status "name") only when it is looked up, named in a story or
uploaded; importing a list creates no IDs. It is attached to the register record later if one turns up.

## The shared name key

`lib/names.js`, version 1. Lower case; accents removed; dots removed; "A/S" and "S/A" joined; "&" read as "and";
every character that is not a letter or digit (in any script) becomes a space; legal-form and filler words dropped.
Trade Credit Monitor keeps an identical copy. Both repositories test against the same cases file
(`tests/fixtures/name-key-cases.json` here, `scripts/fixtures/name-key-cases.json` in Trade Credit Monitor). Change
the rules only in both at once, with a new version number.

## Size and cost

Each import reports its record count in its manifest; a new index under 80% of the previous count is refused. The
Blob store has a spend limit of $10 a month (Lars, 18 Dec 2026). A source that would take the store past it waits
for Lars's decision.

## From found to live

1. **Found and described:** the factory adds the source to Trade Credit Monitor's library: registers under topic
   `counterparty.existence`, other lists under `counterparty.company-name-lists`, with the licence.
2. **Candidate:** it passes the rules above (licence, no individuals, size).
3. **Built:** a settings file `sources/<code>.json` ([sources.md](sources.md)), written after opening the file itself
   (columns, individuals, licence), in a pull request Lars approves. Only unusual sources need an importer in code.
   The record count is checked against the publisher's own figure.
4. **Live:** added to the table below (lists) or `COUNTRIES.md` (registers), and to the import schedule in
   `vercel.json`. `/v1/coverage` then lists it.

| List | Code | Library entry | Licence | Records (checked 18 Dec 2026) |
| --- | --- | --- | --- | --- |
| FDIC insured banks | `us-fdic-banks` | `us-fdic-bankfind-api` | Public domain | 4,191 (FDIC API total: 4,191) |
| NCUA federally insured credit unions | `us-ncua-credit-unions` | `us-ncua-credit-union-list` | US government work | 4,186 (September 2026 list) |

| Register added | Code | Library entry | Licence | Records (checked 18 Dec 2026) |
| --- | --- | --- | --- | --- |
| Iowa Secretary of State, active business entities | `USIA` (`us:ia-<corp number>`) | `us-ia-active-business-entities` | CC BY 4.0 | 354,368 |
