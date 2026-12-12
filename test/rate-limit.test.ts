import { describe, expect, it, vi } from 'vitest';
import app from '../src/index.ts';
import { openapi } from '../src/openapi.ts';

const path = '/v1/split/equal?total=100&people=3';
const rateError = { error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again in a minute.', field: null, pointer: null, docs: 'https://fairbill.nuttakul-sv.workers.dev/#errors' } };

describe('rate limiting', () => {
  it('serves an allowed request and keys the counter by the client IP', async () => {
    const limit = vi.fn<RateLimit['limit']>().mockResolvedValue({ success: true });
    const binding: RateLimit = { limit };
    const response = await app.request(path, { headers: { 'CF-Connecting-IP': '203.0.113.7' } }, { RATE_LIMITER: binding });
    expect(response.status).toBe(200);
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: '203.0.113.7' });
    expect(response.headers.get('Retry-After')).toBeNull();
  });

  it('blocks a request with the error contract, CORS and retry headers', async () => {
    const limit = vi.fn<RateLimit['limit']>().mockResolvedValue({ success: false });
    const response = await app.request(path, { headers: { 'cf-connecting-ip': '2001:db8::1', Origin: 'https://example.com' } }, { RATE_LIMITER: { limit } });
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: '2001:db8::1' });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(rateError);
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Expose-Headers')).toContain('Retry-After');
    expect(response.headers.get('Retry-After')).toBe('60');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('uses the anonymous counter when the IP header is missing', async () => {
    const limit = vi.fn<RateLimit['limit']>().mockResolvedValue({ success: true });
    expect((await app.request(path, {}, { RATE_LIMITER: { limit } })).status).toBe(200);
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: 'anonymous' });
  });

  it.each(['/v1/health', '/v1/health?pretty=1'])('exempts GET %s', async url => {
    const limit = vi.fn<RateLimit['limit']>().mockResolvedValue({ success: false });
    const response = await app.request(url, {}, { RATE_LIMITER: { limit } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', version: '1.4.0' });
    expect(limit).not.toHaveBeenCalled();
  });

  it.each(['/v1/split/equal', '/v1/split/itemized', '/v1/health', '/v1/missing'])('exempts OPTIONS %s', async url => {
    const limit = vi.fn<RateLimit['limit']>().mockResolvedValue({ success: false });
    const response = await app.request(url, { method: 'OPTIONS' }, { RATE_LIMITER: { limit } });
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(limit).not.toHaveBeenCalled();
  });

  it.each(['/', '/openapi.json', '/llms.txt', '/outside-v1'])('does not limit %s', async url => {
    const limit = vi.fn<RateLimit['limit']>().mockResolvedValue({ success: false });
    const response = await app.request(url, {}, { RATE_LIMITER: { limit } });
    expect(response.status).toBe(url === '/outside-v1' ? 404 : 200);
    expect(limit).not.toHaveBeenCalled();
  });

  it.each([
    [path, 'GET'], ['/v1/split/shares', 'GET'], ['/v1/split/percent', 'GET'],
    ['/v1/split/itemized', 'POST'], ['/v1/tip', 'GET'], ['/v1/settle', 'POST'],
    ['/v1/currencies', 'GET'], ['/v1/format', 'GET'], ['/v1/missing', 'GET'],
    ['/v1/health', 'POST'], ['/v1/health', 'HEAD'], ['/v1/health', 'PUT'],
  ])('limits %s with method %s before route validation', async (url, method) => {
    const limit = vi.fn<RateLimit['limit']>().mockResolvedValue({ success: false });
    const response = await app.request(url, { method }, { RATE_LIMITER: { limit } });
    expect(response.status).toBe(429);
    expect(limit).toHaveBeenCalledOnce();
  });

  it('allows requests when the binding is absent', async () => {
    expect((await app.request(path)).status).toBe(200);
    expect((await app.request(path, {}, {})).status).toBe(200);
  });

  it.each(['rejected promise', 'synchronous exception'])('fails open after a limiter %s', async kind => {
    const limit = vi.fn<RateLimit['limit']>().mockImplementation(() => {
      if (kind === 'synchronous exception') throw new Error('Service unavailable.');
      return Promise.reject(new Error('Service unavailable.'));
    });
    const response = await app.request(path, {}, { RATE_LIMITER: { limit } });
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty('sums_match', true);
    expect(limit).toHaveBeenCalledOnce();
    expect(response.headers.get('Retry-After')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('pretty-prints rate-limit errors when requested', async () => {
    const binding: RateLimit = { limit: async () => ({ success: false }) };
    const response = await app.request(path + '&pretty=1', {}, { RATE_LIMITER: binding });
    expect(await response.text()).toBe(JSON.stringify(rateError, null, 2));
  });

  it('documents 429 responses for every limited operation and exempts GET health', () => {
    for (const [url, item] of Object.entries(openapi.paths)) {
      if (!url.startsWith('/v1/')) continue;
      for (const operation of Object.values(item)) {
        if (url === '/v1/health') expect(operation.responses).not.toHaveProperty('429');
        else {
          expect(operation.responses).toHaveProperty('429.content.application/json.example', rateError);
          expect(operation.responses).toHaveProperty('429.headers.Retry-After.schema.const', 60);
        }
      }
    }
  });
});
