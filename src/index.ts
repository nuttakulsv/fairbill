import { limits } from './lib/limits.ts';
import { cachePolicy, digest, documentPolicy, privacy } from './policy.ts';
import { Hono, type Context } from 'hono';
import { locales } from './lib/locales.ts';
import { currencies, format } from './lib/catalog.ts';
import { itemized } from './lib/itemized.ts';
import { settle } from './lib/settle.ts';
import { custom, split } from './lib/splits.ts';
import { tip } from './lib/tip.ts';
import { describeError, errorBody, fail, InputError, keys, object } from './lib/validation.ts';
import { health, openapi } from './openapi.ts';
import { page } from './page.ts';

type Env = { Bindings: { RATE_LIMITER?: RateLimit }; Variables: { body: string } };
const app = new Hono<Env>({ strict: true });
const MAX_BODY = 100 * 1024;
// Build the public documentation during isolate initialization, outside the first request.
const documentation = page();
let policyForPage: string | undefined;
const specs = [JSON.stringify(openapi), JSON.stringify(openapi, null, 2)];
const catalogs = new Map<string, string>();
const validators = new Map<string, string>();

async function publicContent(c: Context<Env>, value: string, type = 'application/json') {
  const legacy = c.req.path === '/' && new URL(c.req.url).searchParams.has('state');
  if (!legacy) {
    let etag = validators.get(value);
    if (!etag) {
      etag = '"' + await digest(value) + '"';
      if (validators.size >= 12) validators.delete(validators.keys().next().value!);
      validators.set(value, etag);
    }
    c.header('ETag', etag);
    const matches = c.req.header('if-none-match')?.split(',').some(token => {
      const tag = token.trim().replace(/^W\//, '');
      return tag === '*' || tag === etag;
    });
    if (matches) return c.body(null, 304);
  }
  return c.body(value, 200, { 'Content-Type': type + '; charset=utf-8' });
}

function catalog(c: Context<Env>, calculate: typeof currencies | typeof locales) {
  const input = query(c);
  const pretty = new URL(c.req.url).searchParams.get('pretty') === '1';
  const key = JSON.stringify([c.req.path, input, pretty]);
  let output = catalogs.get(key);
  if (!output) {
    output = JSON.stringify(calculate(input), null, pretty ? 2 : undefined);
    if (catalogs.size >= 8) catalogs.delete(catalogs.keys().next().value!);
    catalogs.set(key, output);
  }
  return publicContent(c, output);
}
function json(c: Context<Env>, value: unknown, status: 200 | 400 | 404 | 405 | 413 | 415 | 422 | 429 | 500 = 200): Response {
  return c.body(JSON.stringify(value, null, new URL(c.req.url).searchParams.get('pretty') === '1' ? 2 : undefined), status, {
    'Content-Type': 'application/json; charset=utf-8',
  });
}

function query(c: Context<Env>): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);
  for (const [key, value] of new URL(c.req.url).searchParams) {
    if (Object.hasOwn(result, key)) fail('Duplicate query parameter.', key);
    result[key] = value;
  }
  if (result.pretty !== undefined && result.pretty !== '0' && result.pretty !== '1') fail('Expected 0 or 1.', 'pretty');
  delete result.pretty;
  return result;
}

function body(c: Context<Env>): Record<string, unknown> {
  const q = query(c);
  keys(q, c.req.path === '/v1/split/itemized' ? ['locale', 'numbering_system', 'reconcile'] : ['locale', 'numbering_system']);
  const type = c.req.header('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') fail('Use Content-Type: application/json.', 'body', 'INVALID_JSON', 415);
  let parsed: unknown;
  try { parsed = JSON.parse(c.get('body')); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return fail('Body must contain valid JSON.', 'body', 'INVALID_JSON');
  }
  return { ...object(parsed), ...q };
}

app.use('*', async (c, next) => {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type, If-None-Match');
  c.header('Access-Control-Expose-Headers', 'Retry-After, ETag');
  c.header('Access-Control-Max-Age', '86400');
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (c.req.method === 'OPTIONS') return c.body(null, 204);
  const url = new URL(c.req.url);
  const path = url.pathname;
  const limiter = c.env?.RATE_LIMITER;
  if (limiter && path.startsWith('/v1/') && !(c.req.method === 'GET' && path === '/v1/health')) {
    let success = true;
    try {
      ({ success } = await limiter.limit({ key: c.req.header('cf-connecting-ip') ?? 'anonymous' }));
    } catch {
      // Keep the API available when the rate-limit service is unavailable.
    }
    if (!success) {
      c.header('Retry-After', '60');
      c.header('Cache-Control', 'no-store');
      return json(c, errorBody('RATE_LIMITED', 'Too many requests. Try again in a minute.'), 429);
    }
  }
  if (new TextEncoder().encode(c.req.url).length > 16384) fail('Request URL exceeds 16 KB.', undefined, 'URL_TOO_LARGE', 413);
  const policy = cachePolicy(path, c.req.method, path === '/' && url.searchParams.has('state'));
  const declared = c.req.header('content-length');
  if (declared !== undefined && !/^\d+$/.test(declared)) fail('Invalid Content-Length.', 'body');
  if (Number(declared) > MAX_BODY) fail('Request body exceeds 100 KB.', 'body', 'BODY_TOO_LARGE', 413);
  let text = '';
  if (c.req.raw.body) {
    const reader = c.req.raw.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > MAX_BODY) {
          void reader.cancel().catch(() => {});
          fail('Request body exceeds 100 KB.', 'body', 'BODY_TOO_LARGE', 413);
        }
        chunks.push(chunk.value);
      }
    } catch (error) {
      if (error instanceof InputError) throw error;
      fail('Could not read request body.', 'body', 'INVALID_JSON');
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes); }
    catch { fail('Body must use valid UTF-8.', 'body', 'INVALID_JSON'); }
  }
  c.set('body', text);
  await next();
  if (c.res.status === 200 || c.res.status === 304) c.header('Cache-Control', policy);
});

app.onError((error, c) => {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Cache-Control', 'no-store');
  if (error instanceof InputError) return json(c, describeError(error, c.req.method, new URL(c.req.url).searchParams), error.status);
  return json(c, errorBody('INTERNAL_ERROR', 'The request could not be processed.'), 500);
});

app.get('/', async c => {
  keys(query(c), ['state']);
  policyForPage ??= await documentPolicy(documentation);
  c.header('Content-Security-Policy', policyForPage);
  return publicContent(c, documentation, 'text/html');
});
app.get('/openapi.json', c => { keys(query(c), []); return publicContent(c, specs[c.req.query('pretty') === '1' ? 1 : 0]); });
app.get('/llms.txt', c => {
  keys(query(c), []);
  const origin = new URL(c.req.url).origin;
  return publicContent(c, `FairBill: split bills with exact currency rounding. Free, no key, CORS enabled.\nBase URL: ${origin}\nGET /v1/health — version and health\nGET /v1/split/equal — total, people, currency\nPOST /v1/split/equal — total and a JSON roster, optionally with IDs\nGET /v1/split/shares — total, weights, names\nPOST /v1/split/shares — total, JSON weights and optional people\nGET /v1/split/percent — total, percents\nGET /v1/split/custom — total, amounts with * for the remainder\nGET /v1/locales — native and English names, numbering systems and samples\nPOST /v1/split/itemized — people, items, discount, service_charge, bill or item tax, tip, receipt_total, reconcile=report|allocate\nGET /v1/tip — amount, percent, people, round_up, increment\nPOST /v1/settle — payments with optional base and rates, or zero-sum balances. Includes fees, preferences and exact FX residuals\nGET /v1/currencies — supported currencies and minor units\nGET /v1/format — amount, currency, locale\nGET / — documentation and demo\nGET /openapi.json — OpenAPI 3.1\nGET /llms.txt — plain-text summary\nLimits: ${limits} Up to 1000000000000 major units, six decimal places for weights and percentages. Excess work returns 422 WORK_LIMIT_EXCEEDED. Use detail=summary on /v1/tip for large groups.\n120 requests per minute per IP address, counted separately in each Cloudflare location; over the limit you get 429 with Retry-After.\nGET /v1/health and OPTIONS preflight are exempt. Requests are allowed if the rate limiter is unavailable.\n${privacy}\nMoney accepts localized decimal strings. Locale resolves by lookup, then en. Check locale_requested for fallback and warnings for ambiguous amounts. Errors include code, message, field, pointer and docs. POST requires application/json (415 otherwise). Public references support ETag and stale-while-revalidate. Use numbering_system to override digits. precision_mode defaults to display. Use accounting for ISO 4217 digits where available. remainder=balanced pools equal recipient groups. Round-up steps must be multiples of cash increments.\nSpecification: ${origin}/openapi.json\nRepository: https://github.com/nuttakulsv/fairbill\n`, 'text/plain');
});
app.get('/v1/health', c => { keys(query(c), []); return json(c, health); });
for (const mode of ['equal', 'shares', 'percent'] as const) app.get(`/v1/split/${mode}`, c => json(c, split(query(c), mode)));
for (const mode of ['equal', 'shares'] as const) app.post('/v1/split/' + mode, c => json(c, split(body(c), mode, true)));
app.get('/v1/split/custom', c => json(c, custom(query(c))));
app.get('/v1/locales', c => catalog(c, locales));
app.post('/v1/split/itemized', c => json(c, itemized(body(c))));
app.get('/v1/tip', c => json(c, tip(query(c))));
app.post('/v1/settle', c => json(c, settle(body(c))));
app.get('/v1/currencies', c => catalog(c, currencies));
app.get('/v1/format', c => json(c, format(query(c))));
app.notFound(c => {
  c.header('Cache-Control', 'no-store');
  const path = new URL(c.req.url).pathname;
  const allowed = app.routes.filter(route => route.path === path && route.method !== 'ALL').map(route => route.method);
  if (allowed.length) {
    c.header('Allow', [...allowed, ...(allowed.includes('GET') ? ['HEAD'] : []), 'OPTIONS'].join(', '));
    return json(c, errorBody('METHOD_NOT_ALLOWED', 'Use ' + allowed.join(' or ') + ' for this endpoint.'), 405);
  }
  return json(c, errorBody('NOT_FOUND', 'Endpoint not found.'), 404);
});

export default app;
