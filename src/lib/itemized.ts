import { allocate, cashRound } from './allocation.ts';
import { boundedTotal, COMMON, money, options, parseAmount, percentage, roundRatio, scalar, SCALE, type Options } from './money.ts';
import { choice, fail, keys, list, names, object, string } from './validation.ts';

function adjustment(value: unknown, field: string, rateKey: string, opt: Options, extras: string[] = []) {
  if (value === undefined) return undefined;
  const v = object(value, field);
  keys(v, [rateKey, 'amount', ...extras], field);
  if ((v[rateKey] === undefined) === (v.amount === undefined)) fail(`Supply exactly one of ${rateKey} or amount.`, field);
  return {
    value: v, rate: v[rateKey] === undefined ? undefined : percentage(v[rateKey], `${field}.${rateKey}`, opt),
    amount: v.amount === undefined ? undefined : parseAmount(v.amount, `${field}.amount`, opt),
  };
}

export function itemized(input: Record<string, unknown>) {
  keys(input, [...COMMON, 'people', 'items', 'tax', 'tip', 'service_charge', 'discount']);
  const opt = options(input);
  const people = names(input.people);
  const subtotals = people.map(() => 0n);
  const items = list(input.items, 'items', 500).map((entry, i) => {
    const field = `items.${i}`;
    const item = object(entry, field);
    keys(item, ['name', 'price', 'qty', 'shared_by'], field);
    const name = string(item.name, `${field}.name`);
    const price = parseAmount(item.price, `${field}.price`, opt);
    const qty = item.qty === undefined ? SCALE : scalar(item.qty, `${field}.qty`, opt);
    if (qty === 0n) fail('Quantity must be positive.', `${field}.qty`);
    const total = boundedTotal(roundRatio(price * qty, SCALE), opt, `${field}.price`);
    const recipients = item.shared_by === 'all' ? people : names(item.shared_by, `${field}.shared_by`);
    if (recipients.some(p => !people.includes(p))) fail('Every recipient must be in people.', `${field}.shared_by`);
    // Use global person order for all tie breaks, even when shared_by is reordered.
    const selected = people.filter(p => recipients.includes(p));
    const divided = allocate(total, selected.map(() => 1n), opt).amounts;
    selected.forEach((person, j) => { subtotals[people.indexOf(person)] += divided[j]; });
    return { name, quantity: Number(qty) / Number(SCALE), total: money(total, opt), shared_by: selected };
  });
  const subtotal = boundedTotal(subtotals.reduce((a, b) => a + b, 0n), opt);
  const discountSpec = adjustment(input.discount, 'discount', 'percent', opt);
  const discount = discountSpec?.amount ?? roundRatio(subtotal * (discountSpec?.rate ?? 0n), 100n * SCALE);
  if (discount > subtotal) fail('Discount cannot exceed subtotal.', 'discount', 'EXCESS_DISCOUNT', 422);
  const discounted = subtotal - discount;
  let service = 0n;
  if (input.service_charge !== undefined) {
    const spec = object(input.service_charge, 'service_charge');
    keys(spec, ['percent'], 'service_charge');
    service = roundRatio(discounted * percentage(spec.percent, 'service_charge.percent', opt), 100n * SCALE);
  }
  const base = boundedTotal(discounted + service, opt);
  const taxSpec = adjustment(input.tax, 'tax', 'rate', opt, ['included']);
  const included = taxSpec?.value.included ?? false;
  if (typeof included !== 'boolean') fail('Expected a boolean.', 'tax.included');
  const tax = taxSpec?.amount ?? roundRatio(base * (taxSpec?.rate ?? 0n), 100n * SCALE + (included ? taxSpec?.rate ?? 0n : 0n));
  if (included && tax > base) fail('Included tax cannot exceed the discounted subtotal plus service.', 'tax', 'EXCESS_TAX', 422);
  const preTax = included ? base - tax : base;
  const postTax = included ? base : base + tax;
  const tipSpec = adjustment(input.tip, 'tip', 'percent', opt, ['on']);
  const tipOn = choice(tipSpec?.value.on, ['pre_tax', 'post_tax'], 'tip.on', 'pre_tax');
  const tip = tipSpec?.amount ?? roundRatio((tipOn === 'pre_tax' ? preTax : postTax) * (tipSpec?.rate ?? 0n), 100n * SCALE);
  const billTotal = boundedTotal(postTax + tip, opt);
  const discounts = allocate(discount, subtotals, opt).amounts;
  const services = allocate(service, subtotals, opt).amounts;
  const taxes = allocate(tax, subtotals, opt).amounts;
  const tips = allocate(tip, subtotals, opt).amounts;
  const totals = people.map((_, i) => subtotals[i] - discounts[i] + services[i] + (included ? 0n : taxes[i]) + tips[i]);
  const cash = cashRound(totals, opt);
  return {
    currency: opt.currency, locale: opt.locale, items, tax_included: included, tip_on: tipOn,
    subtotal: money(subtotal, opt), discount: money(discount, opt), service: money(service, opt), tax: money(tax, opt), tip: money(tip, opt),
    original_total: money(billTotal, opt), total: money(cash.total, opt), rounding_difference: money(cash.difference, opt),
    people: people.map((person, i) => ({ person, subtotal: money(subtotals[i], opt), discount: money(discounts[i], opt),
      service: money(services[i], opt), tax: money(taxes[i], opt), tip: money(tips[i], opt), total: money(cash.amounts[i], opt), cash_adjustment: money(cash.adjustments[i], opt) })),
    sums_match: totals.reduce((a, b) => a + b, 0n) === billTotal && cash.amounts.reduce((a, b) => a + b, 0n) === cash.total,
  };
}
