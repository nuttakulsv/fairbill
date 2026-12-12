import { expect, it } from 'vitest';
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
  expect(readme.match(/https:\/\/fairbill\.nuttakulsv\.workers\.dev/g)).toHaveLength(1);
});
