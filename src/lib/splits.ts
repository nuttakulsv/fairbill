import { splitResult } from './allocation.ts';
import { COMMON, options, parseAmount, scalar, percentage, SCALE } from './money.ts';
import { fail, integer, keys, names } from './validation.ts';

function csv(value: unknown, field: string): string[] {
  if (typeof value !== 'string') fail('Expected a comma-separated list.', field);
  const entries = value.split(',');
  if (entries.length > 200 || entries.some(v => !v.trim())) fail('Expected 1 to 200 nonempty entries.', field);
  return entries.map(v => v.trim());
}

export function split(input: Record<string, unknown>, mode: 'equal' | 'shares' | 'percent') {
  keys(input, [...COMMON, 'total', 'names', ...(mode === 'equal' ? ['people'] : mode === 'shares' ? ['weights'] : ['percents'])]);
  const opt = options(input);
  const total = parseAmount(input.total, 'total', opt);
  let weights: bigint[];
  if (mode === 'equal') weights = Array.from({ length: integer(input.people, 'people', 1, 200) }, () => 1n);
  else {
    const field = mode === 'shares' ? 'weights' : 'percents';
    // Commas separate lists; scalar list entries always use a decimal point.
    weights = csv(input[field], field).map((v, i) => mode === 'shares' ? scalar(v, `${field}.${i}`, { ...opt, decimal: 'dot' }) : percentage(v, `${field}.${i}`, { ...opt, decimal: 'dot' }));
    const sum = weights.reduce((a, b) => a + b, 0n);
    if (sum === 0n) fail('At least one weight must be positive.', field, 'ZERO_WEIGHTS', 422);
    if (mode === 'percent' && (sum < 100n * SCALE - 1n || sum > 100n * SCALE + 1n)) fail('Percentages must sum to 100 within 0.000001 percentage point.', 'percents', 'PERCENT_SUM', 422);
  }
  const people = input.names === undefined ? weights.map((_, i) => `Person ${i + 1}`) : names(csv(input.names, 'names'), 'names');
  if (people.length !== weights.length) fail('Names must have the same length as the split.', 'names');
  return splitResult(total, weights, people, opt);
}
