export class InputError extends Error {
  code: string;
  field?: string;
  path?: string[];
  status: 400 | 413 | 415 | 422;
  constructor(message: string, field?: string, code = 'INVALID_INPUT', status: 400 | 413 | 415 | 422 = 400) {
    super(message);
    this.code = code;
    this.field = field;
    this.status = status;
  }
}

export function fail(message: string, field?: string, code?: string, status?: 400 | 413 | 415 | 422): never {
  throw new InputError(message, field, code, status);
}

export function invalid(message: string, field: string, code = 'INVALID_INPUT'): never {
  fail(message, field, code, 422);
}

export function errorBody(code: string, message: string, field: string | null = null, pointer: string | null = null) {
  return { error: { code, message, field, pointer, docs: 'https://fairbill.nuttakul-sv.workers.dev/#errors' } };
}

export function describeError(error: InputError, method: string, query: URLSearchParams) {
  const { code, message, field } = error;
  let pointer: string | null = null;
  if (field !== undefined && !['INVALID_JSON', 'BODY_TOO_LARGE'].includes(code)) {
    if (method === 'GET' || method === 'HEAD') {
      if (field !== 'body' || query.has(field)) {
        const aliases: Record<string, string> = { 'tax.rate': 'tax_rate', 'service_charge.percent': 'service_percent', 'tip.amount': 'tip_amount' };
        pointer = query.has(field) ? field : aliases[field] ?? field.split('.')[0];
      }
    } else if (method === 'POST' && !query.has(field)) {
      const path = error.path ?? (field === 'body' ? [] : field.split('.'));
      pointer = path.map(part => '/' + part.replaceAll('~', '~0').replaceAll('/', '~1')).join('');
    }
  }
  return errorBody(code, message, field, pointer);
}

export function object(value: unknown, field = 'body'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected a JSON object.', field);
  return value as Record<string, unknown>;
}

export function keys(value: Record<string, unknown>, allowed: readonly string[], field = ''): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      const error = new InputError('Unknown parameter.', field ? field + '.' + key : key);
      error.path = [...(field ? field.split('.') : []), key];
      throw error;
    }
  }
}

export function string(value: unknown, field: string, max = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    fail(`Expected nonempty text of at most ${max} characters without control characters.`, field);
  }
  return value.trim();
}

export function list(value: unknown, field: string, max = 200): unknown[] {
  if (!Array.isArray(value)) fail('Expected an array.', field);
  if (value.length === 0 || value.length > max) invalid(`Expected 1 to ${max} entries.`, field);
  return value;
}

export function integer(value: unknown, field: string, min: number, max: number): number {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value))) fail('Expected an integer.', field);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) invalid(`Expected an integer from ${min} to ${max}.`, field);
  return n;
}

export function flag(value: unknown, field: string): boolean {
  if (value === undefined || value === '0' || value === false) return false;
  if (value === '1' || value === true) return true;
  return fail('Expected 0 or 1 in queries, or a boolean in JSON.', field);
}

export function choice<T extends string>(value: unknown, options: readonly T[], field: string, fallback: T): T {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !options.includes(value as T)) fail(`Expected one of: ${options.join(', ')}.`, field);
  return value as T;
}

// Intl rejects private-use-only and grandfathered tags even when BCP 47 permits them.
function lookupCandidate(tag: string) {
  if (/^x(?:-[a-z0-9]{1,8})+$/i.test(tag)) return 'en';
  if (/^en-gb-oed$/i.test(tag)) return 'en-GB';
  if (/^(sgn-(be-fr|be-nl|ch-de)|i-(ami|bnn|default|enochian|hak|klingon|lux|mingo|navajo|pwn|tao|tay|tsu))$/i.test(tag)) return 'en';
  const prefix = /^(?:([a-z]{2,3})(?:-[a-z]{3}){1,3}|[a-z]{4})(?=-|$)/i.exec(tag);
  if (!prefix) return tag;
  Intl.getCanonicalLocales('und' + tag.slice(prefix[0].length));
  return prefix[1] ?? 'en';
}

const systems = new Set(Intl.supportedValuesOf('numberingSystem'));
export function localeFields(input: Record<string, unknown>) {
  const requested = input.locale === undefined ? 'en' : string(input.locale, 'locale');
  const system = input.numbering_system;
  if (system !== undefined && (typeof system !== 'string' || !systems.has(system))) {
    invalid('Choose a supported numbering system, such as latn or arab.', 'numbering_system');
  }
  let locale = 'en';
  let requestedSystem: string | undefined;
  try {
    if (requested !== 'en') {
      const [tag] = Intl.getCanonicalLocales(lookupCandidate(requested));
      requestedSystem = new Intl.Locale(tag).numberingSystem;
      const lookup = { localeMatcher: 'lookup' } as const;
      if (Intl.NumberFormat.supportedLocalesOf(tag, lookup).length) {
        locale = new Intl.NumberFormat(tag, lookup).resolvedOptions().locale;
      }
    }
    const digits = system ?? requestedSystem;
    if (digits && systems.has(digits)) locale = new Intl.Locale(locale, { numberingSystem: digits }).toString();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return fail('Expected a BCP 47 locale.', 'locale');
  }
  return { locale, ...(requested !== locale ? { locale_requested: requested } : {}) };
}
