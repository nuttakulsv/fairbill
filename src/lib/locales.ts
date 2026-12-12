import { keys, localeFields } from './validation.ts';

export const tags = `
en en-US en-GB en-CA en-AU en-NZ en-IE en-ZA en-IN en-SG en-PH en-HK en-NG en-KE en-GH en-UG en-TZ en-ZM en-ZW en-MT en-JM en-TT en-BS en-BB en-BZ en-FJ en-PG en-WS en-MU en-PK en-MY en-AE en-BW en-NA en-RW en-SC
fr-FR fr-CA fr-BE fr-CH fr-LU fr-MA fr-DZ fr-TN fr-CI fr-SN fr-CM fr-CD fr-MG fr-HT fr-GP fr-RE fr-PF fr-NC fr-BF fr-BJ fr-ML fr-NE fr-TG
es-ES es-MX es-AR es-BO es-CL es-CO es-CR es-CU es-DO es-EC es-GT es-HN es-NI es-PA es-PE es-PR es-PY es-SV es-US es-UY es-VE es-GQ
de-DE de-CH de-AT de-LU it-IT it-CH pt-BR pt-PT pt-AO pt-MZ nl-NL nl-BE nl-SR
ar-EG ar-SA ar-AE ar-BH ar-KW ar-QA ar-OM ar-JO ar-LB ar-IQ ar-MA ar-TN ar-DZ ar-SD ar-YE ar-EG-u-nu-arab
fa-IR fa-IR-u-nu-arabext hi-IN hi-IN-u-nu-deva bn-BD bn-IN bn-BD-u-nu-beng th-TH th-TH-u-nu-thai
ja-JP ko-KR zh-CN zh-TW zh-HK zh-SG vi-VN id-ID ms-MY fil-PH ta-IN ta-LK ur-PK ne-NP he-IL tr-TR
sv-SE da-DK nb-NO fi-FI is-IS pl-PL cs-CZ sk-SK hu-HU ro-RO bg-BG uk-UA ru-RU el-GR hr-HR sl-SI sr-RS et-EE lv-LV lt-LT ca-ES
sw-KE sw-TZ af-ZA zu-ZA am-ET
`.trim().split(/\s+/);

const native = new Map<string, Intl.DisplayNames>();
const english = new Intl.DisplayNames('en', { type: 'language' });
const entries = tags.map(tag => {
  const { baseName, language } = new Intl.Locale(tag);
  if (!native.has(language)) native.set(language, new Intl.DisplayNames(language, { type: 'language' }));
  return {
    tag, baseName, english_name: english.of(baseName) ?? tag,
    native_name: native.get(language)!.of(baseName) ?? tag,
  };
});

const samples = new Map<string, { numbering_system: string; sample: string }[]>();
function examples(system?: string) {
  const key = system ?? '';
  const found = samples.get(key);
  if (found) return found;
  const rows = tags.map(tag => {
    const number = new Intl.NumberFormat(tag, { numberingSystem: system });
    return { numbering_system: number.resolvedOptions().numberingSystem, sample: number.format(1234567.89) };
  });
  if (samples.size >= 8) samples.delete(samples.keys().next().value!);
  samples.set(key, rows);
  return rows;
}

export function locales(input: Record<string, unknown>) {
  keys(input, ['locale', 'numbering_system']);
  const resolvedLocale = localeFields(input);
  const language = resolvedLocale.locale;
  const numbers = examples(new Intl.Locale(language).numberingSystem);
  const display = new Intl.DisplayNames(language, { type: 'language' });
  return {
    ...resolvedLocale,
    locales: entries.map(({ baseName, ...entry }, i) => ({
      ...entry, name: display.of(baseName) ?? entry.tag, ...numbers[i],
    })),
  };
}
