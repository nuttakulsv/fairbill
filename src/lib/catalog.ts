import { precision } from './precision.ts';
import { CURRENCIES, metadata, money, options, parseAmount } from './money.ts';
import { choice, keys, localeFields } from './validation.ts';

export function currencies(input: Record<string, unknown>) {
  keys(input, ['locale', 'numbering_system', 'precision_mode']);
  const resolvedLocale = localeFields(input);
  const language = resolvedLocale.locale;
  const mode = choice(input.precision_mode, ['display', 'accounting'], 'precision_mode', 'display');
  const display = new Intl.DisplayNames(language, { type: 'currency' });
  const { baseName, numberingSystem } = new Intl.Locale(language);
  return {
    ...resolvedLocale, precision_mode: mode,
    currencies: CURRENCIES.map(code => {
      const meta = precision(code, mode);
      const digits = meta.minor_digits;
      const formatter = new Intl.NumberFormat(baseName, {
        numberingSystem,
        style: 'currency', currency: code, minimumFractionDigits: digits, maximumFractionDigits: digits,
      });
      return {
        code, name: display.of(code) ?? code, ...meta, minor_units: digits, cash_increment: null,
        sample: formatter.format(digits ? 1234.5 : 1234),
      };
    }),
  };
}

export function format(input: Record<string, unknown>) {
  keys(input, ['amount', 'currency', 'precision_mode', 'locale', 'numbering_system', 'decimal', 'round']);
  const opt = options(input);
  const amount = parseAmount(input.amount, 'amount', opt, true);
  return {
    currency: opt.currency, ...metadata(opt), precision_mode: opt.precisionMode,
    ...precision(opt.currency, opt.precisionMode), ...money(amount, opt),
  };
}
