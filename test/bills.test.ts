import { describe, expect, it } from 'vitest';
import { itemized } from '../src/lib/itemized.ts';
import { settle } from '../src/lib/settle.ts';
import { tip } from '../src/lib/tip.ts';

const dinner = { currency: 'USD', people: ['Ann', 'Bo'], items: [{ name: 'Dinner', price: '40.00', qty: 1, shared_by: 'all' }] };
describe('itemized bills', () => {
  it('adds exclusive tax and pre-tax tip with exact person totals', () => {
    const result = itemized({ ...dinner, tax: { rate: 10, included: false }, tip: { percent: 15, on: 'pre_tax' } });
    expect(result.total.amount).toBe(50);
    expect(result.tax.amount).toBe(4);
    expect(result.tip.amount).toBe(6);
    expect(result.people.map(p => p.total.amount)).toEqual([25, 25]);
    expect(result.sums_match).toBe(true);
  });
  it('applies discount then service then tax then post-tax tip', () => {
    const result = itemized({ ...dinner, discount: { percent: 25 }, service_charge: { percent: 10 }, tax: { rate: 10 }, tip: { percent: 10, on: 'post_tax' } });
    expect([result.discount.amount, result.service.amount, result.tax.amount, result.tip.amount, result.total.amount]).toEqual([10, 3, 3.3, 3.63, 39.93]);
    expect(result.people.map(p => p.total.amount)).toEqual([19.97, 19.96]);
  });
  it('extracts included tax and excludes it from a pre-tax tip', () => {
    const input = { ...dinner, items: [{ name: 'Dinner', price: '110', shared_by: 'all' }], tax: { rate: 10, included: true } };
    const pre = itemized({ ...input, tip: { percent: 10, on: 'pre_tax' } });
    const post = itemized({ ...input, tip: { percent: 10, on: 'post_tax' } });
    expect([pre.tax.amount, pre.tip.amount, pre.total.amount]).toEqual([10, 10, 120]);
    expect(post.total.amount).toBe(121);
    expect(pre.people.map(p => p.tax.amount)).toEqual([5, 5]);
  });
  it('handles fixed adjustments and cash rounding', () => {
    const result = itemized({ ...dinner, discount: { amount: '1.01' }, service_charge: { percent: 1 }, tax: { amount: '2.01', included: true }, tip: { amount: '5.01' }, cash_increment: '0.05' });
    expect(result.discount.amount).toBe(1.01);
    expect(result.tax.amount).toBe(2.01);
    expect(result.original_total.amount).toBe(44.39);
    expect(result.total.amount).toBe(44.4);
    expect(result.rounding_difference.amount).toBe(0.01);
    expect(result.sums_match).toBe(true);
  });
  it('splits subsets, rounds line quantities once and breaks ties by global order', () => {
    const result = itemized({ people: ['A', 'B', 'C'], items: [
      { name: 'Shared', price: '0.01', qty: '1.5', shared_by: ['C', 'A'] },
      { name: 'Own', price: '2', qty: '0.5', shared_by: ['B'] },
    ] });
    expect(result.items[0].total.amount).toBe(0.02);
    expect(result.people.map(p => p.subtotal.amount)).toEqual([0.01, 1, 0.01]);
    const tie = itemized({ people: ['A', 'B'], items: [{ name: 'One', price: '0.01', shared_by: ['B', 'A'] }] });
    expect(tie.people.map(p => p.total.amount)).toEqual([0.01, 0]);
  });
  it('handles free bills and complete discounts', () => {
    expect(itemized({ ...dinner, discount: { percent: 100 }, tax: { rate: 10 }, tip: { percent: 10 } }).total.amount).toBe(0);
    expect(itemized({ ...dinner, items: [{ name: 'Free', price: 0, shared_by: 'all' }] }).sums_match).toBe(true);
  });
  it.each([
    { tax: { rate: 10, amount: '2' } }, { tax: {} }, { tax: { rate: 10, included: 'yes' } }, { tax: { amount: '100', included: true } },
    { tip: { percent: 10, on: 'other' } }, { discount: { amount: '41' } }, { service_charge: { percent: -1 } },
    { items: [{ name: 'Bad', price: '1', shared_by: ['Unknown'] }] }, { items: [{ name: 'Bad', price: '-1', shared_by: 'all' }] },
    { items: [{ name: 'Bad', price: '1', qty: 0, shared_by: 'all' }] }, { items: [] },
    { items: [{ name: 'Huge', price: '1000000000000', qty: 2, shared_by: 'all' }] }, { people: ['Ann', 'Ann'] },
  ])('rejects invalid bills %j', patch => expect(() => itemized({ ...dinner, ...patch })).toThrow());
  it('rejects a fixed adjustment with no proportional allocation base', () => {
    expect(() => itemized({ ...dinner, items: [{ name: 'Free', price: 0, shared_by: 'all' }], tip: { amount: '1' } })).toThrow();
  });
  it('conserves every component and total across 200 varied bills and currencies', () => {
    for (let i = 0; i < 200; i++) {
      const result = itemized({ currency: ['USD', 'JPY', 'KWD'][i % 3], people: ['A', 'B', 'C'],
        items: [{ name: 'Shared', price: String(i), shared_by: 'all' }, { name: 'Own', price: String(i + 1), shared_by: ['A'] }],
        discount: { percent: i % 40 }, service_charge: { percent: i % 8 }, tax: { rate: i % 20, included: i % 2 === 0 }, tip: { percent: i % 25, on: i % 2 ? 'pre_tax' : 'post_tax' },
      });
      for (const field of ['subtotal', 'discount', 'service', 'tax', 'tip', 'total'] as const) {
        expect(result.people.reduce((a, p) => a + BigInt(p[field].minor_units), 0n)).toBe(BigInt(result[field].minor_units));
      }
      expect(result.sums_match).toBe(true);
    }
  });
});

describe('tip options', () => {
  it('compares real tip options with upward rounding included in the tip', () => {
    const result = tip({ amount: '84.5', percent: '15,18,20', people: '2', round_up: '1' });
    expect(result.options.map(o => o.total.amount)).toEqual([98, 100, 102]);
    expect(result.options.map(o => o.tip.amount)).toEqual([13.5, 15.5, 17.5]);
    expect(result.options[0].tip_before_round_up.amount).toBe(12.68);
    expect(result.options[0].round_up_adjustment.amount).toBe(0.82);
    expect(result.options[0].shares.map(p => p.amount)).toEqual([49, 49]);
  });
  it('supports custom increments, zero tips and currency precision', () => {
    expect(tip({ amount: '1.01', percent: '0', round_up: '1', increment: '0.05' }).options[0].total.amount).toBe(1.05);
    expect(tip({ amount: '0', percent: '0', people: '3' }).options[0].total.amount).toBe(0);
    expect(tip({ amount: '101', percent: '15', currency: 'JPY' }).options[0].tip.amount).toBe(15);
    expect(tip({ amount: '1.001', percent: '10', currency: 'KWD' }).options[0].tip.amount).toBe(0.1);
  });
  it('displays percentages to two decimals while calculating from the exact input', () => {
    const result = tip({ amount: '1000', percent: '15.555555' }).options[0];
    expect(result.percent).toBe(15.56);
    expect(result.percent_exact).toBe('15.555555');
    expect(result.tip.amount).toBe(155.56);
  });
  it.each([
    { amount: '-1', percent: '10' }, { amount: '1', percent: '101' }, { amount: '1', percent: '' },
    { amount: '1', percent: '10', increment: '0.05' }, { amount: '1', percent: '10', round_up: '1', increment: '0' },
    { amount: '1000000000000', percent: '1' }, { amount: '1', percent: Array(21).fill('1').join(',') },
  ])('rejects invalid tips %j', input => expect(() => tip(input)).toThrow());
});

describe('settlement', () => {
  it('settles an equal trip payment with exact transfers', () => {
    const result = settle({ people: ['Ann', 'Bo', 'Cy'], payments: [{ payer: 'Ann', amount: '90', for: 'all' }] });
    expect(result.balances.map(b => b.amount)).toEqual([60, -30, -30]);
    expect(result.transfers.map(t => [t.from, t.to, t.amount.amount])).toEqual([['Bo', 'Ann', 30], ['Cy', 'Ann', 30]]);
    expect(result.settled).toBe(true);
  });
  it('collects all participants before expanding all and supports weights', () => {
    const result = settle({ payments: [
      { payer: 'A', amount: '30', for: 'all' },
      { payer: 'B', amount: '20', for: ['B', 'C'], weights: [1, 3] },
    ] });
    expect(result.balances.map(b => [b.person, b.amount])).toEqual([['A', 20], ['B', 5], ['C', -25]]);
    expect(result.transfers.map(t => t.amount.amount)).toEqual([20, 5]);
  });
  it('settles direct balances and keeps deterministic ties', () => {
    const result = settle({ balances: [{ person: 'A', balance: '-10' }, { person: 'B', balance: '5' }, { person: 'C', balance: '5' }] });
    expect(result.transfers.map(t => [t.from, t.to, t.amount.amount])).toEqual([['A', 'B', 5], ['A', 'C', 5]]);
    expect(settle({ balances: [{ person: 'A', balance: 0 }] }).transfers).toEqual([]);
  });
  it('conserves and resolves 200 varied sets of payments', () => {
    for (let i = 0; i < 200; i++) {
      const people = Array.from({ length: 2 + i % 15 }, (_, j) => `Person ${j}`);
      const result = settle({ currency: i % 2 ? 'JPY' : 'KWD', people, payments: people.map((payer, j) => ({ payer, amount: String(i * 7 + j * 11), for: 'all' })) });
      const remaining = new Map(result.balances.map(b => [b.person, BigInt(b.minor_units)]));
      expect([...remaining.values()].reduce((a, b) => a + b, 0n)).toBe(0n);
      for (const transfer of result.transfers) {
        const amount = BigInt(transfer.amount.minor_units);
        expect(amount > 0n).toBe(true);
        remaining.set(transfer.from, remaining.get(transfer.from)! + amount);
        remaining.set(transfer.to, remaining.get(transfer.to)! - amount);
      }
      expect([...remaining.values()].every(v => v === 0n)).toBe(true);
      expect(result.transfers.length).toBeLessThan(people.length);
    }
  });
  it.each([
    {}, { payments: [], balances: [] }, { payments: [] }, { balances: [{ person: 'A', balance: '1' }] },
    { balances: [{ person: 'A', balance: 0 }, { person: 'A', balance: 0 }] },
    { people: ['A'], payments: [{ payer: 'B', amount: 1, for: 'all' }] },
    { payments: [{ payer: 'A', amount: 1, for: ['A', 'B'], weights: [1] }] },
    { payments: [{ payer: 'A', amount: 0, for: ['A'], weights: [0] }] },
    { payments: [{ payer: 'A', amount: -1, for: 'all' }] },
    { balances: [{ person: 'A', balance: 0 }], cash_increment: '0.05' },
  ])('rejects inconsistent settlement %j', input => expect(() => settle(input)).toThrow());
});
