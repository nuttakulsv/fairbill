import { describe, expect, it, vi } from 'vitest';
import app from '../src/index.ts';
import { openapi } from '../src/openapi.ts';
import { limits } from '../src/lib/limits.ts';
import { privacy } from '../src/policy.ts';
import readme from '../README.md?raw';

const post = (path: string, body: unknown) => app.request(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const people = Array.from({ length: 101 }, (_, i) => 'P' + i);
const item = { name: 'Dinner', price: '1', shared_by: 'all' };
const payment = { payer: 'P0', amount: '1', for: 'all' };
const billPath = '/v1/split/itemized';
const tripPath = '/v1/settle';

async function overBudget(response: Response) {
  expect(response.status).toBe(422);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(await response.json()).toMatchObject({ error: { code: 'WORK_LIMIT_EXCEEDED', message: expect.stringContaining('at most') } });
}

describe('work limits', () => {
  it('limits group size, rows and total recipients independently', async () => {
    for (const [members, count] of [[101, 1], [2, 129], [9, 128]]) {
      const group = people.slice(0, members);
      await overBudget(await post(billPath, { people: group, items: Array(count).fill(item) }));
      await overBudget(await post(tripPath, { people: group, payments: Array(count).fill(payment) }));
    }
    const group = people.slice(0, 8);
    expect((await post(billPath, { people: group, items: Array(128).fill(item) })).status).toBe(200);
    expect((await post(tripPath, { people: group, payments: Array(128).fill(payment) })).status).toBe(200);
  });

  it('counts before exclusions and expands all after discovering the entire trip', async () => {
    const group = people.slice(0, 9);
    const rows = Array(113).fill(item);
    await overBudget(await post(billPath, { people: group, items: [...rows, { ...item, excluded: group.slice(1) }] }));
    await overBudget(await post(tripPath, { payments: [...Array(113).fill(payment), { ...payment, for: group.slice(1) }] }));
    await overBudget(await post(tripPath, { payments: [{ ...payment, for: people }] }));
  });

  it('counts the output currency and preserves direct balance capacity', async () => {
    const codes = ['JPY', 'IQD', 'THB', 'EUR', 'GBP', 'INR', 'CAD', 'KWD'];
    const rates = Object.fromEntries(codes.map(code => [code, 1]));
    const payments = codes.map(currency => ({ ...payment, currency }));
    expect((await post(tripPath, { rates, payments: payments.slice(1) })).status).toBe(200);
    await overBudget(await post(tripPath, { rates, payments }));
    const balances = Array.from({ length: 200 }, (_, i) => ({ person: 'P' + i, balance: i % 2 ? -1 : 1 }));
    expect((await post(tripPath, { balances })).status).toBe(200);
  });

  it('provides identical totals for summary mode without expanding shares', async () => {
    const path = '/v1/tip?amount=10.01&cash_increment=0.05&people=200&percent=0,15';
    const full = await (await app.request(path)).json() as { options: { shares: unknown[]; total: object }[] };
    expect(full.options[0].shares).toHaveLength(200);
    await overBudget(await app.request(path + ',18'));
    const summary = await (await app.request(path + ',18'.repeat(18) + '&detail=summary')).json() as typeof full;
    expect(summary.options).toHaveLength(20);
    expect(summary.options[1]).toMatchObject({ total: full.options[1].total, shares: [], sums_match: null });
    expect((await app.request(path + '&detail=other')).status).toBe(400);
  });
});

describe('HTTP and browser safeguards', () => {
  it.each(['/', '/openapi.json', '/llms.txt', '/v1/currencies', '/v1/locales'])('revalidates %s without a body', async path => {
    const initial = await app.request(path);
    const etag = initial.headers.get('ETag');
    expect(etag).toMatch(/^".+"$/);
    const response = await app.request(path, { headers: { 'If-None-Match': '"old", W/' + etag } });
    expect(response.status).toBe(304);
    expect(await response.text()).toBe('');
    for (const name of ['ETag', 'Cache-Control', 'Access-Control-Allow-Origin']) {
      expect(response.headers.get(name)).toBe(initial.headers.get(name));
    }
    expect(response.headers.get('Access-Control-Expose-Headers')).toContain('ETag');
  });

  it('keeps variants separate and never revalidates private, legacy or invalid responses', async () => {
    const tag = (await app.request('/v1/currencies')).headers.get('ETag')!;
    for (const suffix of ['?pretty=1', '?locale=fr', '?precision_mode=accounting']) {
      const variant = await app.request('/v1/currencies' + suffix, { headers: { 'If-None-Match': tag } });
      expect(variant.status).toBe(200);
      expect(variant.headers.get('ETag')).not.toBe(tag);
    }
    for (const path of ['/?state=legacy', '/v1/format?amount=200', '/v1/health', '/v1/currencies?unknown=1']) {
      const res = await app.request(path, { headers: { 'If-None-Match': '*' } });
      expect(res.status).not.toBe(304);
      expect(res.headers.has('ETag')).toBe(false);
      expect(res.headers.get('Cache-Control')).toContain('no-store');
    }
  });

  it('limits the full URL separately from Content-Length', async () => {
    const url = 'https://example.org/?state='.padEnd(16384, 'a');
    expect((await app.request(url)).status).toBe(200);
    const large = await app.request(url + 'b');
    expect(large.status).toBe(413);
    expect(await large.json()).toHaveProperty('error.code', 'URL_TOO_LARGE');
    const invalid = await app.request('/v1/health', { headers: { 'Content-Length': 'invalid' } });
    expect(invalid.status).toBe(400);
  });

  it('returns generic 500 responses for internal failures and 400 for malformed input', async () => {
    const error = () => { throw new Error('private diagnostic'); };
    const intl = vi.spyOn(Intl, 'getCanonicalLocales').mockImplementationOnce(error);
    const result = await app.request('/v1/format?amount=1&locale=fr');
    intl.mockRestore();
    const parse = vi.spyOn(JSON, 'parse').mockImplementationOnce(error);
    const body = await post(tripPath, { payments: [payment] });
    parse.mockRestore();
    for (const res of [result, body]) {
      expect(res.status).toBe(500);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual(openapi.paths['/v1/format'].get.responses[500].content['application/json'].example);
    }
    expect((await app.request('/v1/format?amount=1&locale=bad_tag')).status).toBe(400);
  });

  it('authorizes the actual inline blocks by digest and disables framing and device access', async () => {
    const res = await app.request('/');
    const html = await res.text();
    const csp = res.headers.get('Content-Security-Policy')!;
    expect(csp).not.toMatch(/unsafe-|https?:/);
    for (const rule of ["default-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "connect-src 'self'"]) {
      expect(csp).toContain(rule);
    }
    const blocks = [...html.matchAll(/<(style|script)\b[^>]*>([\s\S]*?)<\/\1>/g)];
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    for (const [, tag, source] of blocks) {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
      const directive = csp.split('; ').find(rule => rule.startsWith(tag + '-src '));
      expect(directive).toContain("'sha256-" + btoa(String.fromCharCode(...new Uint8Array(hash))) + "'");
    }
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(res.headers.get('Permissions-Policy')).toContain('camera=()');
  });
});

describe('release documentation', () => {
  it('keeps privacy, limits and version policy visible', async () => {
    for (const path of ['/', '/llms.txt', '/openapi.json']) {
      const text = await (await app.request(path)).text();
      expect(text).toContain(privacy);
      expect(text).toContain(limits);
    }
    expect(readme).toContain(privacy);
    expect(readme).toContain('90 days');
    expect(readme).toContain('/v2');
    expect(openapi.info.version).toBe('1.4.0');
  });

  it('publishes distinct operation IDs and actual status-specific errors', async () => {
    const ids = new Set<string>();
    for (const [path, entry] of Object.entries(openapi.paths)) {
      const op = 'get' in entry ? entry.get : entry.post;
      expect(op.operationId).toBeTruthy();
      expect(ids.has(op.operationId)).toBe(false);
      ids.add(op.operationId);
      const invalid = 'get' in entry ? await app.request(path + '?unknown=1') : await post(path + '?unknown=1', {});
      const wrong = await app.request(path, { method: 'PUT' });
      expect(await invalid.json()).toEqual(op.responses[400].content['application/json'].example);
      expect(await wrong.json()).toEqual(op.responses[405].content['application/json'].example);
      expect(op.responses[400].headers['Cache-Control'].schema.const).toBe('no-store');
    }
    const errors = openapi.paths['/v1/format'].get.responses;
    for (const [status, path] of [[404, '/missing'], [413, '/?state=' + 'x'.repeat(16384)], [422, '/v1/format?amount=1.001']] as const) {
      const res = await app.request(path);
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual(errors[status]!.content['application/json'].example);
    }
  });

  it('matches POST size and precision errors to each operation', async () => {
    for (const path of [billPath, tripPath] as const) {
      const errors = openapi.paths[path].post.responses;
      const large = await post(path, { data: 'x'.repeat(102400) });
      expect(large.status).toBe(413);
      expect(await large.json()).toEqual(errors[413].content['application/json'].example);
      const body = path === billPath ? { people: ['P0'], items: [{ ...item, price: '1.001' }] } :
        { payments: [{ ...payment, amount: '1.001' }] };
      const invalid = await post(path, body);
      expect(invalid.status).toBe(422);
      expect(await invalid.json()).toEqual(errors[422]!.content['application/json'].example);
    }
  });

  it('applies the same upper bound to decimal strings and numbers', async () => {
    const schema = openapi.components.schemas.Money;
    expect(schema).toHaveProperty('properties.minor_units.type', 'string');
    const params = openapi.paths['/v1/format'].get.parameters as { name: string; schema: { oneOf: [{pattern:string},{maximum:number}] } }[];
    const [string, number] = params.find(p => p.name === 'amount')!.schema.oneOf;
    const pattern = new RegExp(string.pattern);
    expect(number.maximum).toBe(1e12);
    for (const [value, valid] of [['1000000000000.00', true], ['-1000000000000', true], ['1000000000000.01', false], ['-1000000000001', false]] as const) {
      expect(pattern.test(value)).toBe(valid);
      expect((await app.request('/v1/format?amount=' + value)).ok).toBe(valid);
    }
  });
});
