import { Hono, type Context } from 'hono';
import { currencies, format } from './lib/catalog.ts';
import { itemized } from './lib/itemized.ts';
import { settle } from './lib/settle.ts';
import { split } from './lib/splits.ts';
import { tip } from './lib/tip.ts';
import { fail, InputError, keys, object } from './lib/validation.ts';
import { openapi } from './openapi.ts';
import { page } from './page.ts';

type Env = { Variables: { body: string } };
const app = new Hono<Env>({ strict: true });
const MAX_BODY = 100 * 1024;
const methods: Record<string, 'GET' | 'POST'> = {
  '/': 'GET', '/openapi.json': 'GET', '/llms.txt': 'GET', '/v1/health': 'GET',
  '/v1/split/equal': 'GET', '/v1/split/shares': 'GET', '/v1/split/percent': 'GET',
  '/v1/split/itemized': 'POST', '/v1/tip': 'GET', '/v1/settle': 'POST', '/v1/currencies': 'GET', '/v1/format': 'GET',
};

function json(c: Context<Env>, value: unknown, status: 200 | 400 | 404 | 405 | 413 | 422 | 500 = 200): Response {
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
  keys(q, ['locale']);
  const type = c.req.header('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') fail('Use Content-Type: application/json.', 'body', 'INVALID_JSON');
  let parsed: unknown;
  try { parsed = JSON.parse(c.get('body')); }
  catch { return fail('Body must contain valid JSON.', 'body', 'INVALID_JSON'); }
  return { ...object(parsed), ...q };
}

app.use('*', async (c, next) => {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type');
  c.header('Access-Control-Max-Age', '86400');
  c.header('Cache-Control', 'public, max-age=86400');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  if (c.req.method === 'OPTIONS') return c.body(null, 204);
  if (new TextEncoder().encode(c.req.url).length > MAX_BODY) fail('Request URL exceeds 100 KB.', undefined, 'BODY_TOO_LARGE', 413);
  const declared = c.req.header('content-length');
  if (declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY)) fail('Request body exceeds 100 KB or has an invalid length.', 'body', 'BODY_TOO_LARGE', 413);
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
});

app.onError((error, c) => {
  c.header('Cache-Control', 'no-store');
  if (error instanceof InputError) return json(c, { error: { code: error.code, message: error.message, ...(error.field ? { field: error.field } : {}) } }, error.status);
  return json(c, { error: { code: 'INTERNAL_ERROR', message: 'The request could not be processed.' } }, 500);
});

app.get('/', c => {
  keys(query(c), []);
  return c.html(page);
});
app.get('/openapi.json', c => { keys(query(c), []); return json(c, openapi); });
app.get('/llms.txt', c => {
  keys(query(c), []);
  const origin = new URL(c.req.url).origin;
  return c.text(`FairBill: split bills with exact currency rounding. Free, no key, CORS enabled.\nBase URL: ${origin}\nGET /v1/health — version and health\nGET /v1/split/equal — total, people, currency\nGET /v1/split/shares — total, weights, names\nGET /v1/split/percent — total, percents\nPOST /v1/split/itemized — people, items, discount, service_charge, tax, tip\nGET /v1/tip — amount, percent, people, round_up, increment\nPOST /v1/settle — payments or zero-sum balances; near-minimal transfers\nGET /v1/currencies — supported currencies and minor units\nGET /v1/format — amount, currency, locale\nGET / — documentation and demo\nGET /openapi.json — OpenAPI 3.1\nGET /llms.txt — plain-text summary\nLimits: 200 people, 500 items or payments, 100 KB bodies, 1000000000000 major units, six decimal places for weights and percentages.\nMoney accepts decimal strings; locale defaults to en. No request storage.\nSpecification: ${origin}/openapi.json\nRepository: https://github.com/nuttakulsv/fairbill\n`);
});
app.get('/v1/health', c => { keys(query(c), []); return json(c, { status: 'ok', version: '1.0.0' }); });
for (const mode of ['equal', 'shares', 'percent'] as const) app.get(`/v1/split/${mode}`, c => json(c, split(query(c), mode)));
app.post('/v1/split/itemized', c => json(c, itemized(body(c))));
app.get('/v1/tip', c => json(c, tip(query(c))));
app.post('/v1/settle', c => json(c, settle(body(c))));
app.get('/v1/currencies', c => json(c, currencies(query(c))));
app.get('/v1/format', c => json(c, format(query(c))));
app.notFound(c => {
  c.header('Cache-Control', 'no-store');
  const allowed = methods[new URL(c.req.url).pathname];
  if (allowed) {
    c.header('Allow', allowed === 'GET' ? 'GET, HEAD, OPTIONS' : 'POST, OPTIONS');
    return json(c, { error: { code: 'METHOD_NOT_ALLOWED', message: `Use ${allowed} for this endpoint.` } }, 405);
  }
  return json(c, { error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } }, 404);
});

export default app;
