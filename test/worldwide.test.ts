import { describe, expect, it } from 'vitest';
import app from '../src/index.ts';
import { format } from '../src/lib/catalog.ts';
import { itemized } from '../src/lib/itemized.ts';
import { settle } from '../src/lib/settle.ts';
import { openapi, live } from '../src/openapi.ts';

const post = (path: string, body: unknown) => app.request('/v1/' + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const people = [{ id: 'a', name: 'Jose\u0301' }, { id: 'b', name: 'JOSÉ' }];
const line = { name: 'Food', price: 100, shared_by: 'all' };

describe('international input', () => {
  it.each(['1.234,56','1 234,56','1\u00a0234,56','1\u202f234,56',"1'234.56",'1’234.56',
    '١٬٢٣٤٫٥٦','۱٬۲۳۴٫۵۶','१,२३४.५६','๑๒๓๔.๕๖','１，２３４．５６','১,২৩৪.৫৬'])('preserves minor units for %s', amount => {
    expect(format({ amount }).minor_units).toBe('123456');
  });

  it('distinguishes local grouping from explicit decimals and keeps JSON numbers unambiguous', () => {
    expect(format({ amount: '-1,00,000.50', locale: 'en-IN' }).minor_units).toBe('-10000050');
    expect(format({ amount: '1,234', locale: 'en' })).toMatchObject({ amount: 1234 });
    expect(format({ amount: '1,234', currency: 'KWD', locale: 'de' })).toMatchObject({ amount: 1.234 });
    expect(format({ amount: '1.234', locale: 'de' }).amount).toBe(1234);
    for (const amount of [1.234, '1.234']) {
      expect(format({ amount, currency: 'KWD', decimal: 'dot', locale: 'de' }).amount).toBe(1.234);
    }
    expect(format({ amount: '1,234' }).warnings).toEqual(['amount: 1,234 read as 1234. The other reading is 1.234. Specify locale to disambiguate.']);
    expect(format({ amount: '1.234', currency: 'KWD' }).warnings?.[0]).toContain('read as 1.234');
    expect(format({ amount: '1,234', locale: 'en' }).warnings).toBeUndefined();
    expect(itemized({ people, items: [{ ...line, price: '1,234' }] }).warnings?.[0]).toContain('items.0.price');
  });

  it.each(['1,00,00.50','1,000,00','12 34,56','1.2.3','1 000,000.50','١٬٢٣','12e3','1,,234','1.234,56.7'])('rejects %s', amount => {
    expect(() => format({ amount })).toThrow();
  });

  it.each(['format?amount=1','currencies?', 'locales?', 'tip?amount=1&percent=0','split/equal?total=1&people=1',
    'split/custom?total=1&amounts=*'])('reports the effective locale for %s', async path => {
    const response = await app.request('/v1/' + path + '&locale=zz-ZZ');
    expect(await response.json()).toMatchObject({ locale: 'en', locale_requested: 'zz-ZZ' });
  });

  it('uses lookup instead of the host default and honors supported numbering systems', async () => {
    expect(format({ amount: 1, locale: 'sr-Latn-XX' })).toMatchObject({ locale: 'sr-Latn', locale_requested: 'sr-Latn-XX' });
    for (const locale of ['x-acme', 'abcd', 'i-klingon', 'qaa-ZZ']) {
      expect(format({ amount: 1, locale })).toMatchObject({ locale: 'en', locale_requested: locale });
    }
    const response = await post('split/equal', { people, total: 2, locale: 'zz-ZZ', numbering_system: 'thai' });
    expect(await response.json()).toMatchObject({ locale: 'en-u-nu-thai', locale_requested: 'zz-ZZ', total: { formatted: expect.stringContaining('๒') } });
    expect(format({ amount: '1', locale: 'fr-FR' })).not.toHaveProperty('locale_requested');
    expect((await app.request('/v1/format?amount=1&locale=en--GB')).status).toBe(400);
  });
});

describe('participants', () => {
  it('supports both JSON split methods and names containing commas', async () => {
    const equal = await post('split/equal', { people, total: '1,01' });
    expect(await equal.json()).toMatchObject({ shares: [
      { id: 'a', person: 'José', minor_units: '51' }, { id: 'b', person: 'JOSÉ', minor_units: '50' },
    ] });
    const shares = await post('split/shares', { people: ['A, B', 'C'], total: '4,00', decimal: 'comma', weights: ['1,5', '0,5'] });
    expect(await shares.json()).toMatchObject({ shares: [{ person: 'A, B', amount: 3 }, { person: 'C', amount: 1 }] });
    expect((await post('split/equal', { total: 5, people: 2, names: ['A', 'B'] })).status).toBe(200);
    expect((await post('split/shares', { total: 5, weights: [1, 2] })).status).toBe(200);
  });

  it.each([['Jose\u0301','JOSÉ'], ['José', {name:'Jose\u0301',id:'j'}], [{name:'A',id:'a'}, {name:'B',id:'a'}]])('rejects identity collisions', async (a,b) => {
    const result = await post('split/equal', { total: 1, people: [a,b] });
    expect(result.status).toBe(422);
    expect(await result.json()).toMatchObject({error:{pointer:expect.stringMatching(/^\/people\/1(?:\/name|\/id)?$/)}});
  });

  it('resolves IDs in shared items, exclusions, personal extras, balances and transfers', () => {
    const roster = people.map(p => ({ ...p, name: 'ليلى' }));
    const bill = itemized({ people: roster, items: [{ ...line, excluded: ['a'] }], extras: [{ person:'a',amount:5 }] });
    expect(bill.items[0].shared_by_ids).toEqual(['b']);
    expect(bill.people).toMatchObject([{id:'a',total:{amount:5}},{id:'b',total:{amount:100}}]);
    expect(() => itemized({ people: roster, items: [{...line,shared_by:['ليلى']}] })).toThrow(/ambiguous/);
    for (const input of [{ payments: [{ payer:'a',for:['b'],amount:10 }] },
      { balances:[{person:'a',balance:10},{person:'b',balance:-10}] }]) {
      const result = settle({ ...input, people: roster });
      expect(result.balances).toMatchObject([{id:'a',amount:10},{id:'b',amount:-10}]);
      expect(result.transfers[0]).toMatchObject({from_id:'b',to_id:'a',from:'ليلى',to:'ليلى'});
      expect(result.transfers[0].sentence).toContain('(a)');
    }
  });
});

describe('receipts and foreign exchange', () => {
  it('distinguishes included, added and exempt lines and respects the tip base', () => {
    const input = { people, items: [
      { ...line, price: '110', tax: {rate:10,included:true},shared_by:['a'] },
      { ...line, price: '100', tax: {rate:20},shared_by:['b'] }, { ...line, price: '20' },
    ] };
    const result = itemized(input);
    expect(result).toMatchObject({ subtotal:{amount:230}, tax:{amount:30}, added_tax:{amount:20},
      included_tax:{amount:10},total:{amount:250},sums_match:true });
    expect(result.people).toMatchObject([{id:'a',tax:{amount:10},total:{amount:120}},{id:'b',tax:{amount:20},total:{amount:130}}]);
    expect(itemized({...input,tip:{percent:10}}).tip.amount).toBe(22);
    expect(itemized({...input,tip:{percent:10,on:'post_tax'}}).tip.amount).toBe(25);
    expect(() => itemized({...input,tax:{rate:10}})).toThrow(/bill tax/);
  });

  it('reports the tax mode even if the calculated line tax rounds to zero', () => {
    for (const included of [true, false]) {
      const result = itemized({ people, items:[{ ...line, price:'0.01', tax:{ rate:1, included } }] });
      expect(result.tax.amount).toBe(0);
      expect(result.tax_included).toBe(included);
    }
  });

  it('applies line tax after discounts and before-tax service, without charging excluded people', () => {
    const result = itemized({people, items:[{...line,discount:{percent:20},tax:{rate:10},excluded:['b']}],
      discount:{amount:10}, service_charge:{percent:10,order:'before_tax'}, receipt_total:85});
    expect(result.items[0]).toMatchObject({tax:{amount:7.7},taxable:{amount:77}});
    expect(result.people[1].total.amount).toBe(0);
    expect(result).toMatchObject({calculated_total:{amount:84.7},receipt_difference:{amount:0.3},
      unreconciled_difference:{amount:0.3},total:{amount:84.7}});
  });

  it.each(['first','last','random','balanced'])('allocates positive and negative differences before cash using %s', remainder => {
    for (const receipt of ['0','1.01','30.01','100.05']) {
      const result = itemized({ people, items:[{...line,price:10,shared_by:['a']},{...line,price:20,shared_by:['b']}],
        receipt_total:receipt,reconcile:'allocate',cash_increment:'0.05',remainder,seed:'trip' });
      const delta = result.people.reduce((sum,p)=>sum+BigInt(p.reconciliation_adjustment!.minor_units),0n);
      expect(delta).toBe(BigInt(result.receipt_total!.minor_units)-3000n);
      expect(result.unreconciled_difference?.amount).toBe(0);
      expect(result.original_total).toEqual(result.receipt_total);
      expect(result.people.every(p=>p.total.amount>=0)).toBe(true);
      expect(result.sums_match).toBe(true);
      if (receipt==='100.05') expect(result.people.map(p=>p.total.amount)).toEqual([33.35,66.7]);
    }
  });

  it('rejects missing receipt totals, zero weighting and excessive line-tax work', async () => {
    for (const patch of [{reconcile:'allocate'}, {receipt_total:1,reconcile:'allocate',items:[{...line,price:0}]},
      {items:Array(65).fill({...line,tax:{rate:1}})}, {people:Array.from({length:65},(_,i)=>String(i)),items:[{...line,tax:{rate:1}}]},
      {people:Array.from({length:9},(_,i)=>String(i)),items:Array(64).fill({...line,tax:{rate:1}})}]) {
      const res=await post('split/itemized',{people,items:[line],...patch});
      expect(res.status).toBe(422);
    }
  });

  it('allows IDs directly on balances and reports both FX rounding stages', () => {
    const direct = settle({ balances: [
      { id:'1',person:'Sam',balance:1 }, { id:'2',person:'Sam',balance:-1 },
    ] });
    expect(direct.transfers[0]).toMatchObject({from_id:'2',to_id:'1'});
    const result = settle({ people, currency:'USD', round:true, rates:{JPY:'8'},
      payments:[{ payer:'a',for:['b'],currency:'JPY',amount:'0.50' }] });
    expect(result.converted_payments[0].fx).toMatchObject({
      source_digits:0,output_digits:2,source_residual_minor:'-1/2',base_amount_exact:'1/8',
      output_minor_exact:'25/2',rounded_minor:'13',residual_minor:'-1/2',
    });
  });

  it('accepts a reconciliation query override and respects tie order', async () => {
    const result = await post('split/itemized?reconcile=allocate', {
      people, items:[line], receipt_total:'100.01', reconcile:'report', remainder:'last',
    });
    expect(await result.json()).toMatchObject({reconcile:'allocate',people:[
      {total:{minor_units:'5000'}},{total:{minor_units:'5001'}},
    ]});
  });

  it('keeps supplied rates and exact fractional legs with both signs of residual', () => {
    const result = settle({ people, currency:'USD', base:'EUR', rates:{JPY:'3.000',USD:'1.000000'},
      payments:[1,2].map(amount=>({payer:'a',for:['b'],currency:'JPY',amount})) });
    expect(result.rates_supplied).toEqual({JPY:'3.000',USD:'1.000000'});
    expect(result.converted_payments[0].fx).toMatchObject({base_amount_exact:'1/3',output_minor_exact:'100/3',rounded_minor:'33',residual_minor:'1/3'});
    expect(result.converted_payments[1].fx).toMatchObject({base_amount_exact:'2/3',output_minor_exact:'200/3',rounded_minor:'67',residual_minor:'-1/3'});
    expect(result.transfers[0].amount.minor_units).toBe('100');
    expect(result.settled).toBe(true);
  });
});

describe('public contract', () => {
  it('resolves every reference and matches every method and path to the Hono router', async () => {
    const document = await (await app.request('/openapi.json')).json() as typeof openapi;
    const registered = app.routes.filter(r => r.method !== 'ALL').map(r => r.method + ' ' + r.path);
    const documented = Object.entries(document.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map(method => method.toUpperCase() + ' ' + path));
    expect(documented.sort()).toEqual(registered.sort());
    const ids = new Set<string>();
    for (const methods of Object.values(document.paths)) for (const op of Object.values(methods)) {
      expect(op.operationId).toBeTruthy();
      expect(op.summary).toBeTruthy();
      expect(op.tags.length).toBeGreaterThan(0);
      expect(ids.has(op.operationId)).toBe(false);
      ids.add(op.operationId);
    }
    function check(value: unknown) {
      if (!value || typeof value !== 'object') return;
      if ('$ref' in value) {
        const ref = String(value.$ref);
        expect(ref).toMatch(/^#\//);
        expect(document).toHaveProperty(ref.slice(2).split('/'));
      }
      Object.values(value).forEach(check);
    }
    check(document);
  });

  it.each([['/','300','3600'],['/openapi.json','300','3600'],['/llms.txt','300','3600'],
    ['/v1/locales','3600','86400'],['/v1/currencies','3600','86400']])('sends strong validators and stale windows on %s', async (path, max, stale) => {
    const res=await app.request(path);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age='+max+', stale-while-revalidate='+stale);
    expect(res.headers.get('ETag')).toMatch(/^"[^"]+"$/);
    const check=await app.request(path,{headers:{'If-None-Match':res.headers.get('ETag')!}});
    expect(check.status).toBe(304);
    expect(check.headers.get('Cache-Control')).toBe(res.headers.get('Cache-Control'));
  });

  it('returns nullable fields, escaped JSON Pointers and query parameter names', async () => {
    for (const [res, status, pointer] of [
      [await post('split/itemized',{people,items:[{...line,price:'1.001'}]}),422,'/items/0/price'],
      [await post('split/itemized',{people,items:[{...line,'x.y~/z':1}]}),400,'/items/0/x.y~0~1z'],
      [await post('split/shares',{people,weights:[1,-1],total:10}),422,'/weights/1'],
      [await app.request('/v1/split/shares?weights=1,x&total=10'),400,'weights'],
      [await app.request('/v1/split/equal?names=A,a&total=10&people=2'),422,'names'],
      [await app.request('/v1/tip?amount=10&percent=10&tax_rate=101'),422,'tax_rate'],
      [await app.request('/v1/split/equal',{method:'POST',body:'{}'}),415,null],
      [await app.request('/unknown'),404,null], [await app.request('/v1/tip',{method:'POST'}),405,null],
    ] as const) {
      expect(res.status).toBe(status);
      const data = await res.json() as {error: Record<string, unknown>};
      expect(Object.keys(data.error).sort()).toEqual(['code','docs','field','message','pointer']);
      expect(data.error).toMatchObject({pointer,docs:live+'/#errors'});
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    }
  });
});
