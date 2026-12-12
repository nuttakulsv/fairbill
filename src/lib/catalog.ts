import { CURRENCIES, money, options, parseAmount } from './money.ts';
import { keys, locale } from './validation.ts';

export function currencies(input: Record<string, unknown>) {
  keys(input, ['locale']);
  const language = locale(input.locale);
  const display = new Intl.DisplayNames(language, { type: 'currency' });
  return {
    locale: language,
    currencies: CURRENCIES.map(code => {
      const opt = options({ currency: code, locale: language });
      return { code, name: display.of(code) ?? code, minor_units: opt.digits, sample: money(1234n * opt.factor + (opt.factor > 1n ? opt.factor / 2n : 0n), opt).formatted };
    }),
  };
}

export function format(input: Record<string, unknown>) {
  keys(input, ['amount', 'currency', 'locale', 'decimal', 'round']);
  const opt = options(input);
  return { currency: opt.currency, locale: opt.locale, ...money(parseAmount(input.amount, 'amount', opt, true), opt) };
}
