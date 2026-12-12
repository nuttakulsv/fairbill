import { People } from './people.ts';
import { checkWork, MAX_ALLOCATIONS, MAX_MEMBERS, MAX_ROWS, MAX_CURRENCIES } from './limits.ts';
import { allocate } from './allocation.ts';
import { amountParts, boundedTotal, COMMON, metadata, money, options, parseAmount, roundRatio, scalar, SCALE, CURRENCIES, type Options } from './money.ts';
import { plan } from './transfers.ts';
import { choice, fail, InputError, keys, list, invalid, object, string } from './validation.ts';

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

function fraction(n: bigint, d: bigint) {
  if (n % d === 0n) return String(n / d);
  const divisor = gcd(n < 0n ? -n : n, d);
  return String(n / divisor) + '/' + String(d / divisor);
}

function conversion(parsed: ReturnType<typeof amountParts>, source: Options, output: Options, from: bigint, to: bigint) {
  const original = parsed.units;
  // Keep the base leg exact. Only the output minor units are rounded.
  const denominator = source.factor * from;
  const numerator = original * to * output.factor;
  const amount = roundRatio(numerator, denominator);
  return {
    amount, fx: {
      source_residual_minor: fraction(parsed.residual, parsed.scale),
      source_digits: source.digits, output_digits: output.digits,
      source_rate: Number(from) / Number(SCALE), output_rate: Number(to) / Number(SCALE),
      base_amount_exact: fraction(original * SCALE, denominator),
      output_minor_exact: fraction(numerator, denominator),
      rounded_minor: String(amount), residual_minor: fraction(numerator - amount * denominator, denominator),
      rounding: 'half_away_from_zero',
    },
  };
}

export function settle(input: Record<string, unknown>) {
  keys(input, [...COMMON.filter(k => k !== 'cash_increment'), 'people', 'payments', 'balances',
    'base', 'rates', 'output_currency', 'fee_per_transfer', 'prefer']);
  const defaults = options(input);
  const opt = input.output_currency === undefined ? defaults : options(input, 'output_currency');
  const prefer = choice(input.prefer, ['fewest', 'largest_creditor'], 'prefer', 'largest_creditor');
  const fee = input.fee_per_transfer === undefined ? 0n : parseAmount(input.fee_per_transfer, 'fee_per_transfer', opt);
  const base = input.base === undefined ? opt.currency : string(input.base, 'base', 3);
  if (!CURRENCIES.includes(base)) invalid('Choose a supported base currency.', 'base');
  const rates = new Map([[base, SCALE]]);
  const used = new Map([[base, 1]]);
  if (input.rates !== undefined) {
    for (const [code, value] of Object.entries(object(input.rates, 'rates'))) {
      if (!CURRENCIES.includes(code)) {
        const error = new InputError('Unknown rate currency.', 'rates.' + code, 'INVALID_INPUT', 422);
        error.path = ['rates', code];
        throw error;
      }
      const rate = scalar(value, 'rates.' + code, opt);
      if (!rate || (code === base && rate !== SCALE)) invalid('Rates must be positive. The base rate is 1.', 'rates.' + code);
      rates.set(code, rate);
    }
  }
  function rateFor(code: string) {
    const rate = rates.get(code);
    if (!rate) fail('Provide the number of ' + code + ' per ' + base + '.', 'rates.' + code, 'MISSING_RATE', 422);
    used.set(code, Number(rate) / Number(SCALE));
    return rate;
  }
  const converted: { currency: string; fx?: ReturnType<typeof conversion>['fx']; original: ReturnType<typeof money>; amount: ReturnType<typeof money> }[] = [];
  if (input.payments !== undefined && input.balances !== undefined) invalid('Choose payments or balances.', 'balances');
  if (input.payments === undefined && input.balances === undefined) fail('Supply exactly one of payments or balances.', 'body');
  const net = new Map<string, bigint>();
  const directory = new People(input.people);
  for (const key of directory.entries.keys()) net.set(key, 0n);
  function addPerson(key: string) {
    if (!net.has(key)) net.set(key, 0n);
  }
  if (input.balances !== undefined) {
    if (input.base !== undefined || input.rates !== undefined) invalid('Rates apply only to payments. Send balances in the output currency.', 'rates');
    const seen = new Set<string>();
    list(input.balances, 'balances').forEach((v, i) => {
      const field = `balances.${i}`;
      const entry = object(v, field);
      keys(entry, ['person', 'id', 'balance'], field);
      const person = directory.balance(entry, field);
      if (seen.has(person)) invalid('Balance names must be unique.', `${field}.person`);
      seen.add(person);
      addPerson(person);
      net.set(person, parseAmount(entry.balance, `${field}.balance`, opt, true));
    });
    if ([...net.values()].reduce((a, b) => a + b, 0n) !== 0n) fail('Balances must sum to exactly zero after rounding.', 'balances', 'UNBALANCED', 422);
  } else {
    const currencyOptions = new Map([[opt.currency, opt]]);
    const rows = list(input.payments, 'payments', 500);
    checkWork(rows.length, MAX_ROWS, 'payments', 'payments');
    let allocations = 0;
    const payments = rows.map((v, i) => {
      const field = `payments.${i}`;
      const p = object(v, field);
      keys(p, ['payer', 'amount', 'for', 'weights', 'currency'], field);
      const payer = directory.resolve(p.payer, `${field}.payer`);
      addPerson(payer);
      const recipients: 'all' | string[] = p.for === 'all' ? 'all' : directory.recipients(p.for, `${field}.for`);
      if (recipients !== 'all') {
        allocations += recipients.length;
        checkWork(allocations, MAX_ALLOCATIONS, 'payments', 'recipient entries');
        recipients.forEach(addPerson);
      }
      checkWork(net.size, MAX_MEMBERS, 'people', 'people');
      const code = p.currency === undefined ? (input.currency === undefined ? opt.currency : defaults.currency) : string(p.currency, field + '.currency', 3);
      if (!CURRENCIES.includes(code)) invalid('Unknown payment currency.', field + '.currency');
      if (!currencyOptions.has(code)) {
        checkWork(currencyOptions.size + 1, MAX_CURRENCIES, 'payments', 'currencies including output');
        currencyOptions.set(code, { ...options({ ...input, currency: code }), warnings: opt.warnings });
      }
      const source = currencyOptions.get(code)!;
      const parsed = amountParts(p.amount, field + '.amount', source);
      const original = parsed.units;
      const cross = code === opt.currency ? undefined : conversion(parsed, source, opt, rateFor(code), rateFor(opt.currency));
      const amount = boundedTotal(cross?.amount ?? original, opt, field + '.amount');
      converted.push({ currency: code, original: money(original, source), amount: money(amount, opt),
        ...(cross ? { fx: cross.fx } : {}) });
      return { payer, amount, recipients: recipients as 'all' | string[], weights: p.weights, field };
    });
    boundedTotal(payments.reduce((a, p) => a + p.amount, 0n), opt, 'payments');
    allocations += payments.filter(p => p.recipients === 'all').length * net.size;
    checkWork(allocations, MAX_ALLOCATIONS, 'payments', 'recipient entries');
    const members = [...net.keys()];
    const indices = new Map(members.map((person, i) => [person, i]));
    const pools = new Map<string, { recipients: string[]; weights: bigint[]; amount: bigint }>();
    function debit(amount: bigint, recipients: string[], weights: bigint[]) {
      const portions = allocate(amount, weights, opt).amounts;
      recipients.forEach((person, i) => net.set(person, net.get(person)! - portions[i]));
    }
    for (const p of payments) {
      const recipients = p.recipients === 'all' ? members : p.recipients;
      const weights = p.weights === undefined ? recipients.map(() => 1n) : list(p.weights, `${p.field}.weights`).map((v, i) => scalar(v, `${p.field}.weights.${i}`, opt));
      if (weights.length !== recipients.length) invalid('Weights must match recipient count.', `${p.field}.weights`);
      if (weights.every(w => w === 0n)) fail('At least one weight must be positive.', `${p.field}.weights`, 'ZERO_WEIGHTS', 422);
      net.set(p.payer, net.get(p.payer)! + p.amount);
      if (opt.remainder !== 'balanced') {
        debit(p.amount, recipients, weights);
        continue;
      }
      // Normalize ratios so 1:2 and 2:4 share a pool even if the recipients are reordered.
      const divisor = weights.reduce((a, b) => gcd(a, b), 0n);
      const entries = recipients.map((person, i) => ({ index: indices.get(person)!, weight: weights[i] / divisor }))
        .filter(entry => entry.weight > 0n).sort((a, b) => a.index - b.index);
      const key = entries.map(e => e.index + ':' + e.weight).join(',');
      const pool = pools.get(key);
      if (pool) pool.amount += p.amount;
      else pools.set(key, { recipients: entries.map(e => members[e.index]), weights: entries.map(e => e.weight), amount: p.amount });
    }
    for (const pool of pools.values()) debit(pool.amount, pool.recipients, pool.weights);
  }
  boundedTotal([...net.values()].reduce((a, b) => a + (b > 0n ? b : 0n), 0n), opt, 'balances');
  const people = [...net.keys()];
  const { transfers, exact, settled } = plan(people.map(key => directory.entries.get(key)!), [...net.values()], opt, fee, prefer === 'fewest');
  const fees = boundedTotal(fee * BigInt(transfers.length), opt, 'fee_per_transfer');
  return {
    currency: opt.currency, ...metadata(opt), prefer, method: exact ? 'minimum_transfers' : 'greedy_max_balance',
    note: exact ? 'Minimum transfer count. Fees are paid separately by senders.' :
      'Deterministic, near-minimal transfers. The fewest possible transfers are not guaranteed. Fees are paid separately by senders.',
    base, ...(input.rates === undefined ? {} : { rates_supplied: input.rates }), rates_used: Object.fromEntries(used), converted_payments: converted,
    fee_per_transfer: money(fee, opt), total_fees: money(fees, opt),
    balances: people.map(person => ({ ...directory.entries.get(person)!, ...money(net.get(person)!, opt) })), transfers, settled,
  };
}
