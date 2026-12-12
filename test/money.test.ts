import { describe, expect, it } from 'vitest';
import { allocate, cashRound, splitResult } from '../src/lib/allocation.ts';
import { currencies, format } from '../src/lib/catalog.ts';
import { CURRENCIES, decimalString, money, options, parseAmount, percentage, roundRatio, scalar } from '../src/lib/money.ts';
import { split } from '../src/lib/splits.ts';

const usd = options({});

describe('currency and exact decimals', () => {
  it.each([
    ['USD', '12.34', 1234n, 2], ['JPY', '123', 123n, 0], ['KRW', '123', 123n, 0],
    ['KWD', '1.234', 1234n, 3], ['BHD', '1.234', 1234n, 3],
    ['USD', '0', 0n, 2], ['USD', '1000000000000', 100000000000000n, 2],
    ['KWD', '999999999999.999', 999999999999999n, 3],
  ])('%s parses %s exactly', (currency, value, expected, digits) => {
    const opt = options({ currency });
    expect(opt.digits).toBe(digits);
    expect(parseAmount(value, 'amount', opt)).toBe(expected);
    expect(money(expected, opt).minor_units).toBe(expected.toString());
  });
  it.each(['-1', '+1', '1e3', '1,00,0.00', '.5', '1.', ' 1', '', 'NaN', 'Infinity', '0x10', '１２X', '1\n', {}, null, true, Infinity, NaN])('rejects invalid amount %j', value => {
    expect(() => parseAmount(value, 'amount', usd)).toThrow();
  });
  it.each(['1.001', '1000000000000.001', '1000000000001', '9'.repeat(65)])('rejects excess precision or magnitude %s', value => {
    expect(() => parseAmount(value, 'amount', usd)).toThrow();
  });
  it('rounds halfway away from zero including negatives and zero-decimal currencies', () => {
    expect(parseAmount('1.005', 'amount', options({ round: true }))).toBe(101n);
    expect(parseAmount('-1.005', 'amount', options({ round: true }), true)).toBe(-101n);
    expect(parseAmount('0.004', 'amount', options({ round: true }))).toBe(0n);
    expect(parseAmount('2.5', 'amount', options({ currency: 'JPY', round: true }))).toBe(3n);
    expect(roundRatio(-5n, 2n)).toBe(-3n);
    expect(roundRatio(4n, 3n)).toBe(1n);
    expect(roundRatio(5n, 3n)).toBe(2n);
  });
  it('parses comma decimals and standard JSON numbers', () => {
    const opt = options({ decimal: 'comma' });
    expect(parseAmount('12,34', 'amount', opt)).toBe(1234n);
    expect(parseAmount(12.34, 'amount', opt)).toBe(1234n);
    expect(() => parseAmount('12.34', 'amount', opt)).toThrow();
    expect(() => parseAmount('1,2,3', 'amount', opt)).toThrow();
    expect(scalar('1,25', 'weight', opt)).toBe(1250000n);
  });
  it('preserves exact decimal strings and large formatting', () => {
    const opt = options({ currency: 'KWD' });
    const exact = money(999999999999999n, opt);
    expect(exact.formatted).toContain('999,999,999,999.999');
    expect(decimalString(9999999999999999n, 4)).toBe('999999999999.9999');
    expect(decimalString(-1n, 3)).toBe('-0.001');
    expect(decimalString(0n, 0)).toBe('0');
  });
  it.each(['usd', 'ZZZ', 'US', 'USDD', '', 123])('rejects unsupported currency %j', currency => expect(() => options({ currency })).toThrow());
  it.each(['en_US', 'not_a_locale', '', 'a', 4])('rejects malformed locale %j', locale => expect(() => options({ locale })).toThrow());
  it.each(['de-DE', 'ar-EG', 'ja-JP', 'bn-BD', 'en-IN', 'zz-ZZ'])('formats locale %s using Intl', locale => {
    const result = format({ amount: '1234.50', currency: 'EUR', locale });
    expect(result.formatted).toBe(new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(1234.5));
    expect(result.amount).toBe(1234.5);
  });
  it('returns every runtime-supported currency with a localized name and precision', () => {
    const result = currencies({ locale: 'fr' });
    expect(result.currencies.map(c => c.code)).toEqual(CURRENCIES);
    expect(result.currencies.find(c => c.code === 'JPY')?.minor_units).toBe(0);
    expect(result.currencies.find(c => c.code === 'KWD')?.minor_units).toBe(3);
    expect(result.currencies.every(c => c.name && c.sample)).toBe(true);
  });
  it('validates scalar precision and limits', () => {
    expect(scalar('0.000001', 'weight', usd)).toBe(1n);
    expect(scalar('1000000', 'weight', usd)).toBe(1000000000000n);
    for (const v of ['0.0000001', '-1', '1000001']) expect(() => scalar(v, 'weight', usd)).toThrow();
    expect(() => percentage('100.000001', 'percent', usd)).toThrow();
  });
});

describe('largest remainder allocation', () => {
  it('conserves 100 / 3 with the first person receiving the extra cent', () => {
    const result = split({ total: '100', people: '3' }, 'equal');
    expect(result.shares.map(s => s.amount)).toEqual([33.34, 33.33, 33.33]);
    expect(result.shares.map(s => s.extra_minor_unit)).toEqual([true, false, false]);
    expect(result.sums_match).toBe(true);
  });
  it('prioritizes the actual remainder over tie order', () => {
    expect(allocate(2n, [1n, 3n], options({ remainder: 'last' })).amounts).toEqual([0n, 2n]);
    expect(allocate(1n, [1n, 2n], usd).amounts).toEqual([0n, 1n]);
  });
  it('reverses tie order and reproduces seeded random order', () => {
    expect(allocate(1n, [1n, 1n, 1n], options({ remainder: 'last' })).amounts).toEqual([0n, 0n, 1n]);
    const random = options({ remainder: 'random', seed: 'trip' });
    const first = allocate(2n, Array(10).fill(1n), random);
    expect(first).toEqual(allocate(2n, Array(10).fill(1n), random));
    const winners = new Set(Array.from({ length: 20 }, (_, i) => allocate(1n, Array(10).fill(1n), options({ remainder: 'random', seed: String(i) })).amounts.findIndex(n => n === 1n)));
    expect(winners.size).toBeGreaterThan(3);
    expect(() => options({ remainder: 'random' })).toThrow();
  });
  it('handles zero totals and zero weights without allocating money to a zero weight', () => {
    expect(allocate(0n, [0n, 0n], usd).amounts).toEqual([0n, 0n]);
    expect(allocate(5n, [0n, 1n, 0n], usd).amounts).toEqual([0n, 5n, 0n]);
    expect(() => allocate(1n, [0n], usd)).toThrow();
  });
  it('conserves totals and satisfies quota bounds over 3000 varied cases', () => {
    let state = 73;
    const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
    for (let run = 0; run < 3000; run++) {
      const count = 1 + next() % 200;
      const weights = Array.from({ length: count }, () => BigInt(next() % 1_000_001));
      weights[0] += 1n;
      const total = BigInt(next()) * BigInt(next());
      const sum = weights.reduce((a, b) => a + b, 0n);
      const result = allocate(total, weights, options({ remainder: ['first', 'last', 'random'][run % 3], seed: 'test' }));
      expect(result.amounts.reduce((a, b) => a + b, 0n)).toBe(total);
      for (let i = 0; i < count; i++) {
        const floor = total * weights[i] / sum;
        if (result.amounts[i] !== floor && result.amounts[i] !== floor + 1n) throw new Error('Quota bound violated.');
      }
    }
  });
  it('splits fractional weights and normalized percentages', () => {
    expect(split({ total: '100', weights: '2,1,1', names: 'Ann,Bo,Cy' }, 'shares').shares.map(s => s.amount)).toEqual([50, 25, 25]);
    expect(split({ total: '1', weights: '0.5,1.5,0' }, 'shares').shares.map(s => s.amount)).toEqual([0.25, 0.75, 0]);
    expect(split({ total: '250', percents: '50,30,20' }, 'percent').shares.map(s => s.amount)).toEqual([125, 75, 50]);
    expect(split({ total: '1', percents: '33.333333,33.333333,33.333333' }, 'percent').sums_match).toBe(true);
    expect(() => split({ total: '1', percents: '33,33,33' }, 'percent')).toThrow();
  });
  it.each([
    { total: '1', weights: '0,0' }, { total: '1', weights: '1,' }, { total: '1', weights: '-1,2' },
    { total: '1', weights: '1,1', names: 'Ann,Ann' }, { total: '1', weights: '1,1', names: 'Ann' },
  ])('rejects inconsistent shares %j', input => expect(() => split(input, 'shares')).toThrow());
});

describe('cash rounding', () => {
  it('keeps each share on the increment and reports total and person differences', () => {
    const opt = options({ cash_increment: '0.05' });
    const result = splitResult(10001n, [1n, 1n, 1n], ['A', 'B', 'C'], opt);
    expect(result.total.amount).toBe(100);
    expect(result.rounding_difference.amount).toBe(-0.01);
    expect(result.shares.map(s => s.amount)).toEqual([33.35, 33.35, 33.3]);
    expect(result.shares.reduce((sum, s) => sum + BigInt(s.minor_units), 0n)).toBe(10000n);
  });
  it('rounds halfway up and handles totals below an increment', () => {
    const opt = options({ cash_increment: '0.10' });
    expect(cashRound([5n], opt).total).toBe(10n);
    expect(cashRound([2n], opt).total).toBe(0n);
    expect(cashRound([0n, 0n], opt).amounts).toEqual([0n, 0n]);
  });
  it('conserves rounded totals for 400 cash cases and nonstandard increments', () => {
    for (let i = 0; i < 400; i++) {
      const opt = options({ cash_increment: i % 2 ? '0.05' : '0.03' });
      const values = Array.from({ length: 1 + i % 30 }, (_, j) => BigInt((i * 17 + j * 31) % 10000));
      const result = cashRound(values, opt);
      expect(result.amounts.reduce((a, b) => a + b, 0n)).toBe(result.total);
      expect(result.amounts.every(a => a % opt.cash! === 0n)).toBe(true);
      expect(result.adjustments.reduce((a, b) => a + b, 0n)).toBe(result.difference);
    }
  });
  it.each(['0', '-0.05', '0.001', '101'])('rejects invalid increment %s', cash_increment => expect(() => options({ cash_increment })).toThrow());
});
