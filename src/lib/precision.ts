// SIX, ISO 4217 List One, published 2026-09-17. Exclude codes without a numeric minor unit.
// https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
const groups = [
  [0, 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF'],
  [2, 'AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CNY COP COU CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD USN UYU UZS VED VES WST XAD XCD XCG YER ZAR ZMW ZWG'],
  [3, 'BHD IQD JOD KWD LYD OMR TND'],
  [4, 'CLF UYW'],
] as const;

const accounting = new Map<string, number>();
for (const [digits, codes] of groups) {
  for (const code of codes.split(' ')) accounting.set(code, digits);
}

const displays = new Map<string, number>();
export function precision(currency: string, mode: 'accounting' | 'display') {
  let display = displays.get(currency);
  if (display === undefined) {
    display = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits!;
    displays.set(currency, display);
  }
  const digits = accounting.get(currency) ?? null;
  return {
    display_digits: display, accounting_digits: digits,
    precision_source: mode === 'accounting' && digits !== null ? 'ISO 4217 (2026-09-17)' : 'Intl.NumberFormat',
    minor_digits: mode === 'accounting' ? digits ?? display : display,
  };
}
