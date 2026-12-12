import { People } from './people.ts';
import { itemTax, lineTaxes, type TaxLine } from './line-tax.ts';
import { checkWork, MAX_ALLOCATIONS, MAX_MEMBERS, MAX_ROWS, MAX_TAX_ROWS, MAX_TAX_MEMBERS, MAX_TAX_ALLOCATIONS } from './limits.ts';
import { allocate, cashRound } from './allocation.ts';
import { charges, discountFor } from './charges.ts';
import { boundedTotal, COMMON, metadata, money, options, parseAmount, roundRatio, scalar, SCALE } from './money.ts';
import { choice, fail, invalid, keys, list, object, string } from './validation.ts';

export function itemized(input: Record<string, unknown>) {
  keys(input, [...COMMON, 'people', 'items', 'tax', 'tip', 'service_charge', 'discount', 'extras', 'round_up', 'increment', 'receipt_total', 'reconcile']);
  const opt = options(input);
  if (input.people === undefined) fail('Supply people.', 'people');
  const directory = new People(input.people);
  const people = [...directory.entries.keys()];
  const taxLines: TaxLine[] = [];
  checkWork(people.length, MAX_MEMBERS, 'people', 'people');
  let allocations = 0;
  const indices = new Map(people.map((person, i) => [person, i]));
  const extras = people.map(() => 0n);
  if (input.extras !== undefined) {
    list(input.extras, 'extras').forEach((entry, i) => {
      const extra = object(entry, `extras.${i}`);
      keys(extra, ['person', 'amount'], `extras.${i}`);
      const index = indices.get(directory.resolve(extra.person, `extras.${i}.person`));
      if (index === undefined) invalid('Choose a person in the bill.', `extras.${i}.person`);
      extras[index] += parseAmount(extra.amount, `extras.${i}.amount`, opt);
    });
  }
  const subtotals = [...extras];
  const itemRemainders = people.map(() => 0);
  const pools = new Map<string, { indices: number[]; remainder: bigint }>();
  const lines = list(input.items, 'items', 500);
  checkWork(lines.length, MAX_ROWS, 'items', 'items');
  const perItem = lines.some(line => line && typeof line === 'object' && 'tax' in line);
  if (perItem) {
    checkWork(lines.length, MAX_TAX_ROWS, 'items', 'items with per-item tax');
    checkWork(people.length, MAX_TAX_MEMBERS, 'people', 'people with per-item tax');
  }
  const items = lines.map((entry, i) => {
    const field = `items.${i}`;
    const item = object(entry, field);
    keys(item, ['name', 'price', 'qty', 'shared_by', 'discount', 'excluded', 'tax'], field);
    const name = string(item.name, `${field}.name`);
    const price = parseAmount(item.price, `${field}.price`, opt);
    const qty = item.qty === undefined ? SCALE : scalar(item.qty, `${field}.qty`, opt);
    if (qty === 0n) invalid('Quantity must be positive.', `${field}.qty`);
    const gross = boundedTotal(roundRatio(price * qty, SCALE), opt, `${field}.price`);
    const discount = discountFor(gross, item.discount, opt, `${field}.discount`);
    const total = gross - discount;
    const recipients = item.shared_by === 'all' ? people : directory.recipients(item.shared_by, `${field}.shared_by`);
    allocations += recipients.length;
    checkWork(allocations, perItem ? MAX_TAX_ALLOCATIONS : MAX_ALLOCATIONS, 'items', 'recipient entries');
    const selectedSet = new Set(recipients);
    if (item.excluded !== undefined) {
      for (const person of directory.recipients(item.excluded, `${field}.excluded`)) {
        if (!selectedSet.delete(person)) invalid('Exclude only people sharing this item.', `${field}.excluded`);
      }
    }
    const members = [...selectedSet].map(p => indices.get(p)!).sort((a, b) => a - b);
    if (!members.length) invalid('Each item needs at least one recipient.', `${field}.excluded`);
    const selected = members.map(index => directory.entries.get(people[index])!);
    taxLines.push({ total, members, tax: itemTax(item.tax, field + '.tax', opt) });
    if (opt.remainder === 'balanced') {
      // Pool only the indivisible units for the same recipients. Item order cannot change their totals.
      const key = members.join(',');
      const pool = pools.get(key) ?? { indices: members, remainder: 0n };
      const count = BigInt(members.length);
      const floor = total / count;
      for (const index of members) subtotals[index] += floor;
      pool.remainder += total % count;
      pools.set(key, pool);
    } else {
      const divided = allocate(total, members.map(() => 1n), opt);
      members.forEach((index, j) => {
        subtotals[index] += divided.amounts[j];
        if (divided.extras[j]) itemRemainders[index]++;
      });
    }
    return { name, gross: money(gross, opt), discount: money(discount, opt), quantity: Number(qty) / Number(SCALE), total: money(total, opt), shared_by: selected.map(p => p.person),
      ...(directory.hasIds ? { shared_by_ids: selected.map(p => p.id ?? null) } : {}) };
  });
  for (const pool of pools.values()) {
    const extras = allocate(pool.remainder, pool.indices.map(() => 1n), opt).amounts;
    pool.indices.forEach((index, i) => {
      subtotals[index] += extras[i];
      itemRemainders[index] += Number(extras[i]);
    });
  }
  const subtotal = boundedTotal(subtotals.reduce((a, b) => a + b, 0n), opt);
  const discount = discountFor(subtotal, input.discount, opt);
  const mixed = perItem ? lineTaxes(input, taxLines, extras, subtotal, discount, opt) : undefined;
  const bill = charges(subtotal - discount, input, opt, mixed);
  const { service, tax, included, tip, tipOn, total: billTotal } = bill;
  const discounts = mixed?.discounts ?? allocate(discount, subtotals, opt).amounts;
  const services = mixed && bill.order === 'before_tax' ? mixed.services : allocate(service, subtotals, opt).amounts;
  let taxes = mixed ? mixed.addedBy.map((v, i) => v + mixed.includedBy[i]) : allocate(tax, subtotals, opt).amounts;
  if (!mixed && included) {
    const taxable = subtotals.map((value, i) => value - discounts[i] + (bill.order === 'before_tax' ? services[i] : 0n));
    // Independent discount and tax ties can put tax on a fully discounted share.
    if (taxes.some((value, i) => value > taxable[i])) taxes = allocate(tax, taxable, opt).amounts;
  }
  const tips = allocate(tip, subtotals, opt).amounts;
  const totals = people.map((_, i) => subtotals[i] - discounts[i] + services[i] +
    (mixed ? mixed.addedBy[i] : included ? 0n : taxes[i]) + tips[i]);
  const reconcile = choice(input.reconcile, ['report', 'allocate'], 'reconcile', 'report');
  if (input.reconcile !== undefined && input.receipt_total === undefined) invalid('Reconciliation needs receipt_total.', 'receipt_total');
  const receipt = input.receipt_total === undefined ? undefined : parseAmount(input.receipt_total, 'receipt_total', opt);
  const difference = (receipt ?? billTotal) - billTotal;
  const adjustment = reconcile === 'allocate' ? difference : 0n;
  if (adjustment && billTotal === 0n) invalid('A zero bill has no proportions for allocation.', 'receipt_total', 'ZERO_WEIGHTS');
  const changes = adjustment ? allocate(adjustment < 0n ? -adjustment : adjustment, totals, opt).amounts
    .map(v => adjustment < 0n ? -v : v) : totals.map(() => 0n);
  const beforeCash = totals.map((v, i) => v + changes[i]);
  const cash = cashRound(beforeCash, opt);
  const target = billTotal + adjustment;
  return {
    currency: opt.currency, ...metadata(opt),
    items: mixed ? items.map((row, i) => ({ ...row, ...mixed.items[i] })) : items,
    ...(mixed ? { included_tax: money(mixed.included, opt), added_tax: money(mixed.added, opt) } : {}),
    ...(receipt === undefined ? {} : {
      reconcile, receipt_total: money(receipt, opt), calculated_total: money(billTotal, opt),
      receipt_difference: money(difference, opt), reconciliation_adjustment: money(adjustment, opt),
      unreconciled_difference: money(receipt - target, opt),
    }),
    tax_included: included, tip_on: tipOn,
    service_order: bill.order, round_up_adjustment: money(bill.increase, opt),
    subtotal: money(subtotal, opt), discount: money(discount, opt), service: money(service, opt), tax: money(tax, opt), tip: money(tip, opt),
    original_total: money(target, opt), total: money(cash.total, opt), rounding_difference: money(cash.difference, opt),
    people: people.map((person, i) => ({
      ...directory.entries.get(person)!,
      ...(receipt === undefined ? {} : { reconciliation_adjustment: money(changes[i], opt) }),
      ...(mixed ? { included_tax: money(mixed.includedBy[i], opt), added_tax: money(mixed.addedBy[i], opt) } : {}),
      extra: money(extras[i], opt),
      rounding: { item_extra_minor_units: itemRemainders[i], before_cash: money(beforeCash[i], opt), adjustment: money(cash.adjustments[i], opt) },
      subtotal: money(subtotals[i], opt), discount: money(discounts[i], opt),
      service: money(services[i], opt), tax: money(taxes[i], opt), tip: money(tips[i], opt), total: money(cash.amounts[i], opt), cash_adjustment: money(cash.adjustments[i], opt) })),
    sums_match: beforeCash.reduce((a, b) => a + b, 0n) === target && cash.amounts.reduce((a, b) => a + b, 0n) === cash.total,
  };
}
