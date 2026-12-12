import { localizedAmount } from './numbers.ts';
import { precision } from './precision.ts';
import { choice, fail, flag, invalid, localeFields, string } from './validation.ts';

export const CURRENCIES = Intl.supportedValuesOf('currency');
export const COMMON = ['currency', 'precision_mode', 'locale', 'numbering_system', 'decimal', 'round', 'remainder', 'seed', 'cash_increment'] as const;
export const SCALE = 1_000_000n;
export interface Options {
  currency: string;
  locale: string;
  locale_requested?: string;
  explicitLocale: boolean;
  localized: boolean;
  warnings: string[];
  digits: number;
  precisionMode: 'accounting' | 'display';
  factor: bigint;
  decimal: 'dot' | 'comma';
  round: boolean;
  remainder: 'first' | 'last' | 'random' | 'balanced';
  seed?: string;
  cash?: bigint;
}
export interface Money { amount: number; minor_units: string; formatted: string }
const formatters = new WeakMap<Options, { format: Intl.NumberFormat; values: Map<bigint, Money> }>();

export function metadata(opt: Options) {
  return {
    locale: opt.locale,
    ...(opt.locale_requested ? { locale_requested: opt.locale_requested } : {}),
    ...(opt.warnings.length ? { warnings: opt.warnings } : {}),
  };
}

export function options(input: Record<string, unknown>, currencyField = 'currency'): Options {
  const currency = input[currencyField] === undefined ? 'USD' : string(input[currencyField], currencyField, 3);
  if (!CURRENCIES.includes(currency)) invalid('Expected a supported uppercase ISO 4217 currency code.', currencyField);
  const precisionMode = choice(input.precision_mode, ['display', 'accounting'], 'precision_mode', 'display');
  const digits = precision(currency, precisionMode).minor_digits;
  const result: Options = {
    currency, digits, precisionMode, factor: 10n ** BigInt(digits), ...localeFields(input),
    explicitLocale: input.locale !== undefined, localized: input.decimal === undefined, warnings: [],
    decimal: choice(input.decimal, ['dot', 'comma'], 'decimal', 'dot'),
    round: flag(input.round, 'round'), remainder: choice(input.remainder, ['first', 'last', 'random', 'balanced'], 'remainder', 'first'),
  };
  if (input.seed !== undefined) result.seed = string(input.seed, 'seed', 128);
  if (result.remainder === 'random' && result.seed === undefined) invalid('A seed is required for random remainder order.', 'seed');
  if (input.cash_increment !== undefined) {
    result.cash = parseAmount(input.cash_increment, 'cash_increment', { ...result, round: false });
    if (result.cash <= 0n || result.cash > 100n * result.factor) invalid('Cash increment must be positive and at most 100 major units.', 'cash_increment');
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
  if (!signed && /^-\d+(?:\.\d+)?$/.test(normalized)) invalid('Expected a nonnegative amount.', field);
  if (!new RegExp(`^${signed ? '-?' : ''}\\d+(?:\\.\\d+)?$`).test(normalized)) fail(`Expected a ${signed ? '' : 'nonnegative '}decimal without grouping or exponent notation.`, field);
  const negative = normalized.startsWith('-');
  const [whole, fraction = ''] = (negative ? normalized.slice(1) : normalized).split('.');
  // In comma mode a literal dot in a string is rejected, while JSON numbers keep their standard syntax.
  if (decimal === 'comma' && typeof value === 'string' && text.includes('.')) fail('Use a comma as the decimal separator.', field);
  return [negative, whole, fraction];
}

export function parseAmount(value: unknown, field: string, opt: Options, signed = false): bigint {
  return amountParts(value, field, opt, signed).units;
}

export function amountParts(value: unknown, field: string, opt: Options, signed = false) {
  const parsed = opt.localized && typeof value === 'string' ? localizedAmount(value, field, opt) : value;
  const [negative, whole, fraction] = decimalParts(parsed, field, opt.decimal, signed);
  if (fraction.length > opt.digits && !opt.round) fail(`This currency allows at most ${opt.digits} decimal places; use round=1 to round.`, field, 'EXCESS_PRECISION', 422);
  let units = BigInt(whole) * opt.factor + BigInt((fraction.slice(0, opt.digits) + '0'.repeat(opt.digits)).slice(0, opt.digits) || '0');
  const tail = fraction.slice(opt.digits);
  const scale = tail ? 10n ** BigInt(tail.length) : 1n;
  const discarded = tail ? BigInt(tail) : 0n;
  const up = discarded * 2n >= scale;
  if (up) units++;
  if (BigInt(whole) > 1_000_000_000_000n || (BigInt(whole) === 1_000_000_000_000n && /[1-9]/.test(fraction))) fail('Amount exceeds 1000000000000 major units.', field, 'LIMIT_EXCEEDED', 422);
  const residual = discarded - (up ? scale : 0n);
  return { units: negative ? -units : units, residual: negative ? -residual : residual, scale };
}

export function scalar(value: unknown, field: string, opt: Options, max = 1_000_000n): bigint {
  const [, whole, fraction] = decimalParts(value, field, opt.decimal, false);
  if (fraction.length > 6) invalid('Use at most six decimal places.', field);
  const n = BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, '0'));
  if (n > max * SCALE) invalid(`Value must be at most ${max}.`, field);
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
  let cache = formatters.get(opt);
  if (!cache) {
    const format = new Intl.NumberFormat(opt.locale, {
      style: 'currency', currency: opt.currency,
      minimumFractionDigits: opt.digits, maximumFractionDigits: opt.digits,
    });
    cache = { format, values: new Map() };
    formatters.set(opt, cache);
  }
  const cached = cache.values.get(units);
  if (cached) return cached;
  const decimal = decimalString(units, opt.digits);
  // Pass the exact decimal to Intl rather than rounding it through a binary number first.
  const formatted = (cache.format.format as (value: string) => string)(decimal);
  const result = { amount: Number(decimal), minor_units: units.toString(), formatted };
  cache.values.set(units, result);
  return result;
}

export function roundedPercent(value: bigint): number { return Number(roundRatio(value, 10_000n)) / 100; }
