import { errorBody } from './lib/validation.ts';
import { limits, MAX_MEMBERS, MAX_ROWS } from './lib/limits.ts';
import { cachePolicy, privacy } from './policy.ts';
import { currencies, format } from './lib/catalog.ts';
import { locales } from './lib/locales.ts';
import { custom, split } from './lib/splits.ts';
import { itemized } from './lib/itemized.ts';
import { settle } from './lib/settle.ts';
import { tip } from './lib/tip.ts';

export const live = 'https://fairbill.nuttakul-sv.workers.dev';
export const health = { status: 'ok', version: '1.4.0' };

type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const text: Schema = { type: 'string' };
const boolean: Schema = { type: 'boolean' };
const array = (items: Schema, maxItems = 200): Schema => ({ type: 'array', items, minItems: 1, maxItems });
const obj = (fields: Record<string, Schema>, required = Object.keys(fields), optional: Record<string, Schema> = {}): Schema => {
  const metadata = fields.locale === text ? { locale_requested: text, warnings: { type: 'array', items: text } } : {};
  return { type: 'object', properties: { ...fields, ...metadata, ...optional }, required, additionalProperties: false };
};
function decimal(max: number, six = false, signed = false, positive = false): Schema {
  const length = String(max).length - 1;
  const fraction = six ? '{1,6}' : '+';
  const plain = '^' + (signed ? '-?' : '') + (positive ? '(?!0+(?:[.,]0+)?$)' : '') +
    '0*(?:[0-9]{1,' + length + '}(?:[.,][0-9]' + fraction + ')?|' + max + '(?:[.,]0' + fraction + ')?)$';
  const localized = (signed ? '-?' : '') + "[0-9٠-٩۰-۹०-९০-৯๐-๙０-９][0-9٠-٩۰-۹०-९০-৯๐-๙０-９.,，．٫٬ '\u00a0\u202f’]*";
  const pattern = six ? plain : '(?:' + plain + '|^(?!-?[0-9]+(?:[.,][0-9]+)?$)' + localized + '$)';
  return { oneOf: [
    { type: 'string', pattern, maxLength: 64 },
    { type: 'number', maximum: max, ...(positive ? { exclusiveMinimum: 0 } : { minimum: signed ? -max : 0 }),
      ...(six ? { multipleOf: 0.000001 } : {}) },
  ] };
}
const amount = { ...decimal(1e12), description: '0 to 1000000000000 major units. Decimal strings preserve exact input. Currency precision applies unless round is enabled.', examples: ['12.34'] };
const signedAmount = decimal(1e12, false, true);
const scalar = { ...decimal(1e6, true), description: 'Nonnegative, at most six decimal places, maximum 1000000.' };
const positiveScalar = decimal(1e6, true, false, true);
const percent = { ...decimal(100, true), description: 'Percentage from 0 to 100 inclusive, at most six decimal places.' };
const precisionMode = { type: 'string', enum: ['display', 'accounting'], default: 'display',
  description: 'Use Intl display digits or ISO 4217 accounting digits for input, arithmetic and output. Missing numeric ISO entries fall back to display digits.' };
const precisionFields = {
  minor_digits: { type: 'integer' }, accounting_digits: { type: ['integer', 'null'] },
  display_digits: { type: 'integer' }, precision_source: text,
};
const person: Schema = { type: 'string', minLength: 1, maxLength: 100, description: 'Trimmed text without control characters. Names use NFC. Use IDs for duplicate names.' };
const people = { ...array(person), uniqueItems: true };
const roster = array(ref('PersonInput'));
const billRoster = { ...roster, maxItems: MAX_MEMBERS };
const participants = { ...people, maxItems: MAX_MEMBERS };
const commonProperties: Record<string, Schema> = {
  precision_mode: precisionMode,
  currency: { type: 'string', pattern: '^[A-Z]{3}$', default: 'USD', description: 'A code returned by /v1/currencies. Validated using Intl.supportedValuesOf("currency").' },
  locale: { type: 'string', default: 'en', maxLength: 100, description: 'Well-formed BCP 47 language tag. Lookup drops unsupported subtags, then falls back to en. locale_requested reports a different original tag.' },
  numbering_system: { type: 'string', description: 'Intl numbering system, such as latn, arab or deva. Overrides the locale extension for displayed amounts and currency samples.' },
  decimal: { type: 'string', enum: ['dot', 'comma'], description: 'Omit to parse localized amounts, including Indian grouping and local digits. Ambiguous inputs without locale return warnings. Explicit dot or comma requires ungrouped decimals. Comma-separated query lists always use decimal points.' },
  round: { type: 'boolean', default: false, description: 'Round excess money decimals halfway away from zero. Queries use 0 or 1.' },
  remainder: { type: 'string', enum: ['first', 'last', 'random', 'balanced'], default: 'first', description: 'Tie order for largest remainders. random requires seed. balanced pools item remainders for identical groups and payment amounts for equivalent recipient ratios. Ties use input order.' },
  seed: { type: 'string', minLength: 1, maxLength: 128 },
  cash_increment: { ...decimal(100, false, false, true), description: 'Positive cash increment, at most 100 major units; exact currency precision required. The total is rounded to the nearest increment (half up), then allocated in increments. Adjustments are reported.' },
};
const queryParameter = (name: string, schema: Schema, required = false, description?: string) => ({ name, in: 'query', required, schema, ...(description ? { description } : {}) });
const pretty = queryParameter('pretty', { type: 'string', enum: ['0', '1'], default: '0' });
const common = Object.entries(commonProperties).map(([name, schema]) => queryParameter(name, name === 'round' ? { type: 'string', enum: ['0', '1'], default: '0' } : schema));
const commonFor = (...names: string[]) => common.filter(p => names.includes(p.name));
const money = obj({ amount: { type: 'number' }, minor_units: { type: 'string', pattern: '^-?\\d+$' }, formatted: text });
const share = obj({ person, amount: { type: 'number' }, minor_units: { type: 'string' }, formatted: text, extra_minor_unit: boolean, cash_adjustment: ref('Money') }, undefined, { id: person });
const splitProperties = {
  currency: text, locale: text, original_total: ref('Money'), total: ref('Money'), rounding_difference: ref('Money'), shares: array(ref('Share')), sums_match: { const: true },
};
function headers(policy: string) {
  return {
    'Access-Control-Allow-Origin': { schema: { type: 'string', const: '*' } },
    'Cache-Control': { schema: { type: 'string', const: policy } },
    ...(policy.startsWith('public') ? { ETag: { schema: text } } : {}),
  };
}
function error(code: string, message: string, field?: string, pointer: string | null = null) {
  return {
    description: message, headers: headers('no-store'),
    content: { 'application/json': { schema: ref('Error'), example: errorBody(code, message, field, pointer) } },
  };
}
const rateLimited = {
  description: '120 requests per minute per IP address, counted separately in each Cloudflare location; over the limit you get 429 with Retry-After. GET /v1/health and OPTIONS preflight are exempt. Requests are allowed if the rate limiter is unavailable.',
  headers: {
    'Retry-After': { description: 'Seconds to wait before retrying.', schema: { type: 'integer', const: 60 } },
    'Cache-Control': { schema: { type: 'string', const: 'no-store' } },
    'Access-Control-Allow-Origin': { schema: { type: 'string', const: '*' } },
  },
  content: { 'application/json': { schema: ref('Error'), example: errorBody('RATE_LIMITED', 'Too many requests. Try again in a minute.') } },
};
function operation(path: string, operationId: string, summary: string, parameters: unknown[], schema: Schema, method = 'GET') {
  const allowed = ['/v1/split/equal', '/v1/split/shares'].includes(path) ? 'GET or POST' : method;
  const policy = cachePolicy(path, method);
  const isPublic = policy.startsWith('public');
  const media = path === '/' ? 'text/html' : path === '/llms.txt' ? 'text/plain' : 'application/json';
  const field = path === '/v1/settle' ? 'payments.0.amount' : path === '/v1/split/itemized' ? 'items.0.price' :
    path.startsWith('/v1/split/') ? 'total' : 'amount';
  const validator = { name: 'If-None-Match', in: 'header', required: false, schema: text, description: 'Return 304 for a matching public ETag.' };
  return {
    operationId, summary, tags: [isPublic || path === '/v1/health' ? 'Reference' : 'Calculations'],
    parameters: [...parameters, pretty, ...(isPublic ? [validator] : [])],
    responses: {
      '200': { description: 'Successful response.', headers: headers(policy), content: { [media]: { schema } } },
      ...(isPublic ? { '304': { description: 'Unchanged public response.', headers: headers(policy) } } : {}),
      '400': error('INVALID_INPUT', 'Unknown parameter.', 'unknown', method === 'GET' ? 'unknown' : null),
      '404': error('NOT_FOUND', 'Endpoint not found.'),
      '405': error('METHOD_NOT_ALLOWED', 'Use ' + allowed + ' for this endpoint.'),
      '413': method === 'POST' ? error('BODY_TOO_LARGE', 'Request body exceeds 100 KB.', 'body')
        : error('URL_TOO_LARGE', 'Request URL exceeds 16 KB.'),
      ...(method === 'POST' ? { '415': error('INVALID_JSON', 'Use Content-Type: application/json.', 'body') } : {}),
      ...(!isPublic && path !== '/v1/health' ? {
        '422': error('EXCESS_PRECISION', 'This currency allows at most 2 decimal places; use round=1 to round.', field, method === 'GET' ? field : '/' + field.replaceAll('.', '/')),
      } : {}),
      ...(['/v1/locales', '/v1/currencies'].includes(path) ? {
        '422': error('INVALID_INPUT', 'Choose a supported numbering system, such as latn or arab.', 'numbering_system', 'numbering_system'),
      } : {}),
      '500': error('INTERNAL_ERROR', 'The request could not be processed.'),
    },
  };
}
type ExampleInput = Record<string, unknown>;
function limitedOperation(path: string, id: string, summary: string, parameters: unknown[], schema: Schema, example: ExampleInput,
  calculate: (input: ExampleInput) => unknown, description: string, body?: Schema) {
  const result = operation(path, id, summary, parameters.map(parameter => {
    const p = parameter as ReturnType<typeof queryParameter>;
    return !body && Object.hasOwn(example, p.name) ? { ...p, example: p.schema.type === 'integer' ? Number(example[p.name]) : example[p.name] } : p;
  }), schema, body ? 'POST' : 'GET');
  let output: unknown;
  return {
    ...result, description,
    ...(body ? { requestBody: requestBody(body, example) } : { 'x-query': example }),
    responses: {
      ...result.responses, '429': rateLimited,
      '200': { ...result.responses[200], content: { 'application/json': {
        schema, get example() { return output ??= calculate(example); },
      } } },
    },
  };
}
const requestBody = (schema: Schema, example: unknown) => ({ required: true, content: { 'application/json': { schema, example } } });
const jsonOptions = { ...commonProperties };
const order = { type: 'string', enum: ['before_tax', 'after_tax'], default: 'before_tax' };
const tipBase = { type: 'string', enum: ['pre_tax', 'post_tax'], default: 'pre_tax' };
const displayParams = commonFor('locale', 'numbering_system');
const splitParams = [queryParameter('total', amount, true), queryParameter('names', text, false, 'Comma-separated unique names in split order.'), ...common];
const increment = { ...decimal(100, false, false, true), description: 'Requires round_up. Positive exact increment up to 100, default 1.' };
const rounding = 'Round the final total upward before cash rounding. The increase is part of the tip. With round_up, the increment (default 1) must be a multiple of cash_increment or the request returns 422 INCOMPATIBLE_INCREMENTS.';
const splitRule = 'Largest remainders receive extra minor units. Ties follow input order, reverse order or a reproducible seeded shuffle.';
const adjustment = (rateKey: string, extras: Record<string, Schema> = {}): Schema => ({ ...obj({ [rateKey]: percent, amount, ...extras }, []), oneOf: [{ required: [rateKey], not: { required: ['amount'] } }, { required: ['amount'], not: { required: [rateKey] } }] });

export const openapi = {
  openapi: '3.1.0',
  info: {
    contact: { name: 'nuttakulsv', url: 'https://github.com/nuttakulsv/fairbill' },
    title: 'FairBill', version: health.version,
    description: 'Split bills equally, by shares or by item, with tax, tip and currency-aware rounding. Free, no key, stateless, CORS enabled. All paths support OPTIONS (204). GET paths also accept HEAD. Unknown parameters and duplicate query keys are rejected. ' + limits + ' Up to 1000000000000 major units per amount and aggregate total. Excess work returns 422 WORK_LIMIT_EXCEEDED. Largest remainders use input order by default. Integer minor-unit strings preserve exact amounts; JSON numbers may be approximate at large magnitudes. POST locale and numbering_system query parameters override body values. Trip conversions use only the exchange rates in the request. 120 requests per minute per IP address, counted separately in each Cloudflare location; over the limit you get 429 with Retry-After. GET /v1/health and OPTIONS preflight are exempt. Requests are allowed if the rate limiter is unavailable. ' + privacy,
    license: { name: 'MIT', identifier: 'MIT' },
  },
  servers: [{ url: live }, { url: '/' }],
  externalDocs: { url: live + '/' },
  security: [],
  paths: {
    '/': { get: operation('/', 'getDocumentation', 'Documentation and interactive demo', [], text) },
    '/openapi.json': { get: operation('/openapi.json', 'getOpenApi', 'OpenAPI 3.1 specification', [], { type: 'object' }) },
    '/llms.txt': { get: operation('/llms.txt', 'getSummary', 'Plain-text API summary', [], text) },
    '/v1/health': { get: operation('/v1/health', 'getHealth', 'Health and version (rate limit exempt)', [], {
      ...obj({ status: { const: 'ok' }, version: { const: health.version } }), example: health,
    }) },
    '/v1/split/equal': { get: limitedOperation('/v1/split/equal', 'splitEqual', 'Split a total equally', [
      queryParameter('people', { type: 'integer', minimum: 1, maximum: 200 }, true), ...splitParams,
    ], ref('Split'), { total: '3200', people: '3', currency: 'JPY', locale: 'ja-JP' }, q => split(q, 'equal'), splitRule),
      post: limitedOperation('/v1/split/equal', 'splitEqualJson', 'Split equally with a JSON roster', displayParams, ref('Split'),
        { total: '1.234,56', locale: 'de-DE', currency: 'EUR', people: [{ id: 'a', name: 'Sam' }, { id: 'b', name: 'Sam' }] },
        q => split(q, 'equal', true), splitRule, ref('EqualInput')) },
    '/v1/split/shares': { get: limitedOperation('/v1/split/shares', 'splitShares', 'Split by relative weights', [
      queryParameter('weights', text, true, 'Comma-separated weights from 0 to 1000000. At least one must be positive.'), ...splitParams,
    ], ref('Split'), { total: '120', weights: '2,1', names: 'Ana,Leo', currency: 'BRL', locale: 'pt-BR' }, q => split(q, 'shares'), splitRule),
      post: limitedOperation('/v1/split/shares', 'splitSharesJson', 'Split by JSON weights and optional IDs', displayParams, ref('Split'),
        { total: '١٢٠٫٥٠', locale: 'ar-EG', currency: 'EGP', weights: [2, 1], people: ['نور', 'سارة'] },
        q => split(q, 'shares', true), splitRule, ref('SharesInput')) },
    '/v1/split/percent': { get: limitedOperation('/v1/split/percent', 'splitPercent', 'Split by percentages', [
      queryParameter('percents', text, true, 'Comma-separated percentages from 0 to 100, totaling 100 within 0.000001.'), ...splitParams,
    ], ref('Split'), { total: '250', percents: '60,40', currency: 'INR', locale: 'hi-IN', numbering_system: 'deva' }, q => split(q, 'percent'), splitRule) },
    '/v1/split/custom': { get: limitedOperation('/v1/split/custom', 'splitCustom', 'Fix some shares and split the rest equally', [
      queryParameter('amounts', text, true, 'Comma-separated fixed amounts with decimal points. Use * for each person splitting the remainder.'), ...splitParams,
    ], ref('Split'), { total: '10.005', amounts: '2,*,*', currency: 'KWD', locale: 'ar-KW' }, custom,
    'Fixed shares must fit the total and be multiples of the cash increment. Without a star, they must add up exactly. ' + splitRule) },
    '/v1/split/itemized': { post: limitedOperation('/v1/split/itemized', 'splitItemized', 'Split items, discounts, extras and charges', [...displayParams, queryParameter('reconcile', { type: 'string', enum: ['report', 'allocate'] }, false, 'Overrides the JSON reconciliation mode.')], ref('ItemizedResult'),
      { currency: 'EUR', locale: 'fr-FR', people: ['Anne', 'Luc'], items: [
        { name: 'Déjeuner', tax: { rate: 10, included: true }, price: '30', qty: 2, shared_by: 'all', discount: { percent: 10 } },
        { name: 'Café', tax: { rate: 5 }, price: '3', shared_by: 'all', excluded: ['Luc'] },
      ], extras: [{ person: 'Luc', amount: '2' }], receipt_total: '62.15', reconcile: 'allocate', service_charge: { percent: 5, order: 'after_tax' } },
      itemized, 'Use either bill tax or per-item rates. With line rates, unmarked items and extras are exempt. receipt_difference is receipt_total minus the calculated amount before cash rounding. With reconcile=allocate, distribute it by personal total before cash. Round price × quantity, subtract the line discount, then split among shared_by minus excluded. Add personal extras before the bill discount. Allocate adjustments by original subtotal. Included tax is capped at each discounted subtotal plus before-tax service. Rate-based included tax is extracted at rate / (100 + rate). Service before tax enters the tax base. Service after tax uses the taxed amount. Both tip bases include service. ' + rounding, ref('ItemizedInput')) },
    '/v1/tip': { get: limitedOperation('/v1/tip', 'compareTips', 'Compare tips, tax and service charges', [
      queryParameter('detail', { type: 'string', enum: ['full', 'summary'], default: 'full' }, false, 'Full allows 400 shares across options. Summary returns empty shares and null sums_match.'),
      queryParameter('amount', amount, true), queryParameter('percent', text, false, '1–20 comma-separated percentages. Use 0 for no tip.'),
      queryParameter('tip_amount', amount, false, 'One fixed tip instead of percent.'),
      queryParameter('tax_rate', percent), queryParameter('tax_mode', { type: 'string', enum: ['added', 'included'], default: 'added' }),
      queryParameter('service_percent', percent), queryParameter('service_order', order), queryParameter('tip_on', tipBase),
      queryParameter('people', { type: 'integer', minimum: 1, maximum: 200, default: 1 }),
      queryParameter('round_up', { type: 'string', enum: ['0', '1'], default: '0' }), queryParameter('increment', increment), ...common,
    ], ref('TipResult'), { amount: '84.50', percent: '18', people: '2', tax_rate: '8.875', tip_on: 'pre_tax', round_up: '1' },
    tip, 'Supply exactly one of percent or tip_amount. Service before tax enters the tax base. Service after tax uses the taxed amount. Both tip bases include service. ' + rounding) },
    '/v1/settle': { post: limitedOperation('/v1/settle', 'settleTrip', 'Settle a trip in one output currency', displayParams, ref('Settlement'),
      { currency: 'USD', base: 'USD', rates: { THB: '35' }, people: ['Ann', 'Bo'], payments: [
        { payer: 'Ann', amount: '1401', currency: 'THB', for: 'all' }, { payer: 'Bo', amount: '10', currency: 'USD', for: 'all' },
      ], fee_per_transfer: '0.25', prefer: 'fewest' }, settle,
      'Send payments or zero-sum balances. Positive balances receive money. All includes every named participant across payments unless people fixes membership. Weights follow recipient order. Rates quote units per base. Each payment converts once before splitting. rates_supplied preserves input values. Cross-currency fx reports source rounding residual in source minor units, exact base units, exact output minor units, rounded units and the exact minus rounded residual as integer or fraction strings. Senders pay fees separately. Largest creditor first is the default. Fewest pairs opposite balances then finds the exact minimum for up to 14 remaining people, otherwise uses greedy matching.', ref('SettleInput')) },
    '/v1/currencies': { get: limitedOperation('/v1/currencies', 'listCurrencies', 'Find currencies and minor units', [...displayParams, ...commonFor('precision_mode')],
      obj({ locale: text, precision_mode: precisionMode, currencies: array(obj({ code: text, name: text, ...precisionFields, cash_increment: { type: 'null' }, minor_units: { type: 'integer' }, sample: text }), 1000) }),
      { locale: 'fr-FR' }, currencies, 'Currency codes supported by this runtime, with localized names and samples. minor_units is the selected minor_digits count. cash_increment is null because no cash convention is assumed.') },
    '/v1/locales': { get: limitedOperation('/v1/locales', 'listLocales', 'Find supported display locales', displayParams,
      obj({ locale: text, locales: array(obj({ tag: text, name: text, english_name: text, native_name: text, numbering_system: text, sample: text }), 1000) }),
      { locale: 'es-MX' }, locales, 'Names use the requested language. Each sample uses its tag’s digits unless a numbering system is requested.') },
    '/v1/format': { get: limitedOperation('/v1/format', 'formatAmount', 'Format a signed amount', [queryParameter('amount', signedAmount, true),
      ...commonFor('currency', 'precision_mode', 'locale', 'numbering_system', 'decimal', 'round')], obj({ currency: text, locale: text, precision_mode: precisionMode, ...precisionFields, ...money.properties as Record<string, Schema> }),
      { amount: '1234.5', currency: 'EUR', locale: 'de-DE' }, format, 'Use a decimal string to preserve currency precision.') },
  },
  components: { schemas: {
    Money: { ...money, description: 'amount is a JSON number in major units; minor_units is the exact signed integer string; formatted uses Intl.NumberFormat. Use minor_units for exact downstream arithmetic.', example: { amount: 12.34, minor_units: '1234', formatted: '$12.34' } },
    Error: obj({ error: ref('ErrorDetail') }),
    ErrorDetail: obj({ code: { type: 'string', pattern: '^[A-Z][A-Z0-9_]*$' }, message: text,
      field: { type: ['string', 'null'] }, pointer: { type: ['string', 'null'], description: 'GET parameter name or POST JSON Pointer, null if unavailable.' },
      docs: { type: 'string', format: 'uri', const: live + '/#errors' } }),
    PersonInput: { oneOf: [person, obj({ name: person, id: person }, ['name'])] },
    EqualInput: { ...obj({ ...jsonOptions, total: amount, people: { oneOf: [roster, { type: 'integer', minimum: 1, maximum: 200 }] }, names: roster }, ['total']),
      anyOf: [{ required: ['people'] }, { required: ['names'] }], if: { required: ['names'] }, then: { properties: { people: { type: 'integer' } } } },
    SharesInput: { ...obj({ ...jsonOptions, total: amount, weights: array(scalar), people: roster, names: roster }, ['total', 'weights']),
      not: { required: ['people', 'names'] } },
    Share: share,
    Split: obj(splitProperties),
    ItemizedInput: obj({ ...jsonOptions, people: billRoster,
      receipt_total: amount, reconcile: { type: 'string', enum: ['report', 'allocate'], default: 'report' },
      items: array(obj({ name: person, price: amount, tax: obj({ rate: percent, included: boolean }, ['rate']), qty: { ...positiveScalar, description: 'Positive, up to 1000000; default 1.' }, discount: adjustment('percent'), excluded: participants, shared_by: { oneOf: [{ const: 'all' }, participants] } }, ['name', 'price', 'shared_by']), MAX_ROWS),
      extras: array(obj({ person, amount })), round_up: boolean, increment,
      discount: adjustment('percent'), service_charge: obj({ percent, order }, ['percent']), tax: adjustment('rate', { included: { type: 'boolean', default: false } }), tip: adjustment('percent', { on: { type: 'string', enum: ['pre_tax', 'post_tax'], default: 'pre_tax' } }),
    }, ['people', 'items']),
    ItemizedResult: obj({ currency: text, locale: text, items: array(obj({ name: text, gross: ref('Money'), discount: ref('Money'), quantity: { type: 'number' }, total: ref('Money'), shared_by: array(person, MAX_MEMBERS) },
      undefined, { shared_by_ids: array({ type: ['string', 'null'] }, MAX_MEMBERS), taxable: ref('Money'), tax: ref('Money'), tax_included: boolean }), MAX_ROWS), service_order: order, round_up_adjustment: ref('Money'), tax_included: boolean, tip_on: { type: 'string', enum: ['pre_tax', 'post_tax'] }, subtotal: ref('Money'), discount: ref('Money'), service: ref('Money'), tax: ref('Money'), tip: ref('Money'), original_total: ref('Money'), total: ref('Money'), rounding_difference: ref('Money'),
      people: array(obj({ person, extra: ref('Money'),
        rounding: obj({ item_extra_minor_units: { type: 'integer' }, before_cash: ref('Money'), adjustment: ref('Money') }), subtotal: ref('Money'), discount: ref('Money'), service: ref('Money'), tax: ref('Money'), tip: ref('Money'), total: ref('Money'), cash_adjustment: ref('Money') },
        undefined, { id: person, reconciliation_adjustment: ref('Money'), included_tax: ref('Money'), added_tax: ref('Money') }), MAX_MEMBERS), sums_match: { const: true },
    }, undefined, { reconcile: { enum: ['report', 'allocate'] }, calculated_total: ref('Money'), receipt_total: ref('Money'),
      reconciliation_adjustment: ref('Money'), receipt_difference: ref('Money'), unreconciled_difference: ref('Money'),
      included_tax: ref('Money'), added_tax: ref('Money') }),
    TipResult: obj({ currency: text, locale: text, amount: ref('Money'), options: array(obj({ tax: ref('Money'), tax_included: boolean, service: ref('Money'), service_order: order, tip_on: tipBase, percent: { type: ['number', 'null'], description: 'Percentage rounded to two decimals for display.' }, percent_exact: { type: ['string', 'null'], description: 'Exact input percentage with six decimal places, used in the calculation.' }, tip: ref('Money'), tip_before_round_up: ref('Money'), round_up_adjustment: ref('Money'), ...splitProperties, shares: { ...array(ref('Share')), minItems: 0 }, sums_match: { enum: [true, null] } }), 20) }),
    SettleInput: { ...obj({ ...Object.fromEntries(Object.entries(jsonOptions).filter(([key]) => key !== 'cash_increment')), people: roster,
      base: { type: 'string', description: 'Rate base currency, defaults to output currency.' },
      rates: { type: 'object', additionalProperties: positiveScalar, description: 'Positive units per base currency, up to six decimal places. Base rate is 1.' },
      output_currency: { type: 'string', description: 'Defaults to currency. Omitted payment currencies use currency or, if absent, the output currency.' },
      prefer: { type: 'string', enum: ['fewest', 'largest_creditor'], default: 'largest_creditor' }, fee_per_transfer: amount,
      payments: array(obj({ payer: person, currency: { type: 'string' }, amount, for: { oneOf: [{ const: 'all' }, participants] }, weights: array(scalar, MAX_MEMBERS) }, ['payer', 'amount', 'for']), MAX_ROWS),
      balances: array(obj({ person, balance: signedAmount }, undefined, { id: person })),
    }, []), oneOf: [{ required: ['payments'], properties: { people: billRoster }, not: { required: ['balances'] } }, { required: ['balances'], not: { anyOf: [{ required: ['payments'] }, { required: ['rates'] }, { required: ['base'] }] } }] },
    Conversion: obj({ source_residual_minor: text, source_digits: { type: 'integer' }, output_digits: { type: 'integer' },
      source_rate: { type: 'number' }, output_rate: { type: 'number' }, base_amount_exact: text, output_minor_exact: text,
      rounded_minor: text, residual_minor: text, rounding: { const: 'half_away_from_zero' } }),
    Settlement: obj({ currency: text, locale: text, prefer: text, method: { enum: ['greedy_max_balance', 'minimum_transfers'] },
      base: text, rates_used: { type: 'object', additionalProperties: { type: 'number' } },
      converted_payments: { type: 'array', maxItems: MAX_ROWS, items: obj({ currency: text, original: ref('Money'), amount: ref('Money') }, undefined, { fx: ref('Conversion') }) },
      fee_per_transfer: ref('Money'), total_fees: ref('Money'), note: text, balances: array(obj({ person, ...money.properties as Record<string, Schema> }, undefined, { id: person })), transfers: { type: 'array', maxItems: 199, items: obj({ from: person, to: person, sentence: text, fee: ref('Money'), amount: ref('Money') }, undefined, { from_id: person, to_id: person }) }, settled: { const: true } },
      undefined, { rates_supplied: { type: 'object', additionalProperties: positiveScalar } }),
  } },
};
