# Changelog

Changes to the HTTP API, the MCP server and the library. The `/v1/` contract is in [docs/api-v1.md](docs/api-v1.md): within v1, fields are only added. A breaking change means `/v2/`, announced here and in the README at least 6 months before v1 stops.

## 2026-12-19: scope check for factory pull requests

- New GitHub check "Factory scope": a pull request from Trade Credit Monitor's factory runs (branch `factory/*`) fails if it changes anything outside `sources/` (settings files and their list). It runs from main with `pull_request_target`, reading only the list of changed files, never running pull request code. No API change.

## 2026-12-19: imports by settings file, on one schedule

- Settings-file sources (`sources/<code>.json`) need no cron entry each: `/api/bulk-import?due=1`, every two hours, imports the source most overdue (never imported first, then older than `refresh_days`, default 30).
- `scripts/try-source.js`: shows a file's columns and runs a settings file without saving, with a sample of names to check for individuals.

## 2026-12-18: EU sanctions list source

- The EU consolidated list's FSF download now asks for an EU Login session, so the daily import had kept the 16 December list. When the FSF file answers with a login page, entities now come from the Commission's EU Sanctions Map (sanctionsmap.eu, the same entities with their FSF ids). `lists.eu.source` says which was used. The card and API shapes are unchanged.
## 2026-12-18: company-name lists; Iowa

- New tier `listed`: official lists that name companies but are not company registers. First lists: FDIC insured banks (`us-fdic-banks`, 4,191) and NCUA federally insured credit unions (`us-ncua-credit-unions`, 4,186). Rules and structure: [docs/name-lists.md](docs/name-lists.md). Lists that name individuals are never imported.
- Search gains `listed` (records not linked to a result) and, on results, `listed_in`. Company cards gain `listed_in` and `possibly_listed_in`. A list record has its own id (`<list code>:<number>`): if the list prints an LEI it opens that entity's card; otherwise a card in the same layout with `tier: "listed"`, a notice, a `listed` block and `possible_matches`, and `verdict: null` (only on these new ids; existing ids are unchanged).
- `/v1/coverage` gains `lists`: each list with its count, import date and Trade Credit Monitor library id. Lists are not in the totals.
- US: Iowa Secretary of State active business entities (354,368, CC BY 4.0), a monthly hosted index read by the US adapter (ids `us:ia-<corp number>`). The US now covers 7 of 50 states plus SEC filers.
- Colorado cards show the disclaimer the data.colorado.gov terms require.
- Lookup page: list results and "Listed in" on the card.
- The general importer: a register or list that is a plain CSV, Excel file or JSON API is added with one settings file, `sources/<code>.json` ([docs/sources.md](docs/sources.md)), and no code. FDIC, NCUA and Iowa use it.

## 2026-12-13: shared company name key

- `lib/names.js`: the one name key Company Lookup and Trade Credit Monitor use to compare company names (version 1). Presence matching and sanctions screening now use it. The only change in results: names in non-Latin scripts (Cyrillic, Chinese, Arabic) are kept instead of being emptied, so they can match; "A/S" and "S/A" are recognised as legal forms.
- `docs/name-lists.md`: how company-name lists are stored here and linked to Trade Credit Monitor's company ID.

## 2026-12-03: no advice on the card

- `next_step` is removed from the company card (HTTP API, MCP and library). It suggested asking for accounts "before setting a limit" or a parent guarantee; the card now only reports facts. No caller used it yet, so it is removed rather than kept empty (an exception to the add-only rule, Lars, 3 Dec).
- Lookup page: the "Next step" section is gone, and the verdict line no longer mentions credit or deciding ("Stop: something serious is on the record. Review the flags below." / "Check: review the flags below.").
- Sanctions flag text: "before acting" removed.

## 2026-12-02: coverage scope

- `/v1/coverage` and `/api/coverage` gain `countries` (one entry per country with `scope`: `full` or `partial`, `scope_note`, summed `count` and `sources`), `countries_full` and `countries_partial`; each source gains `scope` and `scope_note`. Partial today: US (6 of 50 states plus SEC filers), Canada (federal and Quebec), Chile (since 2013), India (since 2016), Luxembourg and Russia (filers of accounts), Brazil and Poland (by number). No fields removed or renamed.
- The UK is now in the count, from Companies House's published register size (5,485,994 at 30 September 2026).
- Lookup page: the coverage panel lists each country once, marked full or partial; the footer no longer repeats the country list. A shorter intro, and the "for information only" notice moved to the footer.
- OpenAPI: the `Coverage` schema now lists its fields.

## 2026-12-02: official sources on the company card

- The lookup page's company card shows "Official sources for <country>": up to 8 registers, insolvency, credit and sanctions sources from the Trade Credit Monitor library (CC BY 4.0), with a link to the country's full list. The browser fetches them from `https://trade-credit-monitor.vercel.app/api/v1/sources/for-company`; if that does not answer, the section is not shown. The API and MCP server are unchanged.

## 2026-11-18: search ranking

- Funds (GLEIF category FUND, `kind: "fund"`) now rank after every company across all sources, not only within GLEIF: a search for a ticker no longer opens with ETFs named after it.
- US: a ticker is also looked up in EDGAR's ticker list (`company_tickers.json`, cached a day), and the SEC filer whose ticker equals the query goes first, labelled `ticker` (e.g. `eose` → Eos Energy Enterprises, `ticker: "EOSE"`; the full-text index had missed it).
- Names that only contain the query inside a word ("eose" in "Geosearch") are dropped from registers searched by "contains" (New York, Colorado, Connecticut). Number searches and GLEIF's fuzzy matches are unchanged.

## 2026-11-16: sanctions screening

- **New:** `GET`/`POST /v1/sanctions` and `/api/sanctions`, the MCP tool `screen_sanctions` and `lookup.sanctions()`. They screen company names against the US OFAC (SDN and non-SDN), EU, UN and UK sanctions lists, entities only, refreshed daily by `/api/sanctions-import` (Vercel Cron).
- **New on company cards:** `sanctions` (screening of the company's names and its parents), a `sources` line, and the flags `Possible sanctions match: review` (Stop or Check), `Similar name on a sanctions list` (Note) and `Parent company: possible sanctions match` (Check). A match is a prompt to review, never a finding.

## 2026-11-16: name search over stored places (pilot)

- In DE, IT, ES, NL, BE and AT, search's `presence` list also includes matching Overture places from a monthly extract (labelled "Not an official record", `linked_entity: null`). `/v1/health` gains `places`. New `POST /api/places-import` (internal: loads the monthly index into Blob).

## 2026-11-16: VIES results trimmed

- `identity.vat.vies.name` is now always `null` (the field stays), and `identity.vat.vies.url` links to the VIES check. Company Lookup no longer passes on the name or address VIES returns, because the VIES terms limit retransmitting its results. Validity and the date checked are unchanged.

## 2026-11-16: `/v1/` API

- **New:** stable `/v1/` routes (`search`, `company`, `presence`, `presence-report`, `coverage`) on the same handlers as `/api/*`. Every v1 response has `"api_version": "1"`.
- **New:** `GET /v1/health`: status, version, commit, Overture release, Blob store reachability.
- **New:** one v1 error shape, `{ "api_version": "1", "error": { "code", "message" } }`, with codes `bad_request`, `not_found`, `method_not_allowed`, `rate_limited` (with `retry_after` and `Retry-After`), `internal`, `upstream_unavailable`, `upstream_busy` and `not_configured`.
- **New:** optional API keys for trusted callers (`Authorization: Bearer` or `X-Api-Key`; `COMPANY_LOOKUP_API_KEYS`, `COMPANY_LOOKUP_KEY_RATE_LIMIT`; `scripts/new-api-key.js`).
- **New:** `COMPANY_LOOKUP_PUBLIC_URL` sets the base URL of links in v1 responses (e.g. `linked_entity.report.url`, a full URL on v1).
- **Unchanged:** `/api/*` responses, errors and limits; the MCP server; the library.

## 2026-11-15: presence data

- Overture Maps presence cards (`/api/presence`, `get_presence_card`, `lookup.presence()`), links to legal entities, `POST /api/presence-report`, and `tier` on search results.
