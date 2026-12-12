export class InputError extends Error {
  code: string;
  field?: string;
  status: 400 | 413 | 422;
  constructor(message: string, field?: string, code = 'INVALID_INPUT', status: 400 | 413 | 422 = 400) {
    super(message);
    this.code = code;
    this.field = field;
    this.status = status;
  }
}

export function fail(message: string, field?: string, code?: string, status?: 400 | 413 | 422): never {
  throw new InputError(message, field, code, status);
}

export function object(value: unknown, field = 'body'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected a JSON object.', field);
  return value as Record<string, unknown>;
}

export function keys(value: Record<string, unknown>, allowed: readonly string[], field = ''): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fail('Unknown parameter.', field ? `${field}.${key}` : key);
  }
}

export function string(value: unknown, field: string, max = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    fail(`Expected nonempty text of at most ${max} characters without control characters.`, field);
  }
  return value.trim();
}

export function list(value: unknown, field: string, max = 200): unknown[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) fail(`Expected 1 to ${max} entries.`, field);
  return value;
}

export function names(value: unknown, field = 'people'): string[] {
  const result = list(value, field).map((v, i) => string(v, `${field}.${i}`));
  if (new Set(result).size !== result.length) fail('Names must be unique.', field);
  return result;
}

export function integer(value: unknown, field: string, min: number, max: number): number {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value))) fail('Expected an integer.', field);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) fail(`Expected an integer from ${min} to ${max}.`, field);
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

export function locale(value: unknown): string {
  if (value === undefined) return 'en';
  const candidate = string(value, 'locale', 100);
  try {
    const [canonical] = Intl.getCanonicalLocales(candidate);
    if (!canonical) fail('Expected a BCP 47 locale.', 'locale');
    return canonical;
  } catch {
    return fail('Expected a BCP 47 locale.', 'locale');
  }
}
