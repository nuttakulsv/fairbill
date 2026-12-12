# FairBill

Split a bill between friends so everyone pays the right amount and the total still adds up.

Base URL:

```bash
export BASE_URL='https://fairbill.nuttakulsv.workers.dev'
```

This is the deployment target. Verify your deployment before using it.

Free public HTTP API. No key. No account. CORS enabled. Source: [nuttakulsv/fairbill](https://github.com/nuttakulsv/fairbill).

## Why

Dinners, trips, rent and groceries often leave someone paying a different share. Dividing 100 by three must conserve every cent, including in currencies with zero or three decimal places. FairBill calculates the shares and the transfers needed to settle a group’s payments.

## Quick start

Set the base URL above once as a shell variable. For local development, use `http://localhost:8787` instead.

These response examples were captured directly from the application and are checked by tests.

```bash
curl "$BASE_URL/v1/health?pretty=1"
```

```json
{
  "status": "ok",
  "version": "1.0.0"
}
```

```bash
curl "$BASE_URL/v1/split/equal?total=100&people=3&currency=USD&pretty=1"
```

```json
{
  "currency": "USD",
  "locale": "en",
  "original_total": {
    "amount": 100,
    "minor_units": "10000",
    "formatted": "$100.00"
  },
  "total": {
    "amount": 100,
    "minor_units": "10000",
    "formatted": "$100.00"
  },
  "rounding_difference": {
    "amount": 0,
    "minor_units": "0",
    "formatted": "$0.00"
  },
  "shares": [
    {
      "person": "Person 1",
      "amount": 33.34,
      "minor_units": "3334",
      "formatted": "$33.34",
      "extra_minor_unit": true,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "$0.00"
      }
    },
    {
      "person": "Person 2",
      "amount": 33.33,
      "minor_units": "3333",
      "formatted": "$33.33",
      "extra_minor_unit": false,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "$0.00"
      }
    },
    {
      "person": "Person 3",
      "amount": 33.33,
      "minor_units": "3333",
      "formatted": "$33.33",
      "extra_minor_unit": false,
      "cash_adjustment": {
        "amount": 0,
        "minor_units": "0",
        "formatted": "$0.00"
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
| GET | /v1/split/percent | Percentage shares; total, percents, optional names |
| POST | /v1/split/itemized | Items, tax, tip, service and discount |
| GET | /v1/tip | Compare tip options and per-person totals |
| POST | /v1/settle | Net balances and near-minimal transfers |
| GET | /v1/currencies | Supported codes, localized names, minor units and samples |
| GET | /v1/format | Format a signed currency amount |

Every path supports OPTIONS preflight. GET routes also support HEAD. Unknown paths return JSON 404. Use the root page for copy-paste curl requests for every endpoint. [Browser, Node, Python and Sheets examples](examples/) show other ways to call the API.

## Parameters

Money is in major units. Send decimal strings such as `"12.34"` to preserve exact input. JSON numbers are also accepted. No grouping, exponent notation or leading plus signs. Negative amounts are accepted only by format and direct settlement balances. Currency precision comes from Intl, with no hard-coded currency table.

| Common parameter | Default | Meaning |
| --- | --- | --- |
| currency | USD | Uppercase supported ISO 4217 code from /v1/currencies |
| locale | en | BCP 47 locale; well-formed unsupported tags use runtime fallback |
| decimal | dot | comma accepts strings like 12,34; dot strings are then rejected |
| round | 0 | 1 permits excess money decimals, rounding halfway away from zero |
| remainder | first | first, last or random tie order for largest remainders |
| seed | none | Required for random; nonempty text, at most 128 characters |
| cash_increment | none | Positive exact currency increment, at most 100 major units |
| pretty | 0 | 1 adds JSON indentation |

Common options apply to split and tip endpoints. Format accepts currency, locale, decimal and round. Currencies accepts locale. Settlement accepts all common calculation options except cash_increment. POST options go in JSON bodies, where round is a boolean. POST query locale overrides body locale; pretty stays in the query. Unknown parameters and duplicate query keys are rejected.

`weights`, `percents`, `percent` and `names` are comma-separated query lists. Numeric entries in these lists always use decimal points, even with decimal=comma. Weights are nonnegative, at most 1000000, with at least one positive weight. Percentages range from 0 to 100; split percentages must sum to 100 within 0.000001 percentage point. Accepted percentages are normalized to conserve the total. Weights, percentages and quantities accept up to six decimal places. Quantities must be positive and at most 1000000. Names must be unique after trimming, have at most 100 characters and contain no control characters. Use JSON for names containing commas.

The largest-remainder method allocates spare minor units to the largest fractional remainders. Ties follow input order, reversed order, or a seeded reproducible shuffle. `extra_minor_unit` refers to the split before cash rounding. Every money object returns a numeric `amount`, exact signed integer string `minor_units`, and locale-correct `formatted` text. Use minor_units for exact downstream arithmetic at large magnitudes. All internal money calculations use integers.

### Itemized bills

POST /v1/split/itemized requires `people: ["Ann", "Bo"]` and `items: [{name, price, qty?, shared_by}]`. Each shared_by is a list of existing people or `"all"`. Quantity defaults to 1. Each line’s price × quantity is rounded halfway up to minor units before equal allocation to recipients; ties follow global people order.

Optional adjustments:

- `discount: {percent}` or `{amount}`
- `service_charge: {percent}`
- `tax: {rate, included?}` or `{amount, included?}`
- `tip: {percent, on?}` or `{amount, on?}`

Supply exactly one of rate/percent and amount. Tax rate is a percentage: 10 means 10%. Tax included defaults to false; tip on defaults to pre_tax and also accepts post_tax.

Order: discount on subtotal, service on discounted subtotal, tax on discounted subtotal plus service, then tip. Included tax is extracted as base × rate / (100 + rate) and is reported without being added twice. A pre_tax tip excludes included tax; post_tax includes tax. Adjustments are allocated proportionally to each person’s original subtotal. A discount cannot exceed subtotal. Included tax cannot exceed its base. A nonzero adjustment with a zero allocation base returns 422.

### Tips

GET /v1/tip takes amount and a comma-separated percent list (1–20 entries). The returned percent is rounded to two decimals; percent_exact preserves the exact input percentage used in calculations. Optional people defaults to 1. Set round_up=1 to increase the total to a whole major unit; increment sets a different positive increment, up to 100 major units. This increase is part of the returned tip. Optional cash rounding follows separately and reports its own adjustment.

### Settlement

POST /v1/settle takes `payments: [{payer, amount, for, weights?}]` or `balances: [{person, balance}]`, never both. Positive balances receive money; negative balances owe. Direct balances must sum to exactly zero after input rounding.

Optional people fixes membership and order. Otherwise participants are collected from all payers and named recipients before expanding `for: "all"`. Payment for accepts a recipient list or all; optional weights match recipient order. Remainder ties use recipient order. The greedy largest-creditor/largest-debtor method is deterministic, gives at most n−1 transfers, and is near-minimal. It does not guarantee the fewest possible transfers. Ties follow person input order.

### Cash rounding

Set cash_increment=0.05 for cash payments. The bill total is rounded to the nearest increment, half up. The adjusted total is allocated to people in whole increments, conserving that total. This can change the original total. The response reports rounding_difference and each person’s cash_adjustment. Cash rounding is supported by splits, itemized bills and tips, and does not apply to settlement.

## Errors

```json
{"error":{"code":"INVALID_INPUT","message":"Expected an integer from 1 to 200.","field":"people"}}
```

field is omitted when irrelevant. CORS applies to errors too.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input, unsupported fields, malformed JSON or wrong content type |
| 404 | Unknown route |
| 405 | Wrong method; see Allow header |
| 413 | Body or URL exceeds 100 KB |
| 422 | Excess money precision, value limit, invalid percentage sum or unbalanced settlement |
| 500 | Unexpected failure with a generic message |

Codes include INVALID_INPUT, INVALID_JSON, EXCESS_PRECISION, LIMIT_EXCEEDED, ZERO_WEIGHTS, PERCENT_SUM, EXCESS_DISCOUNT, EXCESS_TAX, UNBALANCED, BODY_TOO_LARGE, NOT_FOUND and METHOD_NOT_ALLOWED. Errors use Cache-Control: no-store. Successful responses use public, max-age=86400.

## Limits & fair use

- Up to 200 people and 500 items or payments per request.
- Amounts and aggregate bill/payment totals up to 1000000000000 major units. Direct balances have the same limit per person and for aggregate credit.
- Bodies and URLs up to 100 KB (102400 UTF-8 bytes). POST requires Content-Type: application/json.
- No currency conversion, exchange rates or local tax determination.
- Reuse cached results and avoid unnecessary repeated requests. Hosting free-tier limits apply; no availability guarantee is offered.

## Privacy

No authentication, cookies, tracking or storage of request data in the application. Calculations are stateless. Query strings may appear in browser history or hosting infrastructure logs. Use POST for personal bill details. Hosting providers may process standard connection metadata. Clients can cache responses.

## Data sources & licenses

Currency codes, digits, names and formatted strings come from the runtime’s [ECMA-402 Intl implementation](https://tc39.es/ecma402/), using locale data such as [Unicode CLDR](https://cldr.unicode.org/) under the [Unicode License](https://www.unicode.org/license.txt). Data can change with runtime updates. There is no external data feed. The service uses only supplied amounts and rates; it does not determine applicable tax rules.

Application code: MIT. Hono: MIT. This API has no other runtime dependency.

## Run locally

Node 24 or later is recommended. Dependencies are recorded in package-lock.json.

```bash
npm install
npm run dev
npm test -- --maxWorkers=4
npm run typecheck
```

The development server normally listens on http://localhost:8787. Wrangler is invoked by the dev/deploy scripts; first use needs network access to obtain it if it is not cached. No extra runtime package is needed. Tests use app.request directly without a Workers runtime. CI uses npm ci, typecheck and tests on Node 24.

## Deploy

```bash
npm run deploy
```

Wrangler prompts for Cloudflare authentication if needed. Set your Workers subdomain to match the Base URL or use the URL returned by deployment. HTTPS is provided by Workers. No bindings, secrets, storage, cookies or nodejs_compat flag are required. The root docs and specification use the serving origin.

Deployment and publication are separate owner actions. After deployment, verify /v1/health, the demo and CORS. Then publish the repository under nuttakulsv/fairbill.

Proposed public-apis category: Finance. Listing description:

> Split bills equally, by shares or by item, with tax, tip and currency-aware rounding

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Include a small reproducible request with calculation changes. Preserve exact totals and update docs and tests.

## License

[MIT](LICENSE). Copyright (c) 2026 nuttakulsv.
