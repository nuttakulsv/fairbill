import { boundedTotal, parseAmount, percentage, roundRatio, SCALE, type Options } from './money.ts';
import { choice, fail, invalid, flag, keys, object } from './validation.ts';

const hundred = 100n * SCALE;

function adjustment(value: unknown, field: string, rateKey: string, opt: Options, extras: string[] = []) {
  if (value === undefined) return undefined;
  const v = object(value, field);
  keys(v, [rateKey, 'amount', ...extras], field);
  if (v[rateKey] !== undefined && v.amount !== undefined) invalid("Choose a rate or a fixed amount.", field);
  if (v[rateKey] === undefined && v.amount === undefined) fail(`Supply exactly one of ${rateKey} or amount.`, field);
  return {
    value: v, rate: v[rateKey] === undefined ? 0n : percentage(v[rateKey], `${field}.${rateKey}`, opt),
    amount: v.amount === undefined ? undefined : parseAmount(v.amount, `${field}.amount`, opt),
  };
}

export function discountFor(base: bigint, value: unknown, opt: Options, field = 'discount') {
  const spec = adjustment(value, field, 'percent', opt);
  const discount = spec?.amount ?? roundRatio(base * (spec?.rate ?? 0n), hundred);
  if (discount > base) fail('Discount cannot exceed subtotal.', field, 'EXCESS_DISCOUNT', 422);
  return discount;
}

export function serviceTerms(base: bigint, input: Record<string, unknown>, opt: Options) {
  const serviceSpec = input.service_charge === undefined ? undefined : object(input.service_charge, 'service_charge');
  if (serviceSpec) keys(serviceSpec, ['percent', 'order'], 'service_charge');
  const serviceRate = serviceSpec ? percentage(serviceSpec.percent, 'service_charge.percent', opt) : 0n;
  const order = choice(serviceSpec?.order, ['before_tax', 'after_tax'], 'service_charge.order', 'before_tax');
  const before = order === 'before_tax' ? roundRatio(base * serviceRate, hundred) : 0n;
  return { order, serviceRate, before };
}

export function charges(base: bigint, input: Record<string, unknown>, opt: Options,
  lines?: { allIncluded: boolean; included: bigint; added: bigint; terms: ReturnType<typeof serviceTerms> }) {
  const { before, order, serviceRate } = lines?.terms ?? serviceTerms(base, input, opt);
  const taxable = boundedTotal(base + before, opt);
  const taxSpec = adjustment(input.tax, 'tax', 'rate', opt, ['included']);
  const included = lines ? lines.allIncluded : taxSpec?.value.included === undefined ? false : taxSpec.value.included;
  if (typeof included !== 'boolean') fail('Expected a boolean.', 'tax.included');
  const rate = taxSpec?.rate ?? 0n;
  const tax = lines ? lines.included + lines.added : taxSpec?.amount ?? roundRatio(taxable * rate, hundred + (included ? rate : 0n));
  if (included && tax > taxable) fail('Included tax cannot exceed its base.', 'tax', 'EXCESS_TAX', 422);
  const taxed = taxable + (lines ? lines.added : included ? 0n : tax);
  const after = order === 'after_tax' ? roundRatio(taxed * serviceRate, hundred) : 0n;
  const postTax = taxed + after;
  const tipSpec = adjustment(input.tip, 'tip', 'percent', opt, ['on']);
  const tipOn = choice(tipSpec?.value.on, ['pre_tax', 'post_tax'], 'tip.on', 'pre_tax');
  const tipBase = tipOn === 'pre_tax' ? postTax - tax : postTax;
  const baseTip = tipSpec?.amount ?? roundRatio(tipBase * (tipSpec?.rate ?? 0n), hundred);
  const up = flag(input.round_up, 'round_up');
  if (input.increment !== undefined && !up) invalid('Increment requires round_up.', 'increment');
  const step = input.increment === undefined ? opt.factor : parseAmount(input.increment, 'increment', { ...opt, round: false });
  if (step <= 0n || step > 100n * opt.factor) invalid('Increment must be positive and at most 100 major units.', 'increment');
  if (up && opt.cash && step % opt.cash !== 0n) {
    fail('The round-up increment must be a multiple of the cash increment.', 'increment', 'INCOMPATIBLE_INCREMENTS', 422);
  }
  const raw = postTax + baseTip;
  const total = boundedTotal(up ? (raw + step - 1n) / step * step : raw, opt);
  return { total, order, included, tax, service: before + after, tipOn, baseTip, tip: total - postTax, increase: total - raw };
}
