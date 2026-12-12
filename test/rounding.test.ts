import { describe, expect, it } from 'vitest';
import app from '../src/index.ts';
import { format, currencies } from '../src/lib/catalog.ts';
import { precision } from '../src/lib/precision.ts';
import { itemized } from '../src/lib/itemized.ts';
import { settle } from '../src/lib/settle.ts';
import { tip } from '../src/lib/tip.ts';

const people = ['A', 'B'];
const item = { name: 'Shared', price: '1.01', shared_by: 'all' };
const payment = { payer: 'A', amount: '1.01', for: 'all' };

describe('accounting and display precision', () => {
  it.each([['IDR', 2], ['IQD', 3], ['KWD', 3], ['JPY', 0]] as const)('%s keeps both scales explicit', (currency, digits) => {
    const display = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
    expect(format({ currency, amount: 1 })).toMatchObject({ precision_mode: 'display', minor_digits: display });
    const amount = digits ? '0.' + '1'.padStart(digits, '0') : '1';
    const result = format({ currency, amount, precision_mode: 'accounting' });
    expect(result).toMatchObject({ minor_units: '1', accounting_digits: digits, minor_digits: digits, display_digits: display });
    expect(result.formatted).toContain(amount);
    expect(result.precision_source).toContain('ISO 4217');
  });

  it('reports missing accounting data and leaves cash policy to the caller', () => {
    expect(precision('XXX', 'accounting')).toMatchObject({ accounting_digits: null, precision_source: 'Intl.NumberFormat' });
    const list = currencies({ precision_mode: 'accounting' }).currencies;
    expect(list.find(c => c.code === 'IQD')).toMatchObject({ minor_units: 3, minor_digits: 3, cash_increment: null });
    expect(list.every(c => c.minor_digits === (c.accounting_digits ?? c.display_digits))).toBe(true);
  });

  it('uses the selected precision for cash and strict request validation', async () => {
    const query = '/v1/split/equal?total=1.03&people=2&currency=IDR&cash_increment=0.05&precision_mode=accounting';
    expect(await (await app.request(query)).json()).toMatchObject({ total: { minor_units: '105' }, rounding_difference: { minor_units: '2' } });
    for (const path of ['/v1/format?amount=1&', '/v1/currencies?', '/v1/tip?amount=1&percent=0&']) {
      expect((await app.request(path + 'precision_mode=bogus')).status).toBe(400);
    }
  });

  it('converts at source and output precision and reconciles sender fees separately', () => {
    const result = settle({ precision_mode: 'accounting', people, currency: 'IDR', base: 'IDR', rates: { IQD: 2 },
      payments: [{ ...payment, currency: 'IQD', amount: '2.011', for: ['B'] }], fee_per_transfer: '0.03' });
    expect(result.converted_payments[0]).toMatchObject({ original: { minor_units: '2011' }, amount: { minor_units: '101' } });
    expect(result.balances.map(b => b.minor_units)).toEqual(['101', '-101']);
    expect(result.transfers[0]).toMatchObject({ amount: { minor_units: '101' }, fee: { minor_units: '3' } });
    expect(result.total_fees.minor_units).toBe('3');
    expect(result.settled).toBe(true);
  });
});

describe('balanced remainder', () => {
  it('shares a hundred spare cents evenly while keeping the first-person default', () => {
    const input = { people, items: Array(100).fill(item) };
    expect(itemized(input).people.map(p => p.total.amount)).toEqual([51, 50]);
    const balanced = itemized({ ...input, remainder: 'balanced' });
    expect(balanced.people.map(p => p.total.minor_units)).toEqual(['5050', '5050']);
    expect(balanced.people.map(p => p.rounding.item_extra_minor_units)).toEqual([50, 50]);
    expect(balanced.sums_match).toBe(true);
  });

  it('pools after exclusions and ignores line order for varying quantities and groups', () => {
    for (let count = 1; count <= 100; count++) {
      const items = Array.from({ length: count }, (_, i) => i % 2
        ? { ...item, price: '0.03', shared_by: ['B', 'A'] }
        : { ...item, excluded: ['C'] });
      const input = { people: [...people, 'C'], remainder: 'balanced', items };
      const result = itemized(input);
      const [a, b, c] = result.people.map(p => BigInt(p.total.minor_units));
      expect(c).toBe(0n);
      expect(a - b).toBe(BigInt(count % 2));
      expect(a + b).toBe(BigInt(result.total.minor_units));
      expect(itemized({ ...input, items: [...items].reverse() }).people).toEqual(result.people);
    }
  });

  it('combines repeated payment debits without changing payer credits', () => {
    const input = { people, payments: Array(100).fill(payment) };
    expect(settle(input).balances.map(b => b.amount)).toEqual([50, -50]);
    expect(settle({ ...input, remainder: 'balanced' }).balances.map(b => b.amount)).toEqual([50.5, -50.5]);
    const payments = [
      { ...payment, amount: '0.01', for: ['B', 'A'], weights: [2, 1] },
      { ...payment, amount: '0.01', payer: 'B', for: ['A', 'B'], weights: [2, 4] },
    ];
    const result = settle({ people, payments, remainder: 'balanced' });
    expect(result.balances.map(b => b.minor_units)).toEqual(['0', '0']);
    expect(result.transfers).toEqual([]);
  });
});

describe('charge invariants', () => {
  it('rejects a round-up step that cash rounding could undo', () => {
    const steps = { round_up: true, increment: '0.02', cash_increment: '0.05' };
    const error = { status: 422, code: 'INCOMPATIBLE_INCREMENTS', field: 'increment' };
    expect(() => tip({ amount: '10.01', percent: '0', ...steps })).toThrowError(expect.objectContaining(error));
    expect(() => itemized({ people, items: [item], ...steps })).toThrowError(expect.objectContaining(error));
    const compatible = { ...steps, increment: '0.10' };
    for (const result of [tip({ amount: '1.01', people: 2, percent: '0', ...compatible }).options[0],
      itemized({ people, items: [item], ...compatible })]) {
      expect(result.total.minor_units).toBe('110');
      expect(result.round_up_adjustment.minor_units).toBe('9');
      expect(result.rounding_difference.minor_units).toBe('0');
      expect(result.sums_match).toBe(true);
    }
  });

  it('assigns no included tax to a fully discounted person', () => {
    const result = itemized({ people, items: [{ ...item, price: '0.02' }],
      discount: { amount: '0.01' }, tax: { amount: '0.01', included: true } });
    expect(result.people.map(p => p.discount.minor_units)).toEqual(['1', '0']);
    expect(result.people.map(p => p.tax.minor_units)).toEqual(['0', '1']);
  });

  it.each(['before_tax', 'after_tax'])('caps included tax at each taxable share for %s service', order => {
    for (let i = 1; i <= 100; i++) {
      const result = itemized({ people: ['A', 'B', 'C'], currency: 'JPY', items: [{ ...item, price: i }],
        discount: { amount: i - 1 }, service_charge: { order, percent: 100 },
        tax: { included: true, amount: order === 'before_tax' ? 2 : 1 } });
      let sum = 0;
      for (const p of result.people) {
        const taxable = p.subtotal.amount - p.discount.amount + (order === 'before_tax' ? p.service.amount : 0);
        expect(p.tax.amount).toBeLessThanOrEqual(taxable);
        sum += p.tax.amount;
      }
      expect(sum).toBe(result.tax.amount);
      expect(result.sums_match).toBe(true);
    }
  });
});
