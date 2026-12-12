import { checkWork, MAX_TIP_SHARES } from './limits.ts';
import { cashRound, splitResult } from './allocation.ts';
import { charges } from './charges.ts';
import { COMMON, decimalString, metadata, money, options, parseAmount, percentage, roundedPercent } from './money.ts';
import { choice, fail, invalid, integer, keys } from './validation.ts';

export function tip(input: Record<string, unknown>) {
  keys(input, [...COMMON, 'amount', 'percent', 'tip_amount', 'tip_on', 'people', 'round_up', 'increment',
    'detail', 'tax_rate', 'tax_mode', 'service_percent', 'service_order']);
  const opt = options(input);
  const amount = parseAmount(input.amount, 'amount', opt);
  const count = input.people === undefined ? 1 : integer(input.people, 'people', 1, 200);
  if (input.percent !== undefined && input.tip_amount !== undefined) invalid('Choose one tip type.', 'percent');
  if (input.percent === undefined && input.tip_amount === undefined) fail('Supply percent or tip_amount. Use percent=0 for no tip.', 'percent');
  if (input.percent !== undefined && typeof input.percent !== 'string') fail('Supply comma-separated percentages.', 'percent');
  const percents = input.percent?.split(',') ?? ['0'];
  if (percents.length > 20) invalid('Supply 1 to 20 percentages.', 'percent');
  const detail = choice(input.detail, ['full', 'summary'], 'detail', 'full');
  if (detail === 'full') checkWork(percents.length * count, MAX_TIP_SHARES, 'people', 'tip shares or use detail=summary');
  const mode = choice(input.tax_mode, ['included', 'added'], 'tax_mode', 'added');
  const order = choice(input.service_order, ['before_tax', 'after_tax'], 'service_order', 'before_tax');
  const on = choice(input.tip_on, ['pre_tax', 'post_tax'], 'tip_on', 'pre_tax');
  function summary(total: bigint) {
    const cash = cashRound([total], opt);
    return {
      currency: opt.currency, ...metadata(opt), original_total: money(total, opt), total: money(cash.total, opt),
      rounding_difference: money(cash.difference, opt), shares: [], sums_match: null,
    };
  }
  const people = Array.from({ length: count }, (_, j) => `Person ${j + 1}`);
  const rows = percents.map((v, i) => {
      const percent = percentage(v, `percent.${i}`, { ...opt, decimal: 'dot' });
      const exact = decimalString(percent, 6);
      const bill = charges(amount, {
        tax: { rate: input.tax_rate === undefined ? 0 : input.tax_rate, included: mode === 'included' },
        service_charge: { percent: input.service_percent === undefined ? 0 : input.service_percent, order },
        tip: input.tip_amount === undefined ? { percent: opt.decimal === 'comma' ? exact.replace('.', ',') : exact, on } : { amount: input.tip_amount, on },
        round_up: input.round_up, increment: input.increment,
      }, opt);
      const result = detail === 'full' ? splitResult(bill.total, people.map(() => 1n), people, opt) : summary(bill.total);
      return {
        percent: input.percent === undefined ? null : roundedPercent(percent),
        percent_exact: input.percent === undefined ? null : exact,
        tax: money(bill.tax, opt), tax_included: bill.included, service: money(bill.service, opt), service_order: order,
        tip_on: on, tip: money(bill.tip, opt), tip_before_round_up: money(bill.baseTip, opt), round_up_adjustment: money(bill.increase, opt),
        ...result,
      };
    });
  return { currency: opt.currency, ...metadata(opt), amount: money(amount, opt), options: rows };
}
