import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import app from '../src/index.ts';
import readme from '../README.md?raw';

const base = 'https://fairbill.nuttakul-sv.workers.dev';

// Parse XML before comparing text so nested spans and escaped query separators read as displayed.
function illustration(file) {
  const input = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  expect(Buffer.byteLength(input)).toBeLessThan(60_000);
  return JSON.parse(execFileSync('python3', ['-c', `
import json, sys, xml.etree.ElementTree as ET
svg = '{http://www.w3.org/2000/svg}'
root = ET.fromstring(sys.stdin.buffer.read())
assert root.tag == svg + 'svg' and root.get('role') == 'img'
assert root.findtext(svg + 'title', '').strip()
assert root.findtext(svg + 'desc', '').strip()
for node in root.iter():
    assert node.tag.split('}')[-1].lower() not in ('script', 'foreignobject')
    for key, value in node.attrib.items():
        if key.split('}')[-1].lower() == 'href':
            assert value.startswith('#')
print(json.dumps({node.get('id'): [''.join(t.itertext()) for t in node.iter(svg + 'text')]
                  for node in root.iter() if node.get('id')}))
`], { input, encoding: 'utf8' }));
}

it('embeds accessible static SVGs with the exact split, JSON and local formats', async () => {
  const files = [...readme.matchAll(/!\[[^\]\n]+\]\((docs\/images\/[^)]+\.svg)\)/g)].map(m => m[1]);
  expect(files).toEqual(['docs/images/hero.svg', 'docs/images/how-it-works.svg']);
  const hero = illustration(files[0]);
  const [url] = hero['request-url'];
  expect(url).toBe(base + '/v1/split/equal?total=100&people=3&currency=USD&names=Mia,Leo,Zoe');
  const response = await app.request(url);
  const { total, shares, sums_match } = await response.json();
  expect(hero.response[0]).toBe(String(response.status));
  expect(hero.receipt.at(-1)).toBe(total.formatted);
  expect(hero.friends).toEqual(shares.flatMap(s => [s.person, s.formatted]));
  expect(JSON.parse(hero['response-json'].join(''))).toEqual({
    total: { formatted: total.formatted },
    shares: shares.map(({ person, formatted }) => ({ person, formatted })),
    sums_match,
  });

  for (const [row, amount, currency] of [[hero.tokyo, 3200, 'JPY'], [hero.berlin, 100, 'EUR']]) {
    const result = await app.request(`${base}/v1/split/equal?total=${amount}&people=3&currency=${currency}&locale=${row[1]}`);
    const split = await result.json();
    expect(row[2]).toBe(split.shares.map(s => s.formatted).join(' + ') + ' = ' + split.total.formatted);
  }
});

it('tracks the itemized dinner through settlement', async () => {
  const steps = illustration('docs/images/how-it-works.svg');
  const people = ['Mia', 'Leo', 'Zoe'];
  async function post(path, body) {
    const response = await app.request(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currency: 'USD', people, ...body }),
    });
    expect(response.status).toBe(200);
    return response.json();
  }
  const items = [['Pizza', '48'], ['Salad', '18'], ['Lemonade', '15']]
    .map(([name, price]) => ({ name, price, shared_by: 'all' }));
  const bill = await post('/v1/split/itemized', { items, tax: { amount: '7' }, tip: { amount: '12' } });
  const trip = await post('/v1/settle', { payments: [{ payer: 'Mia', amount: String(bill.total.amount), for: 'all' }] });
  const prices = row => row.filter(text => text.startsWith('$'));
  expect(prices(steps.order)).toEqual([...bill.items.map(i => i.total.formatted), bill.subtotal.formatted]);
  expect(prices(steps.charges)).toEqual([bill.subtotal, bill.tax, bill.tip, bill.total].map(m => m.formatted));
  expect(prices(steps.shares)).toEqual([...bill.people.map(p => p.total.formatted), bill.total.formatted]);
  expect(steps.repayments).toEqual([
    ...trip.transfers.map(t => t.from), 'Mia', ...trip.transfers.map(t => t.amount.formatted),
    'Mia gets', trip.balances[0].formatted,
  ]);
});
