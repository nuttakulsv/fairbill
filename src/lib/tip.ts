import { splitResult } from './allocation.ts';
import { boundedTotal, COMMON, decimalString, money, options, parseAmount, percentage, roundedPercent, roundRatio, SCALE } from './money.ts';
import { fail, flag, integer, keys } from './validation.ts';

export function tip(input: Record<string, unknown>) {
  keys(input, [...COMMON, 'amount', 'percent', 'people', 'round_up', 'increment']);
  const opt = options(input);
  const amount = parseAmount(input.amount, 'amount', opt);
  const count = input.people === undefined ? 1 : integer(input.people, 'people', 1, 200);
  if (typeof input.percent !== 'string') fail('Supply a comma-separated list of tip percentages.', 'percent');
  const percents = input.percent.split(',');
  if (!percents.length || percents.length > 20) fail('Supply 1 to 20 percentages.', 'percent');
  const roundUp = flag(input.round_up, 'round_up');
  if (input.increment !== undefined && !roundUp) fail('increment requires round_up=1.', 'increment');
  const increment = input.increment === undefined ? opt.factor : parseAmount(input.increment, 'increment', { ...opt, round: false });
  if (increment <= 0n || increment > 100n * opt.factor) fail('Increment must be positive and at most 100 major units.', 'increment');
  return {
    currency: opt.currency, locale: opt.locale, amount: money(amount, opt),
    options: percents.map((v, i) => {
      const percent = percentage(v, `percent.${i}`, { ...opt, decimal: 'dot' });
      const baseTip = roundRatio(amount * percent, 100n * SCALE);
      const unrounded = amount + baseTip;
      const total = boundedTotal(roundUp ? (unrounded + increment - 1n) / increment * increment : unrounded, opt);
      const result = splitResult(total, Array.from({ length: count }, () => 1n), Array.from({ length: count }, (_, j) => `Person ${j + 1}`), opt);
      return { percent: roundedPercent(percent), percent_exact: decimalString(percent, 6), tip: money(total - amount, opt), tip_before_round_up: money(baseTip, opt), round_up_adjustment: money(total - unrounded, opt), ...result };
    }),
  };
}
