import { allocate } from './allocation.ts';
import { serviceTerms } from './charges.ts';
import { money, percentage, roundRatio, SCALE, type Options } from './money.ts';
import { fail, invalid, keys, object } from './validation.ts';

export interface TaxLine {
  members: number[];
  total: bigint;
  tax?: { rate: bigint; included: boolean };
}

export function itemTax(value: unknown, field: string, opt: Options) {
  if (value === undefined) return;
  const spec = object(value, field);
  keys(spec, ['rate', 'included'], field);
  if (spec.included !== undefined && typeof spec.included !== 'boolean') fail('Expected a boolean.', field + '.included');
  return { rate: percentage(spec.rate, field + '.rate', opt), included: spec.included === true };
}

export function lineTaxes(input: Record<string, unknown>, lines: TaxLine[], extras: bigint[],
  subtotal: bigint, discount: bigint, opt: Options) {
  if (input.tax !== undefined) invalid('Choose bill tax or per-item rates, not both.', 'tax');
  const terms = serviceTerms(subtotal - discount, input, opt);
  const weights = lines.map(row => row.total).concat(extras);
  const reductions = allocate(discount, weights, opt).amounts;
  const fees = allocate(terms.before, weights.map((w, i) => w - reductions[i]), opt).amounts;
  const discounts = reductions.slice(lines.length);
  const services = fees.slice(lines.length);
  const includedBy = extras.map(() => 0n);
  const addedBy = extras.map(() => 0n);
  let included = 0n, added = 0n;
  const groups = new Map<string, { members: number[]; amount: bigint; discount: bigint; service: bigint; included: bigint; added: bigint }>();
  const items = lines.map(({ tax, total, members }, i) => {
    const base = total - reductions[i] + fees[i];
    const amount = tax ? roundRatio(base * tax.rate, 100n * SCALE + (tax.included ? tax.rate : 0n)) : 0n;
    const key = opt.remainder === 'balanced' ? members.join(',') : String(i);
    const group = groups.get(key) ?? { members, amount: 0n, discount: 0n, service: 0n, included: 0n, added: 0n };
    group.amount += total;
    group.discount += reductions[i];
    group.service += fees[i];
    if (tax?.included) { included += amount; group.included += amount; }
    else { added += amount; group.added += amount; }
    groups.set(key, group);
    return { tax: money(amount, opt), tax_included: tax?.included ?? false, taxable: money(base, opt) };
  });

  // Match the item splitter's pools. Tax must stay with the people who shared the taxable lines.
  for (const group of groups.values()) {
    const shares = allocate(group.amount, group.members.map(() => 1n), opt).amounts;
    const cuts = allocate(group.discount, shares, opt).amounts;
    const net = shares.map((share, i) => share - cuts[i]);
    const before = allocate(group.service, net, opt).amounts;
    const taxable = net.map((share, i) => share + before[i]);
    const inside = allocate(group.included, taxable, opt).amounts;
    const outside = allocate(group.added, taxable, opt).amounts;
    group.members.forEach((index, j) => {
      discounts[index] += cuts[j];
      services[index] += before[j];
      includedBy[index] += inside[j];
      addedBy[index] += outside[j];
    });
  }
  const allIncluded = lines.every(line => !line.tax || line.tax.included);
  return { allIncluded, terms, discounts, services, includedBy, addedBy, included, added, items };
}
