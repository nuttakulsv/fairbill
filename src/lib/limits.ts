import { fail } from './validation.ts';

export const MAX_ROWS = 128;
export const MAX_MEMBERS = 100;
export const MAX_ALLOCATIONS = 1024;
export const MAX_TAX_ROWS = 64;
export const MAX_TAX_MEMBERS = 64;
export const MAX_TAX_ALLOCATIONS = 512;
export const MAX_TIP_SHARES = 400;
export const MAX_CURRENCIES = 8;

export function checkWork(count: number, max: number, field: string, unit: string) {
  if (count > max) fail(`Use at most ${max} ${unit} per request. Reduce the group or split the input.`, field, 'WORK_LIMIT_EXCEEDED', 422);
}

export const limits = 'Up to 200 people for simple splits, tips and direct balances. Itemized bills and payment trips allow 100 people, 128 rows and 1,024 recipient entries before exclusions. Each “all” counts the full group. Bills with per-item rates allow 64 people, 64 rows and 512 recipient entries. Payments and output together allow 8 currencies. Detailed tips allow 400 shares across options. URLs are limited to 16,384 bytes and bodies to 102,400 bytes.';
