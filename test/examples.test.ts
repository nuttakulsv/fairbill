import { expect, it, vi } from 'vitest';
import app from '../src/index.ts';
import browser from '../examples/browser.html?raw';
import sheets from '../examples/google-sheets.md?raw';
import node from '../examples/node.mjs?raw';

const base = 'https://fairbill.nuttakul-sv.workers.dev';
function request(path: URL | string) {
  return app.request(String(path));
}

it('executes the Sheets formula with the API result and handles rate limiting', async () => {
  const source = sheets.split('```javascript\n')[1].split('\n```')[0];
  const url = base + '/v1/split/equal?total=100&people=3&currency=USD';
  const result = await (await request(url)).text();
  const run = new Function('UrlFetchApp', source + '\nreturn FAIRBILL(100, 3, "USD");');
  const service = (status: number) => ({
    fetch(path: string) {
      expect(path).toBe(url);
      return { getContentText: () => result, getResponseCode: () => status };
    },
  });
  expect(run(service(200)).slice(1).map((row: unknown[]) => row[1])).toEqual([33.34, 33.33, 33.33]);
  expect(() => run(service(429))).toThrow(/Retry/);
  expect(() => run(service(503))).toThrow(/503/);
});

it('runs the Node and browser examples against local results, throttling and HTML errors', async () => {
  const run = new Function('fetch', 'process', 'console', 'return (async () => {' + node + '})();');
  const mount = new Function('document', 'fetch', browser.split('<script>')[1].split('</script>')[0]);
  for (const status of [200, 429, 503]) {
    const fetch = (url: URL) => status === 200 ? request(url) :
      new Response('<html>Unavailable</html>', { status, headers: { 'Retry-After': '47', 'Content-Type': 'text/html' } });
    const log = vi.fn(), error = vi.fn();
    await run(fetch, { env: {} }, { log, error });
    const fields = { base: { value: base }, total: { value: '100' }, people: { value: '3' },
      answer: { textContent: '' }, json: { textContent: '' }, form: { addEventListener: vi.fn() } };
    mount({ getElementById: (key: keyof typeof fields) => fields[key] }, fetch);
    await fields.form.addEventListener.mock.calls[0][1]({ preventDefault() {} });
    if (status === 200) {
      expect(log).toHaveBeenCalledWith('Ann: $50.00');
      expect(fields.answer.textContent).toContain('$33.34');
    } else {
      const message = status === 429 ? 'Retry in 47 seconds.' : 'Expected JSON, received HTTP 503';
      expect(error).toHaveBeenCalledWith(message);
      expect(fields.answer.textContent).toBe(message);
    }
  }
});
