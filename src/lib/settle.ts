import { allocate } from './allocation.ts';
import { boundedTotal, COMMON, money, options, parseAmount, scalar } from './money.ts';
import { fail, keys, list, names, object, string } from './validation.ts';

export function settle(input: Record<string, unknown>) {
  keys(input, [...COMMON.filter(k => k !== 'cash_increment'), 'people', 'payments', 'balances']);
  const opt = options(input);
  if ((input.payments === undefined) === (input.balances === undefined)) fail('Supply exactly one of payments or balances.', 'body');
  const net = new Map<string, bigint>();
  if (input.people !== undefined) names(input.people).forEach(p => net.set(p, 0n));
  const explicitPeople = input.people !== undefined;
  function addPerson(person: string) {
    if (!net.has(person)) {
      if (explicitPeople) fail('Every person must be in people.', 'people');
      if (net.size >= 200) fail('At most 200 people are allowed.', 'people');
      net.set(person, 0n);
    }
  }
  if (input.balances !== undefined) {
    const seen = new Set<string>();
    list(input.balances, 'balances').forEach((v, i) => {
      const field = `balances.${i}`;
      const entry = object(v, field);
      keys(entry, ['person', 'balance'], field);
      const person = string(entry.person, `${field}.person`);
      if (seen.has(person)) fail('Balance names must be unique.', `${field}.person`);
      seen.add(person);
      addPerson(person);
      net.set(person, parseAmount(entry.balance, `${field}.balance`, opt, true));
    });
    if ([...net.values()].reduce((a, b) => a + b, 0n) !== 0n) fail('Balances must sum to exactly zero after rounding.', 'balances', 'UNBALANCED', 422);
  } else {
    const payments = list(input.payments, 'payments', 500).map((v, i) => {
      const field = `payments.${i}`;
      const p = object(v, field);
      keys(p, ['payer', 'amount', 'for', 'weights'], field);
      const payer = string(p.payer, `${field}.payer`);
      addPerson(payer);
      const recipients: 'all' | string[] = p.for === 'all' ? 'all' : names(p.for, `${field}.for`);
      if (recipients !== 'all') recipients.forEach(addPerson);
      return { payer, amount: parseAmount(p.amount, `${field}.amount`, opt), recipients: recipients as 'all' | string[], weights: p.weights, field };
    });
    boundedTotal(payments.reduce((a, p) => a + p.amount, 0n), opt, 'payments');
    for (const p of payments) {
      const recipients = p.recipients === 'all' ? [...net.keys()] : p.recipients;
      const weights = p.weights === undefined ? recipients.map(() => 1n) : list(p.weights, `${p.field}.weights`).map((v, i) => scalar(v, `${p.field}.weights.${i}`, opt));
      if (weights.length !== recipients.length) fail('Weights must match recipient count.', `${p.field}.weights`);
      if (weights.every(w => w === 0n)) fail('At least one weight must be positive.', `${p.field}.weights`, 'ZERO_WEIGHTS', 422);
      const portions = allocate(p.amount, weights, opt).amounts;
      net.set(p.payer, net.get(p.payer)! + p.amount);
      recipients.forEach((person, i) => net.set(person, net.get(person)! - portions[i]));
    }
  }
  boundedTotal([...net.values()].reduce((a, b) => a + (b > 0n ? b : 0n), 0n), opt, 'balances');
  const people = [...net.keys()];
  const remaining = [...net.values()];
  const transfers: { from: string; to: string; amount: ReturnType<typeof money> }[] = [];
  while (true) {
    let creditor = -1, debtor = -1;
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i] > 0n && (creditor < 0 || remaining[i] > remaining[creditor])) creditor = i;
      if (remaining[i] < 0n && (debtor < 0 || remaining[i] < remaining[debtor])) debtor = i;
    }
    if (creditor < 0 || debtor < 0) break;
    const amount = remaining[creditor] < -remaining[debtor] ? remaining[creditor] : -remaining[debtor];
    transfers.push({ from: people[debtor], to: people[creditor], amount: money(amount, opt) });
    remaining[creditor] -= amount;
    remaining[debtor] += amount;
  }
  return {
    currency: opt.currency, locale: opt.locale, method: 'greedy_max_balance',
    note: 'Deterministic, near-minimal transfers; the fewest possible transfers are not guaranteed. Positive balances receive money; negative balances owe money.',
    balances: people.map(person => ({ person, ...money(net.get(person)!, opt) })), transfers, settled: remaining.every(v => v === 0n),
  };
}
