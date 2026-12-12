type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const text: Schema = { type: 'string' };
const boolean: Schema = { type: 'boolean' };
const array = (items: Schema, maxItems = 200): Schema => ({ type: 'array', items, minItems: 1, maxItems });
const obj = (properties: Record<string, Schema>, required = Object.keys(properties)): Schema => ({ type: 'object', properties, required, additionalProperties: false });
const amount: Schema = { oneOf: [{ type: 'string', pattern: '^\\d+(?:[.,]\\d+)?$', maxLength: 64 }, { type: 'number', minimum: 0, maximum: 1e12 }], description: '0 to 1000000000000 major units. Decimal strings preserve exact input. No grouping or exponent notation. Currency precision applies unless round is enabled.', examples: ['12.34'] };
const signedAmount: Schema = { oneOf: [{ type: 'string', pattern: '^-?\\d+(?:[.,]\\d+)?$', maxLength: 64 }, { type: 'number', minimum: -1e12, maximum: 1e12 }] };
const scalar: Schema = { oneOf: [{ type: 'string', pattern: '^\\d+(?:[.,]\\d{1,6})?$' }, { type: 'number', minimum: 0, maximum: 1e6 }], description: 'Nonnegative, at most six decimal places, maximum 1000000.' };
const percent: Schema = { oneOf: [{ type: 'string', pattern: '^(?:0*100(?:[.,]0{1,6})?|0*\\d{1,2}(?:[.,]\\d{1,6})?)$' }, { type: 'number', minimum: 0, maximum: 100 }], description: 'Percentage from 0 to 100 inclusive, at most six decimal places.' };
const person: Schema = { type: 'string', minLength: 1, maxLength: 100, description: 'Unique after trimming. No control characters.' };
const people = { ...array(person), uniqueItems: true };
const commonProperties: Record<string, Schema> = {
  currency: { type: 'string', pattern: '^[A-Z]{3}$', default: 'USD', description: 'A code returned by /v1/currencies. Validated using Intl.supportedValuesOf("currency").' },
  locale: { type: 'string', default: 'en', maxLength: 100, description: 'Well-formed BCP 47 language tag. Unsupported but well-formed tags use runtime locale fallback.' },
  decimal: { type: 'string', enum: ['dot', 'comma'], default: 'dot', description: 'Decimal separator for string amounts and JSON scalar values. Comma-separated query lists always use decimal points.' },
  round: { type: 'boolean', default: false, description: 'Round excess money decimals halfway away from zero. Queries use 0 or 1.' },
  remainder: { type: 'string', enum: ['first', 'last', 'random'], default: 'first', description: 'Tie order for largest remainders. random requires seed.' },
  seed: { type: 'string', minLength: 1, maxLength: 128 },
  cash_increment: { ...amount, description: 'Positive cash increment, at most 100 major units; exact currency precision required. The total is rounded to the nearest increment (half up), then allocated in increments. Adjustments are reported.' },
};
const queryParameter = (name: string, schema: Schema, required = false, description?: string) => ({ name, in: 'query', required, schema, ...(description ? { description } : {}) });
const pretty = queryParameter('pretty', { type: 'string', enum: ['0', '1'], default: '0' });
const common = Object.entries(commonProperties).map(([name, schema]) => queryParameter(name, name === 'round' ? { type: 'string', enum: ['0', '1'], default: '0' } : schema));
const commonFor = (...names: string[]) => common.filter(p => names.includes(p.name));
const money = obj({ amount: { type: 'number' }, minor_units: { type: 'string', pattern: '^-?\\d+$' }, formatted: text });
const share = obj({ person, amount: { type: 'number' }, minor_units: { type: 'string' }, formatted: text, extra_minor_unit: boolean, cash_adjustment: ref('Money') });
const splitProperties = {
  currency: text, locale: text, original_total: ref('Money'), total: ref('Money'), rounding_difference: ref('Money'), shares: array(ref('Share')), sums_match: { const: true },
};
const error = { description: 'Invalid input, unknown route, unsupported method, body limit, or semantic validation error. Errors have no-store caching.', content: { 'application/json': { schema: ref('Error'), example: { error: { code: 'INVALID_INPUT', message: 'Expected an integer from 1 to 200.', field: 'people' } } } } };
function response(schema: Schema, example?: unknown) {
  return { description: 'Successful response. CORS: Access-Control-Allow-Origin: *. Cache-Control: public, max-age=86400.', content: { 'application/json': { schema, ...(example === undefined ? {} : { example }) } } };
}
function operation(summary: string, parameters: unknown[], schema: Schema, extras: Record<string, unknown> = {}) {
  return { summary, parameters: [...parameters, pretty], responses: { '200': response(schema), '400': error, '404': error, '405': error, '413': error, '422': error, '500': { ...error, description: 'Unexpected internal failure. No internal error details are returned.' } }, ...extras };
}
const requestBody = (schema: Schema, example: unknown) => ({ required: true, content: { 'application/json': { schema, example } } });
const jsonOptions = { ...commonProperties };
const adjustment = (rateKey: string, extras: Record<string, Schema> = {}): Schema => ({ ...obj({ [rateKey]: percent, amount, ...extras }, []), oneOf: [{ required: [rateKey], not: { required: ['amount'] } }, { required: ['amount'], not: { required: [rateKey] } }] });

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'FairBill', version: '1.0.0',
    description: 'Split bills equally, by shares or by item, with tax, tip and currency-aware rounding. Free, no key, stateless, CORS enabled. All paths support OPTIONS (204). Unknown and duplicate parameters are rejected. Limits: 200 people, 500 items or payments, 100 KB UTF-8 bodies and URLs, 1000000000000 major units per amount and aggregate total. Largest remainders use input order by default. Integer minor-unit strings preserve exact amounts; JSON numbers may be approximate at large magnitudes. POST locale query overrides body locale. No exchange rates or currency conversion.',
    license: { name: 'MIT', identifier: 'MIT' },
  },
  servers: [{ url: '/' }],
  security: [],
  paths: {
    '/': { get: operation('Documentation and interactive demo', [], {}, { responses: { '200': { description: 'Self-contained documentation.', content: { 'text/html': { schema: text } } }, '400': error, '405': error, '413': error } }) },
    '/openapi.json': { get: operation('OpenAPI 3.1 specification', [], { type: 'object' }) },
    '/llms.txt': { get: operation('Plain-text API summary', [], {}, { responses: { '200': { description: 'Plain-text endpoint summary.', content: { 'text/plain': { schema: text } } }, '400': error, '405': error, '413': error } }) },
    '/v1/health': { get: operation('Health and version', [], obj({ status: { const: 'ok' }, version: { const: '1.0.0' } })) },
    '/v1/split/equal': { get: operation('Split a total equally', [queryParameter('total', amount, true), queryParameter('people', { type: 'integer', minimum: 1, maximum: 200 }, true), queryParameter('names', text, false, 'Comma-separated unique names, matching people count.'), ...common], ref('Split')) },
    '/v1/split/shares': { get: operation('Split by relative weights', [queryParameter('total', amount, true), queryParameter('weights', { type: 'string', example: '2,1,1' }, true, '1 to 200 comma-separated weights, each 0 to 1000000 with up to six decimal places. At least one positive.'), queryParameter('names', text, false, 'Comma-separated unique names matching weights count.'), ...common], ref('Split')) },
    '/v1/split/percent': { get: operation('Split by percentages', [queryParameter('total', amount, true), queryParameter('percents', { type: 'string', example: '50,30,20' }, true, '1 to 200 percentages, each 0 to 100 with up to six decimal places. Sum must be 100 within 0.000001 percentage point. Accepted weights are normalized to conserve the total.'), queryParameter('names', text), ...common], ref('Split')) },
    '/v1/split/itemized': { post: operation('Split items, discount, service, tax and tip', commonFor('locale'), ref('ItemizedResult'), {
      description: 'Each line is price × quantity rounded halfway up to a currency minor unit, then split equally among shared_by. Ties follow global people order. Discount applies to subtotal; service to discounted subtotal; tax to discounted subtotal plus service. Included tax is extracted using base × rate / (100 + rate). pre_tax tip excludes included tax; post_tax includes tax. All adjustments are allocated proportionally to original person subtotals. Included tax is reported but not added twice. A nonzero adjustment on a zero subtotal returns 422.',
      requestBody: requestBody(ref('ItemizedInput'), { currency: 'USD', people: ['Ann', 'Bo'], items: [{ name: 'Dinner', price: '40.00', qty: 1, shared_by: 'all' }], tax: { rate: 10, included: false }, tip: { percent: 15, on: 'pre_tax' } }),
    }) },
    '/v1/tip': { get: operation('Compare tips and per-person totals', [queryParameter('amount', amount, true), queryParameter('percent', { type: 'string', example: '15,18,20' }, true, '1 to 20 percentages from 0 to 100, up to six decimal places.'), queryParameter('people', { type: 'integer', minimum: 1, maximum: 200, default: 1 }), queryParameter('round_up', { type: 'string', enum: ['0', '1'], default: '0' }), queryParameter('increment', amount, false, 'Requires round_up=1. Defaults to one major unit. Positive, at most 100 major units. Added rounding is part of the tip; subsequent cash rounding is reported separately.'), ...common], ref('TipResult')) },
    '/v1/settle': { post: operation('Compute net balances and near-minimal transfers', commonFor('locale'), ref('Settlement'), {
      description: 'Positive balances receive money; negative balances owe. Greedy maximum creditor / maximum debtor, ties by person input order. At most n−1 transfers, but the global minimum is not guaranteed. Payment recipients keep their given order for remainder ties. all means every person in people, or all payers and explicit recipients across all payments if people is omitted. Explicit people fixes ordering and rejects unknown names. Weights match recipient order. No cash rounding.',
      requestBody: requestBody(ref('SettleInput'), { currency: 'USD', people: ['Ann', 'Bo', 'Cy'], payments: [{ payer: 'Ann', amount: '90', for: 'all' }] }),
    }) },
    '/v1/currencies': { get: operation('Currency codes, localized names, minor units and samples', commonFor('locale'), obj({ locale: text, currencies: array(obj({ code: text, name: text, minor_units: { type: 'integer' }, sample: text }), 1000) })) },
    '/v1/format': { get: operation('Format a signed currency amount', [queryParameter('amount', signedAmount, true), ...commonFor('currency', 'locale', 'decimal', 'round')], obj({ currency: text, locale: text, ...money.properties as Record<string, Schema> })) },
  },
  components: { schemas: {
    Money: { ...money, description: 'amount is a JSON number in major units; minor_units is the exact signed integer string; formatted uses Intl.NumberFormat. Use minor_units for exact downstream arithmetic.', example: { amount: 12.34, minor_units: '1234', formatted: '$12.34' } },
    Error: obj({ error: obj({ code: { type: 'string', pattern: '^[A-Z][A-Z0-9_]*$' }, message: text, field: text }, ['code', 'message']) }),
    Share: share,
    Split: obj(splitProperties),
    ItemizedInput: obj({ ...jsonOptions, people, items: array(obj({ name: person, price: amount, qty: { ...scalar, description: 'Positive, up to 1000000; default 1.' }, shared_by: { oneOf: [{ const: 'all' }, people] } }, ['name', 'price', 'shared_by']), 500),
      discount: adjustment('percent'), service_charge: obj({ percent }), tax: adjustment('rate', { included: { type: 'boolean', default: false } }), tip: adjustment('percent', { on: { type: 'string', enum: ['pre_tax', 'post_tax'], default: 'pre_tax' } }),
    }, ['people', 'items']),
    ItemizedResult: obj({ currency: text, locale: text, items: array(obj({ name: text, quantity: { type: 'number' }, total: ref('Money'), shared_by: people }), 500), tax_included: boolean, tip_on: { type: 'string', enum: ['pre_tax', 'post_tax'] }, subtotal: ref('Money'), discount: ref('Money'), service: ref('Money'), tax: ref('Money'), tip: ref('Money'), original_total: ref('Money'), total: ref('Money'), rounding_difference: ref('Money'),
      people: array(obj({ person, subtotal: ref('Money'), discount: ref('Money'), service: ref('Money'), tax: ref('Money'), tip: ref('Money'), total: ref('Money'), cash_adjustment: ref('Money') })), sums_match: { const: true },
    }),
    TipResult: obj({ currency: text, locale: text, amount: ref('Money'), options: array(obj({ percent: { type: 'number', description: 'Percentage rounded to two decimals for display.' }, percent_exact: { type: 'string', description: 'Exact input percentage with six decimal places, used in the calculation.' }, tip: ref('Money'), tip_before_round_up: ref('Money'), round_up_adjustment: ref('Money'), ...splitProperties }), 20) }),
    SettleInput: { ...obj({ ...Object.fromEntries(Object.entries(jsonOptions).filter(([key]) => key !== 'cash_increment')), people,
      payments: array(obj({ payer: person, amount, for: { oneOf: [{ const: 'all' }, people] }, weights: array(scalar) }, ['payer', 'amount', 'for']), 500),
      balances: array(obj({ person, balance: signedAmount })),
    }, []), oneOf: [{ required: ['payments'], not: { required: ['balances'] } }, { required: ['balances'], not: { required: ['payments'] } }] },
    Settlement: obj({ currency: text, locale: text, method: { const: 'greedy_max_balance' }, note: text, balances: array(obj({ person, ...money.properties as Record<string, Schema> })), transfers: { type: 'array', maxItems: 199, items: obj({ from: person, to: person, amount: ref('Money') }) }, settled: { const: true } }),
  } },
};
