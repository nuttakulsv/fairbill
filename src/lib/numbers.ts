import { fail } from './validation.ts';

interface Context {
  locale: string;
  explicitLocale: boolean;
  warnings: string[];
}

const digits = new Map<string, string>();
for (const zero of [0x660, 0x6f0, 0x966, 0x9e6, 0xe50, 0xff10]) {
  for (let n = 0; n < 10; n++) digits.set(String.fromCharCode(zero + n), String(n));
}

const grouping = new Map<string, string>();
function groupSeparator(locale: string) {
  const saved = grouping.get(locale);
  if (saved !== undefined) return saved;
  const parts = new Intl.NumberFormat(locale).formatToParts(123456);
  const separator = parts.find(part => part.type === 'group')?.value ?? '';
  if (grouping.size >= 64) grouping.delete(grouping.keys().next().value!);
  grouping.set(locale, separator);
  return separator;
}

export function localizedAmount(value: string, field: string, context: Context): string {
  if (value.length > 64) fail('Decimal value is too long.', field);
  if (/^-?\d+$/.test(value)) return value;
  const text = value.replace(/[٠-٩۰-۹०-९০-৯๐-๙０-９]/g, c => digits.get(c)!)
    .replaceAll('，', ',').replaceAll('．', '.').replace(/[\u00a0\u202f]/g, ' ').replaceAll('’', "'");
  const sign = text.startsWith('-') ? '-' : '';
  const raw = text.slice(sign.length);
  const marks: string[] = raw.match(/[.,]/g) ?? [];
  let point = '';
  if (raw.includes('٫')) point = '٫';
  else if (marks.length === 1) {
    point = marks[0];
    if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(raw)) {
      const whole = text.replace(point, '');
      const decimal = text.replace(point, '.');
      const grouped = point === groupSeparator(context.explicitLocale ? context.locale : 'en');
      if (!context.explicitLocale) {
        context.warnings.push(field + ': ' + text + ' read as ' + (grouped ? whole : decimal) +
          '. The other reading is ' + (grouped ? decimal : whole) + '. Specify locale to disambiguate.');
      }
      return grouped ? whole : decimal;
    }
  } else if (marks.includes('.') && marks.includes(',')) point = marks.at(-1)!;

  const [integer, fraction, extra] = point ? raw.split(point) : [raw];
  if (extra !== undefined || (point && !/^\d+$/.test(fraction))) fail('Invalid decimal separator.', field);
  const separator = integer.match(/\D/)?.[0];
  let whole = integer;
  if (separator) {
    if (!" ,.'٬".includes(separator)) fail('Invalid numeric input.', field);
    const groups = integer.split(separator);
    const first = groups.shift()!;
    const last = groups.pop()!;
    const width = groups[0]?.length ?? 3;
    if (!/^[1-9]\d{0,2}$/.test(first) || !/^\d{3}$/.test(last) ||
        !(width === 3 || (width === 2 && first.length <= 2)) ||
        groups.some(group => group.length !== width || !/^\d+$/.test(group))) {
      fail('Invalid digit grouping.', field);
    }
    whole = first + groups.join('') + last;
  }
  return sign + whole + (point ? '.' + fraction : '');
}
