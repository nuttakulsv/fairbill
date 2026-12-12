import { expect, it, vi } from 'vitest';
import app from '../src/index.ts';
import readme from '../README.md?raw';

it('keeps all three README curl responses identical to actual output', async () => {
  const examples = [...readme.matchAll(/```bash\ncurl "\$BASE_URL([^"\n]+)"\n```\n\n```json\n([\s\S]*?)\n```/g)];
  expect(examples).toHaveLength(3);
  for (const [, path, output] of examples) {
    const response = await app.request(path);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(output);
  }
  expect(readme.match(/export BASE_URL='https:\/\/fairbill\.nuttakul-sv\.workers\.dev/g)).toHaveLength(1);
});

it('runs both quick starts and checks the error example', async () => {
  const quick = readme.split('## Quick start')[1].split('## Why')[0];
  const path = quick.match(/curl "\$BASE_URL([^"]+)"/)![1];
  expect(await (await app.request(path)).json()).toHaveProperty('sums_match', true);
  const source = quick.split('```js\n')[1].split('\n```')[0];
  const run = new Function('fetch','console','return (async () => {' + source + '})();');
  const log = vi.fn();
  await run((url: string, init: RequestInit) => app.request(url, init), { log });
  expect(log).toHaveBeenCalledWith([expect.objectContaining({id:'a',amount:823.04}),expect.objectContaining({id:'b',amount:411.52})]);
  const error = await app.request('/v1/split/equal?total=5&people=0');
  expect(readme).toContain(await error.text());
  expect(quick).toContain('Postman or Insomnia');
  expect(quick).toContain('GET /v1/health');
  expect(readme).toContain('(#versioning-and-deprecation)');
});
