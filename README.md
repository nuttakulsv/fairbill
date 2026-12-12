# FairBill

Split a bill between friends so everyone pays the right amount and the total still adds up.

[**Live demo & docs**][live] · [OpenAPI][spec] · [Changelog](CHANGELOG.md) · [License](LICENSE)

[![CI](https://github.com/nuttakulsv/fairbill/actions/workflows/ci.yml/badge.svg)](https://github.com/nuttakulsv/fairbill/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-4338ca.svg)](LICENSE)

![FairBill splits a $100.00 dinner into $33.34 for Mia and $33.33 each for Leo and Zoe. The GET example shows the matching JSON, with yen and euro splits below.](docs/images/hero.svg)

[Quick start](#quick-start) · [Endpoints](#endpoint-reference) · [Parameters](#parameters) · [Settlement](#settlement) · [Errors](#errors) · [Limits](#limits--fair-use) · [Privacy](#privacy) · [Versioning policy](#versioning-and-deprecation) · [Run locally](#run-locally) · [Deploy](#deploy)

[live]: https://fairbill.nuttakul-sv.workers.dev
[spec]: https://fairbill.nuttakul-sv.workers.dev/openapi.json

Base URL:

```bash
export BASE_URL='https://fairbill.nuttakul-sv.workers.dev'
```

Free public HTTP API. No key. No account. CORS enabled. Source: [nuttakulsv/fairbill](https://github.com/nuttakulsv/fairbill).

## Quick start

Use the base URL above in your shell.

```bash
curl "$BASE_URL/v1/split/equal?total=100&people=3&currency=USD"
```

In a browser or Node 24, try a localized total and a JSON roster.

```js
const response = await fetch('https://fairbill.nuttakul-sv.workers.dev/v1/split/shares', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ total: '1.234,56', currency: 'EUR', locale: 'de-DE',
    people: [{ id: 'a', name: 'Sam' }, { id: 'b', name: 'Sam' }], weights: [2, 1] })
})
if (!response.ok) throw new Error('HTTP ' + response.status)
console.log((await response.json()).shares)
```

**Status** · [GET /v1/health][health] returns the deployed version. Examples below reflect the source version. New features require 1.4.0.

Import into Postman or Insomnia from [/openapi.json][spec]. For local development, use `http://localhost:8787`.

[health]: https://fairbill.nuttakul-sv.workers.dev/v1/health

### How it works

Mia paid for dinner. Use `POST /v1/split/itemized` to calculate each friend’s share, then `POST /v1/settle` to see who pays Mia back.

![Pizza, salad and lemonade cost $81.00. Tax and tip bring the bill to $100.00. Mia pays the restaurant, then Leo and Zoe each send her $33.33.](docs/images/how-it-works.svg)

## Why

Dinners, trips, rent and groceries often leave someone paying a different share. Dividing 100 by three must conserve every cent, including in currencies with zero or three decimal places. FairBill calculates the shares and the transfers needed to settle a group’s payments.

## Examples

These response examples were captured directly from the application and are checked by tests.

```bash
curl "$BASE_URL/v1/split/equal?total=3200&people=3&currency=JPY&locale=ja-JP&pretty=1"
```

```json
{
  "currency": "JPY",
  "locale": "ja-JP",
  "original_total": {
    "amount": 3200,
    "minor_units": "3200",
    "formatted": "￥3,200"
  },
  "total": {
    "amount": 3200,
    "minor_units": "3200",
    "formatted": "￥3,200"
  },
  "rounding_difference": {
    "amount": 0,
    "minor_units": "0",
    "formatted": "￥0"
  },
  "shares": [
    {
      "person": "Person 1",
      "amount": 1067,
      "minor_units": "1067",
      "formatted": "￥1,067",
      "extra_minor_unit": true,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "￥0"
      }
    },
    {
      "person": "Person 2",
      "amount": 1067,
      "minor_units": "1067",
      "formatted": "￥1,067",
      "extra_minor_unit": true,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "￥0"
      }
    },
    {
      "person": "Person 3",
      "amount": 1066,
      "minor_units": "1066",
      "formatted": "￥1,066",
      "extra_minor_unit": false,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "￥0"
      }
    }
  ],
  "sums_match": true
}
```

```bash
curl "$BASE_URL/v1/split/shares?total=14.005&weights=2,1,1&names=Ann,Bo,Cy&currency=KWD&locale=ar-KW&pretty=1"
```

```json
{
  "currency": "KWD",
  "locale": "ar-KW",
  "original_total": {
    "amount": 14.005,
    "minor_units": "14005",
    "formatted": "‏١٤٫٠٠٥ د.ك.‏"
  },
  "total": {
    "amount": 14.005,
    "minor_units": "14005",
    "formatted": "‏١٤٫٠٠٥ د.ك.‏"
  },
  "rounding_difference": {
    "amount": 0,
    "minor_units": "0",
    "formatted": "‏٠٫٠٠٠ د.ك.‏"
  },
  "shares": [
    {
      "person": "Ann",
      "amount": 7.003,
      "minor_units": "7003",
      "formatted": "‏٧٫٠٠٣ د.ك.‏",
      "extra_minor_unit": true,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "‏٠٫٠٠٠ د.ك.‏"
      }
    },
    {
      "person": "Bo",
      "amount": 3.501,
      "minor_units": "3501",
      "formatted": "‏٣٫٥٠١ د.ك.‏",
      "extra_minor_unit": false,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "‏٠٫٠٠٠ د.ك.‏"
      }
    },
    {
      "person": "Cy",
      "amount": 3.501,
      "minor_units": "3501",
      "formatted": "‏٣٫٥٠١ د.ك.‏",
      "extra_minor_unit": false,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "‏٠٫٠٠٠ د.ك.‏"
      }
    }
  ],
  "sums_match": true
}
```

```bash
curl "$BASE_URL/v1/format?amount=1234.5&currency=EUR&locale=de-DE&pretty=1"
```

```json
{
  "currency": "EUR",
  "locale": "de-DE",
  "precision_mode": "display",
  "display_digits": 2,
  "accounting_digits": 2,
  "precision_source": "Intl.NumberFormat",
  "minor_digits": 2,
  "amount": 1234.5,
  "minor_units": "123450",
  "formatted": "1.234,50 €"
}
```

## Endpoint reference

| Method | Path | Purpose |
| --- | --- | --- |
| GET | / | Documentation and interactive demo |
| GET | /openapi.json | Full OpenAPI 3.1 contract |
| GET | /llms.txt | Plain-text API summary |
| GET | /v1/health | Status and version |
| GET | /v1/split/equal | Equal shares; total, people, optional names |
| GET | /v1/split/shares | Relative weights; total, weights, optional names |
| POST | /v1/split/equal | Total and a JSON roster or count |
| POST | /v1/split/shares | Total, weights array and optional roster |
| GET | /v1/split/percent | Percentage shares; total, percents, optional names |
| GET | /v1/split/custom | Fixed shares and an equal remainder |
| POST | /v1/split/itemized | Items, tax by bill or line, discounts, service, tips and receipt checks |
| GET | /v1/tip | Compare tip options and per-person totals |
| POST | /v1/settle | Net balances, FX audit and transfers |
| GET | /v1/locales | Tags, native and English names, numbering systems and samples |
| GET | /v1/currencies | Supported codes, localized names, minor units and samples |
| GET | /v1/format | Format a signed currency amount |

Every path supports OPTIONS preflight. GET routes also support HEAD. Unknown paths return JSON 404. Use the root page for copy-paste curl requests for every endpoint. [Browser, Node, Python and Sheets examples](examples/) show other ways to call the API.

## Parameters

Money is in major units. Send decimal strings such as `"12.34"` to preserve exact input. JSON numbers are also accepted. Avoid exponent notation and leading plus signs. Negative amounts are accepted only by format and direct settlement balances. Amounts use the precision selected for each currency.

| Common parameter | Default | Meaning |
| --- | --- | --- |
| currency | USD | Uppercase supported ISO 4217 code from /v1/currencies |
| locale | en | BCP 47 tag. Lookup drops unsupported subtags, then falls back to en |
| numbering_system | Locale default | Override the digits with an Intl numbering system such as arab, latn or deva |
| decimal | automatic for money | Set dot or comma for strict ungrouped decimals. Other numeric fields default to dot |
| round | 0 | 1 permits excess money decimals, rounding halfway away from zero |
| precision_mode | display | Use Intl display digits or select accounting for ISO 4217 digits |
| remainder | first | first, last, random or balanced |
| seed | none | Required for random; nonempty text, at most 128 characters |
| cash_increment | none | Positive exact currency increment, at most 100 major units |
| pretty | 0 | 1 adds JSON indentation |

### Localized amounts

Money strings accept Arabic-Indic, Persian, Devanagari, Bengali, Thai and full-width digits. Examples include `1.234,56`, `1 234,56`, `1'234.56`, `1,00,000.50` and `١٬٢٣٤٫٥٦`. Use the correct grouping or omit group marks. Decimal strings and JSON numbers must fit the currency precision unless you enable rounding.

For an ambiguous string such as `1,234`, the locale decides whether the mark groups thousands or separates decimals. With no locale, English rules apply and `warnings` lists both readings. Currency precision still applies to the chosen reading. Set `decimal=dot` for machine-written decimal strings like `1.234` regardless of locale. The response reports the effective `locale` and includes `locale_requested` if it differs. For example, `sr-Latn-ME` can fall back through `sr-Latn`, `sr` and `en`. Malformed tags return 400.

Common options apply to split and tip endpoints. Format accepts currency, precision_mode, locale, numbering_system, decimal and round. Currencies and locales accept locale and numbering_system. Currencies also accepts precision_mode. Each locale sample uses its own tag by default. A requested numbering system applies to all samples. The language tag can include a numbering system, for example th-TH-u-nu-thai. An explicit numbering_system overrides this extension. Settlement accepts all common calculation options except cash_increment. POST options go in JSON bodies, where round is a boolean. Query locale and numbering_system override their body values. Keep pretty in the query. Unknown parameters and duplicate query keys are rejected.

`weights`, `percents`, `percent` and `names` are comma-separated query lists. Numeric entries in these lists always use decimal points, even with decimal=comma. Weights are nonnegative, at most 1000000, with at least one positive weight. Percentages range from 0 to 100; split percentages must sum to 100 within 0.000001 percentage point. Accepted percentages are normalized to conserve the total. Weights, percentages and quantities accept up to six decimal places. Quantities must be positive and at most 1000000. Names are trimmed and normalized to Unicode NFC. Names and IDs allow up to 100 characters without control characters.

### People and IDs

POST a `people` array of names or objects such as `{"id":"a","name":"Sam"}`. IDs are optional, unique and case-sensitive. Names that match after normalization and case folding require distinct IDs for every matching person. Use those IDs for payers, recipients, exclusions, extras and balances. References look up IDs first, then exact normalized names. Shares, bill participants and balances include the supplied `id`. Direct balance entries also accept an optional `id` alongside `person` and `balance`. Transfers include `from_id` and `to_id` when present. Item `shared_by_ids` follows the order of `shared_by`, with null for participants without an ID.

For POST equal or shares, send `total` with the roster. For equal you can also send an integer `people` count. Shares requires a `weights` array with one entry per person. Both accept a `names` array instead of a roster. JSON permits names containing commas.

The default `display` mode keeps the existing Intl precision. Set `precision_mode=accounting` to use ISO 4217 minor units for parsing, conversion, arithmetic and formatting. For example, accounting uses two decimal places for IDR and three for IQD. If no numeric accounting precision is available, the API uses the display digits. The format and currency endpoints report `accounting_digits` (nullable), `display_digits`, `minor_digits` (selected) and `precision_source`. In the currency catalog, `minor_units` is the legacy digit count and `cash_increment` is null. Specify cash increments yourself.

With `remainder=balanced`, items shared by the same group after exclusions pool spare minor units before allocation. A hundred 1.01 USD lines shared by two people cost each person 50.50 USD. Trips pool converted payments for identical recipients with equivalent weight ratios. Payers still receive their exact credits. Ties use participant order. For a single split this works like first. The demo starts in balanced mode.

The largest-remainder method allocates spare minor units to the largest fractional remainders. Ties follow input order, reversed order, or a seeded reproducible shuffle. `extra_minor_unit` refers to the split before cash rounding. Every money object returns a numeric `amount`, exact signed integer string `minor_units`, and locale-correct `formatted` text. Use minor_units for exact downstream arithmetic at large magnitudes. All internal money calculations use integers.

### Custom splits

Use `/v1/split/custom?total=80&amounts=20,*,*&names=Ann,Bo,Cy`. Ann pays 20. Bo and Cy each pay 30. Use decimal points in this list. Each star represents one person sharing the remainder. With no stars the amounts must add up exactly. Cash rounding applies only to the remainder. Fixed shares must already be multiples of the increment.

### Itemized bills

POST /v1/split/itemized requires `people: ["Ann", "Bo"]` and `items: [{name, price, qty?, shared_by}]`. Each shared_by is a list of existing people or `"all"`. Quantity defaults to 1. Each line’s price × quantity is rounded halfway up to minor units before equal allocation to recipients; ties follow global people order.

Use an item’s `excluded` list to remove people from its recipients. For example, `{"name":"Wine","price":"20","shared_by":"all","excluded":["Bo"],"discount":{"percent":10}}` splits 18 among everyone except Bo. A line discount can also use a fixed amount. At least one recipient must remain.

Use `extras: [{person: "Bo", amount: "3.50"}]` for individual charges. They enter the subtotal before bill discounts and tax. Each person’s rounding summary shows extra minor units from item splits, the amount before cash rounding and the cash adjustment.

The bill accepts these adjustments.

- `discount: {percent}` or `{amount}`
- `service_charge: {percent, order?}`
- `tax: {rate, included?}` or `{amount, included?}`
- `tip: {percent, on?}` or `{amount, on?}`

Supply exactly one of rate/percent and amount. Tax rate is a percentage: 10 means 10%. Tax included defaults to false; tip on defaults to pre_tax and also accepts post_tax.

Apply the bill discount first. Service order defaults to `before_tax`, so tax applies to the discounted subtotal plus service. With `after_tax`, service applies to the amount including tax and does not increase the tax base. Both tip bases include service. Set `round_up: true` with an optional `increment` to add the upward rounding difference to the tip. Included tax is extracted as base × rate / (100 + rate) and is reported without being added twice. A pre_tax tip excludes included tax; post_tax includes tax. Adjustments are allocated proportionally to each person’s original subtotal. A discount cannot exceed subtotal. Included tax cannot exceed a person’s discounted subtotal plus any before-tax service. If independent rounding would break this rule, the bill tax is redistributed in proportion to those taxable amounts. A nonzero adjustment with a zero allocation base returns 422.

### Per-item tax and receipt checks

For mixed rates, set `tax` on individual items, for example `{"rate":"10","included":true}` or `{"rate":"5","included":false}`. Omit bill-level tax. Untaxed lines and personal extras are exempt. The bill discount is allocated across lines and extras before a before-tax service charge. Each line’s tax rounds once. Only its recipients share that tax. An after-tax service charge uses the total including added tax. The bill and people report `included_tax` and `added_tax`. Both contribute to `tax`, but only added tax increases the bill. A pre-tax tip excludes both.

Send `receipt_total` on the itemized request to compare a receipt with the calculated bill after discounts, service, added tax, tip and any round-up. The signed `receipt_difference` is receipt minus `calculated_total`. The default `reconcile: "report"` leaves shares unchanged. With `reconcile: "allocate"`, the API spreads the difference in proportion to each person’s calculated total using the selected remainder rule. A positive receipt cannot be allocated to a zero bill. An optional `reconcile` query parameter overrides the body setting. Check `reconciliation_adjustment` on each person and the bill. The remaining `unreconciled_difference` is measured before cash rounding. Cash rounding then adjusts `original_total` separately.

### Tips

GET /v1/tip takes amount and either a comma-separated percent list (1–20 entries) or tip_amount for a fixed amount. Use percent=0 for no tip. For fixed tips the percentage fields are null. Supply tax_rate, tax_mode (added or included), service_percent, service_order (before_tax or after_tax) and tip_on (pre_tax or post_tax). No country defaults are assumed. The returned percent is rounded to two decimals; percent_exact preserves the exact input percentage used in calculations. Optional people defaults to 1. Set round_up=1 to increase the total to a whole major unit; increment sets a different positive increment, up to 100 major units. This increase is part of the returned tip. Optional cash rounding follows separately and reports its own adjustment.

Use `detail=summary` to compare totals without per-person results. Each option has an empty shares array and null sums_match. The default `detail=full` returns the split.

### Settlement

POST /v1/settle takes `payments: [{payer, amount, currency?, for, weights?}]` or `balances: [{person, balance}]`, never both. Positive balances receive money; negative balances owe. Direct balances must sum to exactly zero after input rounding.

Optional people fixes membership and order. Otherwise participants are collected from all payers and named recipients before expanding `for: "all"`. Payment for accepts a recipient list or all; optional weights match recipient order. Outside balanced mode, first and last use recipient order. The greedy largest-creditor/largest-debtor method is deterministic, gives at most n−1 transfers, and is near-minimal. It does not guarantee the fewest possible transfers. Ties follow person input order.

Set `prefer` to `largest_creditor` (default) or `fewest`. The latter pairs equal opposite balances, then finds a minimum transfer plan for up to 14 remaining balances. Larger cases use greedy matching. Check `method` for `minimum_transfers` or `greedy_max_balance`. Each transfer has a sentence in the requested language, with English fallback outside the catalog. The sender pays `fee_per_transfer` separately in the output currency. Fees are reported per transfer and as `total_fees`, outside the zero-sum balances.

For a trip, set `base` and supply `rates` as units per one base unit. For example, `{"base":"EUR","rates":{"THB":"38.9","JPY":"162.3"}}` uses illustrative rates. The base rate is 1. Positive rates may have six decimal places and a maximum of 1000000. No quotes are fetched. The output uses `currency` unless `output_currency` overrides it. A payment without a currency uses `currency`, or the output currency if omitted.

FairBill multiplies each payment by the output rate and divides by the source rate, rounding once to output minor units before splitting it. The response includes `rates_used` and `converted_payments` in input order. Direct balances must already use the output currency.

The response returns `rates_supplied` as provided, including decimal strings. Each cross-currency entry in `converted_payments` has an `fx` record. If input rounding is enabled, `source_residual_minor` gives the input minus the rounded source amount in source minor units. The audit also includes `source_digits` and `output_digits`. Divide the original amount by `source_rate` to get `base_amount_exact`, multiply by `output_rate`, then scale into `output_minor_exact`. There is no intermediate base rounding. Round once halfway away from zero to `rounded_minor`. The signed `residual_minor` equals exact minus rounded units. Exact fields use integer or fraction strings such as `100/3`. Same-currency payments skip conversion.

### Cash rounding

When using round_up on tips or itemized bills, the increment (default 1) must be a multiple of cash_increment. For example, use 0.10 with 0.05. A step of 0.02 with 0.05 returns 422 INCOMPATIBLE_INCREMENTS.

Set cash_increment=0.05 for cash payments. The bill total is rounded to the nearest increment, half up. The adjusted total is allocated to people in whole increments, conserving that total. This can change the original total. The response reports rounding_difference and each person’s cash_adjustment. Cash rounding is supported by splits, itemized bills and tips, and does not apply to settlement.

## Errors

```json
{"error":{"code":"INVALID_INPUT","message":"Expected an integer from 1 to 200.","field":"people","pointer":"people","docs":"https://fairbill.nuttakul-sv.workers.dev/#errors"}}
```

Every error contains `code`, `message`, `field`, `pointer` and `docs`. The pointer names the GET parameter or points to a JSON value in a POST body, for example `/items/0/price`. An empty string points to the whole body. Field and pointer are null when unavailable. CORS applies to errors too.

| Status | Meaning |
| --- | --- |
| 400 | Malformed input or JSON, unknown parameter or invalid syntax |
| 404 | Unknown route |
| 405 | Wrong method; see Allow header |
| 413 | Body exceeds 102,400 bytes or URL exceeds 16,384 bytes |
| 415 | POST content type must be application/json |
| 422 | Semantic error, duplicate identity, incompatible options or work limit |
| 429 | Too many requests; Retry-After: 60, Cache-Control: no-store |
| 500 | Unexpected failure with a generic message |

Codes include INVALID_INPUT, INVALID_JSON, EXCESS_PRECISION, LIMIT_EXCEEDED, ZERO_WEIGHTS, PERCENT_SUM, EXCESS_DISCOUNT, EXCESS_TAX, UNBALANCED, BODY_TOO_LARGE, URL_TOO_LARGE, WORK_LIMIT_EXCEEDED, INCOMPATIBLE_INCREMENTS, MISSING_RATE, CASH_MISMATCH, AMOUNT_MISMATCH, NOT_FOUND, METHOD_NOT_ALLOWED and RATE_LIMITED. Errors use Cache-Control: no-store. Wait for Retry-After before retrying 429. Retry transient 500 failures with backoff. Correct other 4xx requests first.

Health, POST, preflight and error responses use `no-store`. GET calculations use `private, no-store`. The docs, specification and text summary are public for 300 seconds. The two catalogs are public for 3,600 seconds. Send the strong ETag in If-None-Match to receive 304 when unchanged. The stale-while-revalidate windows are 3,600 seconds for docs and 86,400 seconds for catalogs. Legacy demo links with a state query use no-store.

## Limits & fair use

120 requests per minute per IP address, counted separately in each Cloudflare location; over the limit you get 429 with Retry-After.

GET /v1/health and OPTIONS preflight are exempt. Requests are allowed if the rate limiter is unavailable.

| Input | Limit |
| --- | --- |
| Simple splits, tips and direct balances | 200 people |
| Bills and payment trips | 100 people, 128 rows, 1,024 recipient entries |
| Bills with per-item rates | 64 people, 64 rows, 512 recipient entries |
| Personal extras | 200 per bill |
| Currencies in payments and output | 8 distinct codes combined |
| Tip comparisons | 20 options and 400 total shares in full mode. Summary allows all 20 options for 200 people |
| Amounts, aggregate totals and aggregate credit | 1,000,000,000,000 major units |
| Body and URL | 102,400 UTF-8 bytes per body and 16,384 per full URL |
| Demo share link | 12,000 characters |

Count recipients before exclusions. Each “all” counts the full group. For 422 WORK_LIMIT_EXCEEDED, reduce the group or rows, or request a tip summary. Splitting bills into separate requests can change rounding and transfer counts.

- Use your own tax rules and exchange rates. The calculator presets are illustrative. FairBill does not process payments, verify rates or determine tax obligations.
- Reuse cached results and avoid unnecessary repeated requests. Hosting free-tier limits apply; no availability guarantee is offered.

## Privacy

The application processes requests in memory. It does not write submitted data or IP addresses to an application database or application logs. Your IP address is used for short-lived rate limiting. Cloudflare may process network and request metadata, including URLs, under its own privacy and security policies. Avoid sensitive information in URLs.

Editing the demo keeps bill data out of the address bar. Sharing is optional and requires confirmation. A shared link contains the current bill in its fragment, including personal names and amounts. The fragment is not part of the HTTP request, but anyone with the link can read it and browsers may retain it. Legacy query links may reach hosting logs. The demo removes shared state from the address bar after opening and waits for you to calculate. Simple split and tip requests send amounts in GET URLs. Use POST directly for sensitive bills.

## Versioning and deprecation

Within `/v1`, we may add optional fields and compatible features. Read responses by field name and ignore unknown fields. Changes to formulas or field meanings that affect results include migration notes in the changelog. Breaking contracts use a new major path such as `/v2`. We will give at least 90 days’ notice before retiring an endpoint, with a changelog notice, Deprecation and Sunset headers and a link to migration guidance.

## Data sources & licenses

Accounting digits come from the numeric minor-unit fields in [SIX ISO 4217 List One](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml), published 2026-09-17. The service supports the intersection of the runtime currency list and numeric entries for ISO precision. Other runtime currencies use display precision.

Currency codes, display digits, names and formatted strings come from the runtime’s [ECMA-402 Intl implementation](https://tc39.es/ecma402/), using locale data such as [Unicode CLDR](https://cldr.unicode.org/) under the [Unicode License](https://www.unicode.org/license.txt). Data can change with runtime updates. There is no external data feed. The service uses only supplied amounts and rates; it does not determine applicable tax rules.

Application code: MIT. Hono: MIT. This API has no other runtime dependency.

## Run locally

Node 24 or later is recommended. Dependencies are recorded in package-lock.json. The illustration tests use Python 3’s standard XML parser.

```bash
npm install
npm run dev
npm test -- --maxWorkers=4
npm run typecheck
node scripts/bench.mjs 100
```

The benchmark uses Node 24.6 or later and runs each endpoint in process. It reports first-call wall time, warm thread CPU percentiles, response size, heap samples and process memory. These local estimates include runtime overhead. Verify production CPU and isolate memory separately on Workers.

The development server normally listens on http://localhost:8787. Wrangler is invoked by the dev/deploy scripts; first use needs network access to obtain it if it is not cached. No extra runtime package is needed. Tests use app.request directly without a Workers runtime. CI uses npm ci, typecheck and tests on Node 24.

## Deploy

```bash
npm run deploy
```

Wrangler prompts for Cloudflare authentication if needed. Set your Workers subdomain to match the Base URL or use the URL returned by deployment. HTTPS is provided by Workers. Wrangler configures the RATE_LIMITER binding from wrangler.toml with namespace 1103, a limit of 120, and a period of 60 seconds. No secrets, bill storage, cookies or nodejs_compat flag are required. The calculator uses the serving origin. The specification lists the public deployment first and the relative server second.

After deployment, verify /v1/health, the demo and CORS.

Proposed public-apis category: Finance. Listing description:

> Split bills equally, by shares or by item, with tax, tip and currency-aware rounding

## Contributing

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). See [CONTRIBUTING.md](CONTRIBUTING.md). Include a small reproducible request with calculation changes. Preserve exact totals and update docs and tests.

## License

[MIT](LICENSE). Copyright (c) 2026 nuttakulsv.
