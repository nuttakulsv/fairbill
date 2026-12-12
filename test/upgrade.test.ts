import { describe, expect, it } from 'vitest';
import app from '../src/index.ts';
import { itemized } from '../src/lib/itemized.ts';
import { settle } from '../src/lib/settle.ts';
import { custom } from '../src/lib/splits.ts';
import { tip } from '../src/lib/tip.ts';
import { tags } from '../src/lib/locales.ts';
import { openapi } from '../src/openapi.ts';

const post = (path: string, data: unknown) => app.request(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
});

describe('fixed shares', () => {
  it('splits only the remainder and respects order, names and currency precision', () => {
    const result = custom({ total: '10.001', amounts: '2,*,*,0', currency: 'KWD', names: 'A,B,C,D', remainder: 'last' });
    expect(result.shares.map(s => s.amount)).toEqual([2, 4, 4.001, 0]);
    expect(result.shares[2]).toMatchObject({ person: 'C', extra_minor_unit: true });
    expect(result.sums_match).toBe(true);
    expect(custom({ total: '0', amounts: '0,0' }).sums_match).toBe(true);
    expect(custom({ total: '1,00', amounts: '0.50,*', decimal: 'comma' }).shares[1].amount).toBe(0.5);
  });
  it('preserves fixed cash shares while rounding the free portion', () => {
    const result = custom({ total: '2.03', amounts: '1,*,*', cash_increment: '0.05' });
    expect(result.shares.map(s => s.amount)).toEqual([1, 0.55, 0.5]);
    expect(result.rounding_difference.amount).toBe(0.02);
    expect(result.sums_match).toBe(true);
  });
  it.each([['2,*',422], ['0.5,0',422], ['-1,*',422], ['1,,*',400], ['x,*',400], ['0.001,*',422],
    ['0.03,*&cash_increment=0.05',422], ['0,*&names=A',422], [Array(201).fill('*').join(','),422]])('rejects %s', async (value, status) => {
    const response = await app.request('/v1/split/custom?total=1&amounts='+value);
    expect(response.status).toBe(status);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await response.json()).toHaveProperty('error.field');
  });
});

describe('tax, service, tips and item adjustments', () => {
  const input = { amount: '100', tax_rate: '10', service_percent: '20', percent: '10' };
  it.each([
    ['before_tax','pre_tax',20,12,12,144], ['before_tax','post_tax',20,12,13.2,145.2],
    ['after_tax','pre_tax',22,10,12.2,144.2], ['after_tax','post_tax',22,10,13.2,145.2],
  ])('calculates service %s and tip %s', (service_order, tip_on, service, tax, gratuity, total) => {
    const result = tip({ ...input, service_order, tip_on }).options[0];
    expect([result.service.amount, result.tax.amount, result.tip.amount, result.total.amount]).toEqual([service, tax, gratuity, total]);
  });
  it('extracts included tax, supports zero and fixed tips, then rounds up', () => {
    const included = { amount: '110', tax_rate: '10', tax_mode: 'included' };
    expect(tip({ ...included, percent: '0' }).options[0].total.amount).toBe(110);
    expect(tip({ ...included, percent: '15' }).options[0].tip.amount).toBe(15);
    const fixed = tip({ ...included, tip_amount: '3.02', round_up: '1', increment: '5' }).options[0];
    expect([fixed.tax.amount, fixed.tip_before_round_up.amount, fixed.round_up_adjustment.amount, fixed.total.amount]).toEqual([10,3.02,1.98,115]);
    expect(fixed.percent).toBeNull();
  });
  it.each(['0.05','0.10','1','5','10','100'])('keeps person totals on %s increments', cash_increment => {
    const result = tip({ ...input, people: '3', cash_increment }).options[0];
    expect(result.shares.every(s => BigInt(s.minor_units) % BigInt(Math.round(Number(cash_increment)*100)) === 0n)).toBe(true);
    expect(result.sums_match).toBe(true);
  });
  it.each(['tip_amount=1','service_percent=101','tax_rate=-1','tax_mode=vat','service_order=early','tip_on=other'])('rejects %s', async extra => {
    expect((await app.request('/v1/tip?amount=30&percent=10&'+extra)).status).toBe(['tip_amount=1','service_percent=101','tax_rate=-1','increment=1'].includes(extra) ? 422 : 400);
  });
  const bill = { people: ['A','B','C'], items: [
    { name: 'Tea', qty: 2, price: '5', discount: { amount: '1.01' }, shared_by: 'all', excluded: ['B'] },
    { name: 'Cake', price: '10', discount: { percent: 10 }, shared_by: 'all' },
  ], extras: [{ person: 'B', amount: '2' }] };
  it('applies line discounts, exclusions, extras and final rounding separately', () => {
    const result = itemized({ ...bill, service_charge: { percent: 10, order: 'after_tax' }, tax: { rate: 10 },
      tip: { amount: '1' }, round_up: true, increment: '5', cash_increment: '0.10' });
    expect(result.items.map(i => i.total.amount)).toEqual([8.99,9]);
    expect(result.people.map(p => p.subtotal.amount)).toEqual([7.5,5,7.49]);
    expect(result.people[0].rounding.item_extra_minor_units).toBe(1);
    expect(result.people[1].extra.amount).toBe(2);
    expect(result.tax.amount).toBe(2);
    expect(result.service.amount).toBe(2.2);
    expect(result.round_up_adjustment.amount).toBe(4.81);
    expect(result.total.amount).toBe(30);
    for (const p of result.people) {
      expect(BigInt(p.rounding.before_cash.minor_units) + BigInt(p.rounding.adjustment.minor_units)).toBe(BigInt(p.total.minor_units));
    }
    expect(result.sums_match).toBe(true);
  });
  it.each([{excluded:['A','B','C']},{excluded:['X']},{excluded:['A','A']},{discount:{amount:'11'}},{discount:{percent:1,amount:'1'}}])('rejects an invalid line %j', patch => {
    expect(() => itemized({ ...bill, items:[{...bill.items[0], ...patch}] })).toThrow();
  });
  it('rejects unknown extra recipients and invalid increments', () => {
    expect(() => itemized({ ...bill, extras: [{ person:'X', amount:2 }] })).toThrow();
    expect(() => itemized({ ...bill, increment:'1' })).toThrow();
  });
});

describe('multi-currency trips', () => {
  const trip = { currency:'EUR', base:'EUR', rates:{THB:'38.9',JPY:162.3}, people:['Ann','Bo'],
    payments:[{payer:'Ann',amount:'389',currency:'THB',for:'all'},{payer:'Bo',amount:'1623',currency:'JPY',for:['Ann']}] };
  it('shows only applied rates and conserves the converted balances', () => {
    const result = settle({ ...trip, rates:{...trip.rates,USD:1.1} });
    expect(result.rates_used).toEqual({ EUR:1, THB:38.9, JPY:162.3 });
    expect(result.converted_payments.map(p=>p.amount.amount)).toEqual([10,10]);
    expect(result.balances.map(b=>b.amount)).toEqual([-5,5]);
    expect(result.transfers[0].sentence).toBe('Ann pays Bo €5.00');
    expect(result.settled).toBe(true);
  });
  it('converts through the base once and rounds half up in the output currency', () => {
    const result = settle({ ...trip, output_currency:'KWD', rates:{USD:8,KWD:1}, payments:[
      {payer:'Ann',currency:'USD',amount:'0.02',for:['Bo']},
    ] });
    expect(result.converted_payments[0].amount.minor_units).toBe('3');
    expect(result.currency).toBe('KWD');
    expect(result.transfers[0].amount.amount).toBe(0.003);
  });
  it('applies sender fees outside balances and localizes transfers safely', async () => {
    const response = await post('/v1/settle?locale=fr-FR&numbering_system=arab', { ...trip, fee_per_transfer:'0.25' });
    expect(response.status).toBe(200);
    const data = await response.json() as ReturnType<typeof settle>;
    expect(data.transfers[0].sentence).toContain('Ann verse ٥');
    expect(data.transfers[0].sentence).toContain('à Bo');
    expect(data.total_fees.amount).toBe(0.25);
    expect(data.transfers[0].fee.amount).toBe(0.25);
    expect(data.transfers[0].amount.amount).toBe(5);
  });
  it('finds a smaller exact plan than greedy for a partitioned debt', () => {
    const balances = [8,7,6,-9,-8,-4].map((balance,i)=>({person:String(i),balance}));
    const greedy = settle({ balances, prefer:'largest_creditor' });
    const best = settle({ balances, prefer:'fewest', fee_per_transfer:'0.10' });
    expect(greedy.transfers[0].to).toBe('0');
    expect(greedy.transfers.length).toBeGreaterThan(best.transfers.length);
    expect(best.method).toBe('minimum_transfers');
    expect(best.transfers).toHaveLength(4);
    expect(best.total_fees.amount).toBe(0.4);
    expect(best.settled).toBe(true);
  });
  it('separates multiple zero-sum groups without opposite pairs', () => {
    const balances = [3,4,-7,5,6,-11].map((balance,i)=>({person:String(i),balance}));
    const result = settle({ balances, prefer:'fewest' });
    expect(result.transfers).toHaveLength(4);
    expect(result.settled).toBe(true);
  });
  it('bounds the search for large trips', () => {
    const balances = [15,...Array(15).fill(-1)].map((balance,i)=>({person:String(i),balance}));
    const result = settle({ balances, prefer:'fewest' });
    expect(result.method).toBe('greedy_max_balance');
    expect(result.settled).toBe(true);
  });
  it.each([{rates:{}},{rates:{JPY:0}},{rates:{THB:-1}},{rates:{EUR:2}},{rates:{THB:'1.0000001'}},{base:'ZZZ'},
    {output_currency:'XXX'},{prefer:'unknown'},{fee_per_transfer:'-1'},{rates:{ZZZ:1}},
    {payments:[{payer:'Ann',for:'all',amount:'1.1',currency:'JPY'}]}])('rejects inconsistent trip data %j', patch => {
    expect(()=>settle({...trip,...patch})).toThrow();
  });
});

describe('catalog and API contracts', () => {
  it('serves all curated tags, native names, numbering systems and working formats', async () => {
    const res = await app.request('/v1/locales?locale=fr');
    const data = await res.json() as { locales: {tag:string;name:string;english_name:string;native_name:string;numbering_system:string;sample:string}[] };
    expect(data.locales.map(l=>l.tag)).toEqual(tags);
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags.length).toBeGreaterThanOrEqual(120);
    expect(tags).toEqual(expect.arrayContaining(['ar-EG-u-nu-arab','hi-IN-u-nu-deva','th-TH-u-nu-thai','bn-BD-u-nu-beng','fa-IR-u-nu-arabext']));
    for (const entry of data.locales) {
      expect(Object.values(entry).every(Boolean)).toBe(true);
      expect(entry.numbering_system).toBe(new Intl.NumberFormat(entry.tag).resolvedOptions().numberingSystem);
      for(const path of ['/v1/format?amount=1','/v1/split/equal?total=1&people=2','/v1/tip?amount=1&percent=10']) {
        const response = await app.request(path+'&locale='+entry.tag);
        expect(response.status,entry.tag).toBe(200);
      }
    }
  });
  it('overrides locale extensions in money, catalog samples and POST bodies', async () => {
    const formatted = await app.request('/v1/format?amount=123&locale=th-TH-u-nu-thai&numbering_system=deva');
    expect(await formatted.text()).toContain('१२३');
    const samples = await app.request('/v1/locales?locale=en-u-nu-latn&numbering_system=thai');
    const entries = await samples.json() as { locales: {numbering_system:string; sample:string}[] };
    expect(entries.locales.every(row => row.numbering_system === 'thai' && row.sample.includes('๑'))).toBe(true);
    const catalog = await app.request('/v1/currencies?numbering_system=thai');
    expect(await catalog.text()).toContain('๒๓๔');
    const bill = await post('/v1/split/itemized',{numbering_system:'beng',people:['Ann'],items:[{name:'Cake',price:12,shared_by:'all'}]});
    expect(await bill.text()).toContain('১২');
  });
  it.each(['/v1/locales?locale=hi_IN','/v1/locales?unknown=1','/v1/format?amount=1&numbering_system=nope','/v1/locales?numbering_system=xyz'])('rejects %s', async path=>{
    expect((await app.request(path)).status).toBe(path.includes('numbering_system=') ? 422 : 400);
  });
  it('serves real OpenAPI responses for all calculations and catalogs', async () => {
    expect(openapi.servers.map(s=>s.url)).toEqual(['https://fairbill.nuttakul-sv.workers.dev','/']);
    type Example = {
      'x-query'?: Record<string,string>; requestBody?: {content:{'application/json':{example:unknown}}};
      responses:{200:{content:{'application/json':{example:unknown}}}};
    };
    const spec = await (await app.request('/openapi.json')).json() as { paths: Record<string, Record<string, Example>> };
    for (const [url,item] of Object.entries(spec.paths)) {
      if (!url.startsWith('/v1/') || url==='/v1/health') continue;
      for (const op of Object.values(item)) {
        const res = op.requestBody ? await post(url,op.requestBody.content['application/json'].example) :
          await app.request(url+'?'+new URLSearchParams(op['x-query']));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual(op.responses[200].content['application/json'].example);
      }
    }
  });
});
