# Changelog

## Unreleased

### Docs

- Added README illustrations of a three-way dinner split, local currency formats in Tokyo and Berlin, and the steps from an itemized receipt to repayments.

## 1.4.0 — 2026-12-12

### Added

- POST JSON variants of equal and weighted splits, with optional participant IDs on POST rosters. IDs follow participants into shares, itemized bills, balances and transfers.
- Local digit sets and Western and Indian grouping for money strings. Ambiguous amounts without a locale include warnings with both readings.
- Optional receipt comparison and proportional allocation of positive or negative differences before cash rounding.
- Inclusive and exclusive item tax rates on the same receipt, with separate tax components by person. This mode allows 64 rows, 64 people and 512 recipient entries. Existing bill limits are unchanged.
- Caller-supplied FX rates and exact conversion steps, including base value, unrounded output, final rounding and signed residual.
- Public stale-while-revalidate windows alongside strong ETags and conditional GETs.
- Calculator controls for IDs, line taxes and receipt checks. Added skip navigation, linked error messages, keyboard focus management, direction isolation, right-to-left results, narrow layouts and reduced-motion styles.
- Updated OpenAPI operations, shared error schemas and examples. Added reference and route checks, localized input and receipt tests, HTML checks and new benchmark workloads. Updated the README quick start, status, import instructions, limits and versioning links.

### Changed

- Every error includes nullable field and pointer values plus a docs link. Clients that tested for missing keys should also accept null. GET pointers name a parameter. POST body pointers use JSON Pointer syntax. Handle 415 for incorrect content types and 422 for semantic conflicts, invalid ranges and excessive work. Keep handling 400 for malformed requests. Existing error codes remain available.
- Locale lookup now falls back by truncation and then to English. Read locale for the tag used and locale_requested for the original when different.
- Automatic amount parsing can interpret a three-digit suffix as a group separator. To preserve 1.3 machine input, specify decimal=dot or decimal=comma for ungrouped strings. JSON numbers and comma-separated query lists retain their original conventions.
- Names are trimmed, NFC-normalized and compared without regard to case for uniqueness. Give each matching person a distinct ID and use it in references. GET callers with matching names can switch to the JSON split routes.
- Clients that inspect Allow should accept POST on both new split routes. Clients reading cache headers should accept the new stale-while-revalidate directive.

## 1.3.0 — 2026-12-12

### Fixed

- Repeated equal splits can accumulate spare cents on one person. Choose `remainder=balanced` to pool equivalent groups. The demo uses balanced. Existing API requests still use first.
- Use `precision_mode=accounting` for ISO 4217 digits, including two for IDR and three for IQD. The default stays display. Cash increments are independent.
- Included tax now fits each person’s discounted taxable amount. Incompatible round-up and cash steps return 422. Set the round-up step to a multiple of the cash increment.
- Calculations, POST responses, errors and health checks bypass shared caches. Unexpected failures return a generic 500 with CORS.
- Editing bills leaves the address bar unchanged. Sharing requires confirmation. Shared links use fragments. Old query links open without submitting the bill.
- URLs are limited to 16,384 bytes. The 102,400-byte body limit is unchanged. Itemized bills and payment trips now allow 100 people, 128 rows and 1,024 recipients across rows. Payments can use eight currencies including output. Detailed tips allow 400 shares. Reduce large requests or use `detail=summary` for tip totals.
- Corrected OpenAPI error examples, precision schemas, cache and privacy documentation.

### Added

- Public ETags, conditional GET, browser security headers, stable operation IDs and an in-process benchmark.
- Versioning and deprecation policy with 90 days’ notice before endpoint retirement.

## 1.2.0 — 2026-12-12

- Added fixed shares with a shared remainder, item discounts, exclusions, personal extras and per-person rounding details.
- Added service order, tax modes, fixed tips and total rounding to the bill calculator.
- Added multi-currency settlements using supplied rates, transfer preferences, fees and localized instructions.
- Added a locale catalog, numbering system overrides and a shareable calculator with five modes.
- Updated the OpenAPI reference, international examples and repository contribution and security files.

## 1.1.0 — 2026-12-12

- Rate limiting: 120 requests per minute per IP address in each Cloudflare location.
- CORS-enabled 429 responses with Retry-After and no-store caching.
- Health checks and preflight requests remain exempt; limiter failures allow requests through.

## 1.0.0 — 2026-12-12

- Equal, weighted, percentage, and itemized bill splitting.
- Exact minor-unit allocation with deterministic and seeded remainder ordering.
- Tax, tips, discounts, service charges, and optional cash rounding.
- Payment settlement with net balances and near-minimal transfers.
- Currency discovery and localized money formatting using Intl.
- Documentation with a live demo, OpenAPI 3.1, and examples for browsers, Node, Python, and Google Sheets.
- CORS, input validation, request size limits, and tests.
