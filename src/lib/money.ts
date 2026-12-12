import { choice, fail, flag, locale, string } from './validation.ts';

export const CURRENCIES = Intl.supportedValuesOf('currency');
export const COMMON = ['currency', 'locale', 'decimal', 'round', 'remainder', 'seed', 'cash_increment'] as const;
export const SCALE = 1_000_000n;
export interface Options {
  currency: string;
  locale: string;
  digits: number;
  factor: bigint;
  decimal: 'dot' | 'comma';
  round: boolean;
  remainder: 'first' | 'last' | 'random';
  seed?: string;
  cash?: bigint;
}
export interface Money { amount: number; minor_units: string; formatted: string }
const formatters = new WeakMap<Options, Intl.NumberFormat>();

export function options(input: Record<string, unknown>): Options {
  const currency = input.currency === undefined ? 'USD' : string(input.currency, 'currency', 3);
  if (!CURRENCIES.includes(currency)) fail('Expected a supported uppercase ISO 4217 currency code.', 'currency');
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits!;
  const result: Options = {
    currency, digits, factor: 10n ** BigInt(digits), locale: locale(input.locale),
    decimal: choice(input.decimal, ['dot', 'comma'], 'decimal', 'dot'),
    round: flag(input.round, 'round'), remainder: choice(input.remainder, ['first', 'last', 'random'], 'remainder', 'first'),
  };
  if (input.seed !== undefined) result.seed = string(input.seed, 'seed', 128);
  if (result.remainder === 'random' && result.seed === undefined) fail('A seed is required for random remainder order.', 'seed');
  if (input.cash_increment !== undefined) {
    result.cash = parseAmount(input.cash_increment, 'cash_increment', { ...result, round: false });
    if (result.cash <= 0n || result.cash > 100n * result.factor) fail('Cash increment must be positive and at most 100 major units.', 'cash_increment');
  }
  return result;
}

export function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('Invalid denominator.');
  const sign = numerator < 0n ? -1n : 1n;
  const n = numerator * sign;
  return sign * ((n + denominator / 2n) / denominator);
}

function decimalParts(value: unknown, field: string, decimal: 'dot' | 'comma', signed: boolean): [boolean, string, string] {
  if ((typeof value !== 'string' && typeof value !== 'number') || (typeof value === 'number' && !Number.isFinite(value))) fail('Expected a decimal amount.', field);
  const text = String(value);
  if (text.length > 64) fail('Decimal value is too long.', field);
  const normalized = decimal === 'comma' && typeof value === 'string' ? text.replace(',', '.') : text;
  if (!new RegExp(`^${signed ? '-?' : ''}\\d+(?:\\.\\d+)?$`).test(normalized)) fail(`Expected a ${signed ? '' : 'nonnegative '}decimal without grouping or exponent notation.`, field);
  const negative = normalized.startsWith('-');
  const [whole, fraction = ''] = (negative ? normalized.slice(1) : normalized).split('.');
  // In comma mode a literal dot in a string is rejected, while JSON numbers keep their standard syntax.
  if (decimal === 'comma' && typeof value === 'string' && text.includes('.')) fail('Use a comma as the decimal separator.', field);
  return [negative, whole, fraction];
}

export function parseAmount(value: unknown, field: string, opt: Options, signed = false): bigint {
  const [negative, whole, fraction] = decimalParts(value, field, opt.decimal, signed);
  if (fraction.length > opt.digits && !opt.round) fail(`This currency allows at most ${opt.digits} decimal places; use round=1 to round.`, field, 'EXCESS_PRECISION', 422);
  let units = BigInt(whole) * opt.factor + BigInt((fraction.slice(0, opt.digits) + '0'.repeat(opt.digits)).slice(0, opt.digits) || '0');
  if (fraction.length > opt.digits && Number(fraction[opt.digits]) >= 5) units++;
  if (BigInt(whole) > 1_000_000_000_000n || (BigInt(whole) === 1_000_000_000_000n && /[1-9]/.test(fraction))) fail('Amount exceeds 1000000000000 major units.', field, 'LIMIT_EXCEEDED', 422);
  return negative ? -units : units;
}

export function scalar(value: unknown, field: string, opt: Options, max = 1_000_000n): bigint {
  const [, whole, fraction] = decimalParts(value, field, opt.decimal, false);
  if (fraction.length > 6) fail('Use at most six decimal places.', field);
  const n = BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, '0'));
  if (n > max * SCALE) fail(`Value must be at most ${max}.`, field);
  return n;
}

export function percentage(value: unknown, field: string, opt: Options): bigint {
  return scalar(value, field, opt, 100n);
}

export function boundedTotal(value: bigint, opt: Options, field = 'total'): bigint {
  if (value < 0n || value > 1_000_000_000_000n * opt.factor) fail('Total must be between 0 and 1000000000000 major units.', field, 'LIMIT_EXCEEDED', 422);
  return value;
}

export function decimalString(units: bigint, digits: number): string {
  const sign = units < 0n ? '-' : '';
  const s = (units < 0n ? -units : units).toString().padStart(digits + 1, '0');
  return sign + (digits ? `${s.slice(0, -digits)}.${s.slice(-digits)}` : s);
}

export function money(units: bigint, opt: Options): Money {
  const decimal = decimalString(units, opt.digits);
  let formatter = formatters.get(opt);
  if (!formatter) {
    formatter = new Intl.NumberFormat(opt.locale, { style: 'currency', currency: opt.currency });
    formatters.set(opt, formatter);
  }
  // Pass the exact decimal to Intl rather than rounding it through a binary number first.
  const formatted = (formatter.format as (value: string | number | bigint) => string)(decimal);
  return { amount: Number(decimal), minor_units: units.toString(), formatted };
}

export function roundedPercent(value: bigint): number { return Number(roundRatio(value, 10_000n)) / 100; }
