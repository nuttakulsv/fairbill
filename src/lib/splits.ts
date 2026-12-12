import { People } from './people.ts';
import { allocate, cashRound, splitResult } from './allocation.ts';
import { boundedTotal, COMMON, metadata, money, options, parseAmount, scalar, percentage, SCALE } from './money.ts';
import { fail, integer, invalid, keys, list } from './validation.ts';

function csv(value: unknown, field: string): string[] {
  if (typeof value !== 'string') fail('Expected a comma-separated list.', field);
  const entries = value.split(',');
  if (entries.length > 200) invalid('Expected at most 200 entries.', field);
  if (entries.some(v => !v.trim())) fail('Expected 1 to 200 nonempty entries.', field);
  return entries.map(v => v.trim());
}

export function split(input: Record<string, unknown>, mode: 'equal' | 'shares' | 'percent', post = false) {
  keys(input, [...COMMON, 'total', 'names', ...(post ? ['people'] : []), ...(mode === 'equal' ? ['people'] : mode === 'shares' ? ['weights'] : ['percents'])]);
  const opt = options(input);
  const total = parseAmount(input.total, 'total', opt);
  const roster = post && Array.isArray(input.people);
  if (roster && input.names !== undefined) invalid('Use either people or names for the roster.', 'names');
  const values = roster ? input.people : input.names === undefined ? undefined :
    post ? input.names : csv(input.names, 'names');
  const directory = new People(values, roster ? 'people' : 'names');
  let weights: bigint[];
  if (mode === 'equal') {
    const count = roster || (post && input.people === undefined && values !== undefined)
      ? directory.entries.size : integer(input.people, 'people', 1, 200);
    weights = Array.from({ length: count }, () => 1n);
  } else {
    const field = mode === 'shares' ? 'weights' : 'percents';
    // Commas separate lists; scalar list entries always use a decimal point.
    const entries = post ? list(input[field], field) : csv(input[field], field);
    const settings = post ? opt : { ...opt, decimal: 'dot' as const };
    weights = entries.map((v, i) => (mode === 'shares' ? scalar : percentage)(v, field + '.' + i, settings));
    const sum = weights.reduce((a, b) => a + b, 0n);
    if (sum === 0n) fail('At least one weight must be positive.', field, 'ZERO_WEIGHTS', 422);
    if (mode === 'percent' && (sum < 100n * SCALE - 1n || sum > 100n * SCALE + 1n)) fail('Percentages must sum to 100 within 0.000001 percentage point.', 'percents', 'PERCENT_SUM', 422);
  }
  if (post && mode === 'shares' && !roster && input.people !== undefined) fail('Expected a list of people.', 'people');
  if (values !== undefined && directory.entries.size !== weights.length) {
    invalid('Names must have the same length as the split.', roster ? 'people' : 'names');
  }
  const people = values === undefined ? weights.map((_, i) => ({ person: 'Person ' + (i + 1) })) : [...directory.entries.values()];
  return splitResult(total, weights, people, opt);
}

export function custom(input: Record<string, unknown>) {
  keys(input, [...COMMON, 'total', 'amounts', 'names']);
  const opt = options(input);
  const total = parseAmount(input.total, 'total', opt);
  const fixed = csv(input.amounts, 'amounts').map((entry, i) => {
    if (entry === '*') return null;
    const amount = parseAmount(entry, `amounts.${i}`, { ...opt, localized: false, decimal: 'dot' });
    if (opt.cash && amount % opt.cash !== 0n) fail('A fixed share must be a multiple of the cash increment.', 'amounts', 'CASH_MISMATCH', 422);
    return amount;
  });
  const people = input.names === undefined ? fixed.map((_, i) => `Person ${i + 1}`) : [...new People(csv(input.names, 'names'), 'names').entries.keys()];
  if (people.length !== fixed.length) invalid('Provide one name per amount.', 'names');
  const remaining = total - fixed.reduce<bigint>((sum, n) => sum + (n ?? 0n), 0n);
  const open = fixed.filter(n => n === null);
  if (remaining < 0n || (!open.length && remaining !== 0n)) {
    fail('Fixed amounts must fit the total. Use * for each remaining person.', 'amounts', 'AMOUNT_MISMATCH', 422);
  }
  const allocation = allocate(remaining, open.length ? open.map(() => 1n) : [1n], opt);
  const cash = cashRound(allocation.amounts, opt);
  let next = 0;
  const shares = fixed.map((amount, i) => {
    const j = next;
    if (amount === null) next++;
    return {
      person: people[i], ...money(amount ?? cash.amounts[j], opt),
      extra_minor_unit: amount === null && allocation.extras[j],
      cash_adjustment: money(amount === null ? cash.adjustments[j] : 0n, opt),
    };
  });
  const adjusted = boundedTotal(total + cash.difference, opt);
  return {
    currency: opt.currency, ...metadata(opt), original_total: money(total, opt), total: money(adjusted, opt),
    rounding_difference: money(cash.difference, opt), shares,
    sums_match: shares.reduce((sum, share) => sum + BigInt(share.minor_units), 0n) === adjusted,
  };
}
