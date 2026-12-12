import type { Person } from './people.ts';
import { money, type Options } from './money.ts';

const sentences: Record<string, string> = {
  en: 'F pays T M', fr: 'F verse M à T', es: 'F paga M a T', de: 'F zahlt M an T',
  pt: 'F paga M a T', it: 'F paga M a T', nl: 'F betaalt M aan T', ar: 'يدفع F مبلغ M إلى T',
  fa: 'F مبلغ M به T پرداخت می‌کند', hi: 'F से T को M का भुगतान', bn: 'F থেকে T-কে M প্রদান',
  th: 'F จ่าย M ให้ T', ja: 'F は T に M を支払います', ko: 'F 님이 T 님에게 M 지급',
  zh: 'F 向 T 支付 M', vi: 'F trả M cho T', id: 'F membayar M kepada T', ms: 'F membayar M kepada T',
  fil: 'Si F ay magbabayad ng M kay T', ta: 'F என்பவர் T என்பவருக்கு M செலுத்துகிறார்',
  ur: 'F کی طرف سے T کو M کی ادائیگی', ne: 'F बाट T लाई M भुक्तानी', he: 'F משלם ל־T סכום של M',
  tr: 'F, T için M öder', sv: 'F betalar M till T', da: 'F betaler M til T', nb: 'F betaler M til T',
  fi: 'F maksaa summan M vastaanottajalle T', is: 'F greiðir M til T', pl: 'F płaci M na rzecz T',
  cs: 'F zaplatí M příjemci T', sk: 'F zaplatí M príjemcovi T', hu: 'F fizet M összeget T részére',
  ro: 'F plătește M către T', bg: 'F плаща M на T', uk: 'F сплачує M на користь T',
  ru: 'F переводит M получателю T', el: 'F πληρώνει M στον παραλήπτη T', hr: 'F plaća M osobi T',
  sl: 'F plača M osebi T', sr: 'F плаћа M особи T', et: 'F maksab summa M saajale T',
  lv: 'F maksā M saņēmējam T', lt: 'F moka M gavėjui T', ca: 'F paga M a T',
  sw: 'F anamlipa T kiasi cha M', af: 'F betaal M aan T', zu: 'F ukhokhela T imali engu-M',
  am: 'F ለT M ይከፍላል',
};

function sentence(from: string, to: string, formatted: string, language: string) {
  const template = sentences[language] ?? sentences.en;
  return template.replace(/[FTM]/g, key => key === 'F' ? from : key === 'T' ? to : formatted);
}

// A plan with k disjoint zero-sum groups needs n − k transfers. Maximize the
// number of zero-sum prefixes over all orders, remembering the best final index.
function groups(indices: number[], net: bigint[]): number[][] {
  const size = 1 << indices.length;
  const sums = Array<bigint>(size).fill(0n);
  const score = new Uint8Array(size);
  const last = new Uint8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const bit = mask & -mask;
    sums[mask] = sums[mask ^ bit] + net[indices[31 - Math.clz32(bit)]];
    for (let bits = mask; bits; bits &= bits - 1) {
      const b = bits & -bits;
      if (b === bit || score[mask ^ b] > score[mask]) {
        score[mask] = score[mask ^ b];
        last[mask] = 31 - Math.clz32(b);
      }
    }
    if (sums[mask] === 0n) score[mask]++;
  }
  const result: number[][] = [];
  for (let mask = size - 1; mask; mask ^= 1 << last[mask]) {
    if (sums[mask] === 0n) result.push([]);
    result[result.length - 1].push(indices[last[mask]]);
  }
  return result;
}

export function plan(people: Person[], balances: bigint[], opt: Options, fee: bigint, fewest: boolean) {
  const language = new Intl.Locale(opt.locale).language;
  const remaining = [...balances];
  const transfers = [];
  let active = people.map((_, i) => i).filter(i => remaining[i] !== 0n);
  const sets: number[][] = [];
  if (fewest) {
    // Exact opposite pairs can always be separated without increasing the count.
    for (const i of active) {
      if (!active.includes(i)) continue;
      const j = active.find(k => remaining[k] === -remaining[i]);
      if (j === undefined) continue;
      sets.push([i, j]);
      active = active.filter(k => k !== i && k !== j);
    }
  }
  const exact = fewest && active.length <= 14;
  if (exact) sets.push(...groups(active, remaining));
  else sets.push(active);
  for (const set of sets) {
    set.sort((a, b) => a - b);
    while (true) {
      let creditor = -1, debtor = -1;
      for (const i of set) {
        if (remaining[i] > 0n && (creditor < 0 || remaining[i] > remaining[creditor])) creditor = i;
        if (remaining[i] < 0n && (debtor < 0 || remaining[i] < remaining[debtor])) debtor = i;
      }
      if (creditor < 0 || debtor < 0) break;
      const units = remaining[creditor] < -remaining[debtor] ? remaining[creditor] : -remaining[debtor];
      const from = people[debtor], to = people[creditor], amount = money(units, opt);
      const label = (p: Person) => p.id ? p.person + ' (' + p.id + ')' : p.person;
      transfers.push({
        from: from.person, to: to.person, ...(from.id ? { from_id: from.id } : {}), ...(to.id ? { to_id: to.id } : {}),
        amount, fee: money(fee, opt), sentence: sentence(label(from), label(to), amount.formatted, language),
      });
      remaining[creditor] -= units;
      remaining[debtor] += units;
    }
  }
  return { transfers, exact, settled: remaining.every(v => v === 0n) };
}
