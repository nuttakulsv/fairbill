import type { Person } from './people.ts';
import { boundedTotal, metadata, money, roundRatio, type Options } from './money.ts';
import { fail } from './validation.ts';

function priority(count: number, opt: Options): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  if (opt.remainder === 'last') order.reverse();
  if (opt.remainder === 'random') {
    let state = 2166136261;
    for (const char of opt.seed!) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
    for (let i = count - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = state % (i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  return order;
}

export function allocate(total: bigint, weights: bigint[], opt: Options): { amounts: bigint[]; extras: boolean[] } {
  if (total < 0n || weights.length === 0 || weights.some(w => w < 0n)) throw new Error('Invalid allocation.');
  if (total === 0n) return { amounts: weights.map(() => 0n), extras: weights.map(() => false) };
  const sum = weights.reduce((a, b) => a + b, 0n);
  if (sum === 0n) fail('At least one weight must be positive.', 'weights', 'ZERO_WEIGHTS', 422);
  const amounts = weights.map(w => total * w / sum);
  const remainders = weights.map(w => total * w % sum);
  const ranks: number[] = [];
  priority(weights.length, opt).forEach((v, i) => { ranks[v] = i; });
  const order = weights.map((_, i) => i).sort((a, b) => remainders[a] === remainders[b] ? ranks[a] - ranks[b] : remainders[a] > remainders[b] ? -1 : 1);
  const remaining = Number(total - amounts.reduce((a, b) => a + b, 0n));
  const extras = weights.map(() => false);
  for (const i of order.slice(0, remaining)) { amounts[i]++; extras[i] = true; }
  return { amounts, extras };
}

export function cashRound(amounts: bigint[], opt: Options): { amounts: bigint[]; adjustments: bigint[]; difference: bigint; total: bigint } {
  const original = amounts.reduce((a, b) => a + b, 0n);
  const increment = opt.cash ?? 1n;
  const total = boundedTotal(roundRatio(original, increment) * increment, opt);
  const rounded = opt.cash ? allocate(total / increment, amounts, opt).amounts.map(a => a * increment) : amounts;
  return { amounts: rounded, adjustments: rounded.map((a, i) => a - amounts[i]), difference: total - original, total };
}

export function splitResult(total: bigint, weights: bigint[], people: (string | Person)[], opt: Options) {
  const allocation = allocate(total, weights, opt);
  const cash = cashRound(allocation.amounts, opt);
  return {
    currency: opt.currency, ...metadata(opt), original_total: money(total, opt), total: money(cash.total, opt),
    rounding_difference: money(cash.difference, opt),
    shares: people.map((person, i) => ({ ...(typeof person === 'string' ? { person } : person), ...money(cash.amounts[i], opt), extra_minor_unit: allocation.extras[i], cash_adjustment: money(cash.adjustments[i], opt) })),
    sums_match: cash.amounts.reduce((a, b) => a + b, 0n) === cash.total,
  };
}
