import { describe, expect, it } from 'vitest';
import app from '../src/index.ts';
import { openapi } from '../src/openapi.ts';

const bill = { people: ['Ann', 'Bo'], items: [{ name: 'Dinner', price: '40', shared_by: 'all' }] };
const settlement = { people: ['Ann', 'Bo'], payments: [{ payer: 'Ann', amount: '40', for: 'all' }] };
const requests: Record<string, { query?: string; body?: unknown }> = {
  '/': {}, '/openapi.json': {}, '/llms.txt': {}, '/v1/health': {},
  '/v1/locales': { query: '?locale=fr' },
  '/v1/split/custom': { query: '?total=20&amounts=5,*,*' },
  '/v1/split/equal': { query: '?total=100&people=3&currency=USD' },
  '/v1/split/shares': { query: '?total=100&weights=2,1,1&names=Ann,Bo,Cy' },
  '/v1/split/percent': { query: '?total=250&percents=50,30,20' },
  '/v1/split/itemized': { body: bill },
  '/v1/tip': { query: '?amount=84.5&percent=15,18,20&people=2&round_up=1' },
  '/v1/settle': { body: settlement },
  '/v1/currencies': { query: '?locale=de-DE' },
  '/v1/format': { query: '?amount=1234.5&currency=EUR&locale=de-DE' },
};
const post = (path: string, body: unknown) => app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('documented routes', () => {
  it.each(Object.keys(openapi.paths))('%s responds successfully with CORS and cache headers', async path => {
    const input = requests[path];
    expect(input).toBeDefined();
    const response = input.body ? await post(path, input.body) : await app.request(path + (input.query ?? ''));
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const policy = input.body || path === '/v1/health' ? 'no-store'
      : ['/v1/locales', '/v1/currencies'].includes(path) ? 'public, max-age=3600, stale-while-revalidate=86400'
      : path.startsWith('/v1/') ? 'private, no-store' : 'public, max-age=300, stale-while-revalidate=3600';
    expect(response.headers.get('Cache-Control')).toBe(policy);
    if (path !== '/' && path !== '/llms.txt') {
      expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
      expect(await response.json()).toBeTypeOf('object');
    }
  });
  it.each(Object.keys(openapi.paths))('%s answers preflight requests', async path => {
    const response = await app.request(path, { method: 'OPTIONS', headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type');
    expect(await response.text()).toBe('');
  });
  it('serves accessible self-contained documentation and a working live demo', async () => {
    const response = await app.request('/');
    const html = await response.text();
    expect(response.headers.get('Content-Type')).toContain('text/html');
    expect(html).toContain('fetch(location.origin');
    expect(html).toContain('<noscript>');
    expect(html).toContain('prefers-color-scheme');
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toMatch(/<(?:script|link)[^>]+(?:src|href)="https?:/);
    for (const path of Object.keys(openapi.paths)) expect(html).toContain(path);
  });
  it('returns the health contract and origin-aware summary', async () => {
    expect(await (await app.request('/v1/health')).json()).toEqual({ status: 'ok', version: '1.4.0' });
    const response = await app.request('https://example.org/llms.txt');
    expect(response.headers.get('Content-Type')).toContain('text/plain');
    const summary = await response.text();
    expect(summary).toContain('Base URL: https://example.org');
    expect(summary).toContain('https://example.org/openapi.json');
    for (const path of Object.keys(openapi.paths)) expect(summary).toContain(path);
  });
  it('accepts POST locale overrides and pretty output', async () => {
    const response = await post('/v1/split/itemized?locale=de-DE&pretty=1', { ...bill, currency: 'EUR', locale: 'en' });
    const text = await response.text();
    expect(text).toContain('\n  "currency"');
    const data = JSON.parse(text);
    expect(data.locale).toBe('de-DE');
    expect(data.total.formatted).toContain('40,00');
  });
  it('formats negatives and handles comma amounts and JPY rounding', async () => {
    expect((await (await app.request('/v1/format?amount=-12.34')).json() as { amount: number }).amount).toBe(-12.34);
    const comma = await app.request('/v1/split/equal?total=12%2C34&people=2&decimal=comma');
    expect(comma.status).toBe(200);
    const jpy = await app.request('/v1/split/equal?total=100.5&people=2&currency=JPY&round=1');
    expect((await jpy.json() as { total: { amount: number } }).total.amount).toBe(101);
  });
  it('returns direct settlement balances', async () => {
    const response = await post('/v1/settle', { balances: [{ person: 'Ann', balance: '10' }, { person: 'Bo', balance: '-10' }] });
    expect(response.status).toBe(200);
    expect((await response.json() as { transfers: unknown[] }).transfers).toHaveLength(1);
  });
});

describe('strict request errors', () => {
  it.each([
    ['/v1/split/equal', 400], ['/v1/split/equal?total=-1&people=3', 422],
    ['/v1/split/equal?total=1&people=0', 422], ['/v1/split/equal?total=1&people=201', 422],
    ['/v1/split/equal?total=1&people=1.5', 400], ['/v1/split/equal?total=1&people=2&currency=ZZZ', 422],
    ['/v1/split/equal?total=1&people=2&locale=en_US', 400], ['/v1/split/equal?total=1&people=2&remainder=random', 422],
    ['/v1/split/equal?total=1.001&people=2', 422], ['/v1/split/equal?total=1000000000001&people=2', 422],
    ['/v1/split/equal?total=1&people=2&people=3', 400], ['/v1/split/equal?total=1&people=2&pretty=true', 400],
    ['/v1/split/equal?total=1&people=2&unknown=1', 400], ['/v1/split/equal?total=1&people=2&round=yes', 400],
    ['/v1/split/equal?total=1&people=2&cash_increment=0', 422],
    ['/v1/split/shares?total=1&weights=0,0', 422], ['/v1/split/shares?total=1&weights=1,1&names=A,A', 422],
    ['/v1/split/percent?total=1&percents=20,30', 422], ['/v1/split/percent?total=1&percents=-1,101', 422],
    ['/v1/tip?amount=1&percent=101', 422], ['/v1/tip?amount=1&percent=10&increment=1', 422],
    ['/v1/currencies?locale=bad_tag', 400], ['/v1/currencies?currency=USD', 400],
    ['/v1/format?amount=1.001', 422], ['/v1/format?amount=1&round=2', 400],
    ['/v1/health?unknown=1', 400], ['/openapi.json?unknown=1', 400], ['/llms.txt?unknown=1', 400], ['/?unknown=1', 400],
    ['/unknown', 404], ['/v1/split/equal/', 404],
  ])('%s returns %i with structured errors and CORS', async (path, status) => {
    const response = await app.request(path);
    expect(response.status).toBe(status);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const data = await response.json() as { error: { code: string; message: string } };
    expect(data.error.code).toMatch(/^[A-Z][A-Z0-9_]*$/);
    expect(data.error.message.length).toBeGreaterThan(5);
  });
  it.each([
    ['/v1/split/itemized', { ...bill, tax: { amount: '100', included: true } }, 422],
    ['/v1/split/itemized', { ...bill, extra: 1 }, 400],
    ['/v1/split/itemized', { ...bill, items: Array(501).fill(bill.items[0]) }, 422],
    ['/v1/split/itemized', { ...bill, items: [{ ...bill.items[0], extra: true }] }, 400],
    ['/v1/split/itemized', { ...bill, tax: { rate: 10, amount: '1' } }, 422],
    ['/v1/settle', { balances: [{ person: 'A', balance: 1 }] }, 422],
    ['/v1/settle', { payments: [{ payer: 'A', amount: 1, for: 'all', weights: [0] }] }, 422],
    ['/v1/settle', { ...settlement, people: Array.from({ length: 201 }, (_, i) => String(i)) }, 422],
    ['/v1/settle', { ...settlement, payments: Array(501).fill(settlement.payments[0]) }, 422],
  ])('%s validates JSON structure and semantic constraints', async (path, body, status) => {
    const response = await post(path as string, body);
    expect(response.status).toBe(status);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await response.json()).toHaveProperty('error.field');
  });
  it.each(['', '{', 'null', '[]', 'true', '"hello"'])('rejects malformed or nonobject JSON %s', async body => {
    const response = await app.request('/v1/settle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    expect(response.status).toBe(400);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
  it('rejects unsupported content types and unsupported POST query parameters', async () => {
    expect((await app.request('/v1/settle', { method: 'POST', body: '{}' })).status).toBe(415);
    expect((await post('/v1/settle?currency=EUR', settlement)).status).toBe(400);
  });
  it('rejects invalid UTF-8', async () => {
    const response = await app.request('/v1/settle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: new Uint8Array([0xff]) });
    expect(response.status).toBe(400);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
  it('bounds actual UTF-8 bytes, including requests with missing or false content length', async () => {
    const lengths: Record<string, string>[] = [{}, { 'Content-Length': '1' }, { 'Content-Length': '102401' }];
    for (const headers of lengths) {
      const response = await app.request('/v1/settle', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ text: 'é'.repeat(52000) }) });
      expect(response.status).toBe(413);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect((await response.json() as { error: { code: string } }).error.code).toBe('BODY_TOO_LARGE');
    }
  });
  it('allows exactly 100 KB and rejects a larger URL', async () => {
    const exact = JSON.stringify({ ...settlement });
    const response = await app.request('/v1/settle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: exact + ' '.repeat(102400 - exact.length) });
    expect(response.status).toBe(200);
    const huge = await app.request('/v1/health?x=' + 'x'.repeat(102400));
    expect(huge.status).toBe(413);
    expect(huge.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
  it.each(Object.keys(openapi.paths))('%s rejects wrong methods with Allow and CORS', async path => {
    const response = await app.request(path, { method: 'PUT' });
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toContain(path === '/v1/settle' || path === '/v1/split/itemized' ? 'POST' : 'GET');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
  it('accepts the documented maximum people and items', async () => {
    expect((await app.request('/v1/split/equal?total=1000000000000&people=200')).status).toBe(200);
    expect((await post('/v1/split/itemized', { ...bill, items: Array(128).fill(bill.items[0]) })).status).toBe(200);
  });
});
