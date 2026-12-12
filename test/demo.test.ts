import { expect, it } from 'vitest';
import app from '../src/index.ts';
import { demo } from '../src/demo.ts';
import { tags } from '../src/lib/locales.ts';

type ElementStub = {
  id: string; dataset: Record<string, string>; innerHTML: string; textContent: string;
  attributes: Record<string, string>; dir?: string; focused?: boolean;
  setAttribute(key:string,value:string): void; removeAttribute(key:string): void; focus(): void;
  replaceChildren: () => void; onclick?: () => void;
};
function calculator(search = '', allow = false, platformError = false) {
  const copies: string[] = [];
  const requests: string[] = [];
  const warnings: string[] = [];
  const elements = new Map<string, ElementStub>();
  function element(id: string) {
    if (!elements.has(id)) elements.set(id, {
      id, dataset: {}, innerHTML: '', textContent: '', attributes: {},
      setAttribute(key,value) { this.attributes[key] = value; }, removeAttribute(key) { delete this.attributes[key]; },
      focus() { this.focused = true; }, replaceChildren() { this.innerHTML = ''; },
    });
    return elements.get(id)!;
  }
  element('tags').textContent = JSON.stringify(tags);
  const tabs = ['equal','shares','items','tip','trip'].map(mode => {
    const button = element('tab-' + mode);
    button.dataset.mode = mode;
    return button;
  });
  const presets = Array.from({length:5}, (_,i) => {
    const button = element('preset-' + i);
    button.dataset.preset = String(i);
    return button;
  });
  element('share').dataset.copy = 'link';
  element('field-total').dataset.key = 'total';
  const document = {
    getElementById: element,
    querySelectorAll: (selector: string) => selector === '[role=tab]' ? tabs : selector === '[data-preset]' ? presets : selector === '[data-copy]' ? [element('share')] : selector === '[data-key]' ? [element('field-total')] : [],
  };
  let url = new URL('https://example.org/' + search);
  const history = { replaceState: (_data: unknown, _title: string, next: URL) => { url = next; } };
  // Run the shipped inline script with local HTTP requests and just the DOM surfaces the form uses.
  const start = new Function('document','location','history','navigator','fetch','window','setTimeout',demo + '\nreturn {calculate,render,change,shareURL,sync};');
  const controls: { calculate(focus?:boolean): Promise<void>; render():void; shareURL():string; sync():void; change(key:string,value:string):void } =
    start(document, url, history, {
      language:'fr-FR', clipboard: { writeText: async (value: string) => { copies.push(value); } },
    }, (path: string, init: RequestInit) => {
      requests.push(path);
      if (platformError) return new Response('<html>Unavailable</html>', { status: 503 });
      return app.request(path,init);
    }, { confirm(message: string) { warnings.push(message); return allow; } }, () => {});
  return { tabs,presets,element,controls,url:()=>url,copies,requests,warnings };
}

it('renders nonempty option lists for every mode, including alternate split and tip controls', async () => {
  const ui = calculator();
  const keys = new Set<string>();
  function inspect() {
    const fields = ui.element('fields').innerHTML;
    for (const [,key,options] of fields.matchAll(/<select [^>]*data-key="([^"]+)">([\s\S]*?)<\/select>/g)) {
      keys.add(key);
      const count = (options.match(/<option /g) ?? []).length;
      expect(count,key).toBeGreaterThan(0);
      if (key==='locale') expect(count).toBe(tags.length);
      if (key.endsWith('currency')) expect(count).toBe(Intl.supportedValuesOf('currency').length);
    }
  }
  for (const tab of ui.tabs) {
    tab.onclick!();
    inspect();
    if(tab.dataset.mode==='shares') {
      ui.controls.change('split','fixed');
      ui.controls.render();
      inspect();
    }
    if(tab.dataset.mode==='tip') {
      ui.controls.change('tipType','percent');
      ui.controls.render();
      inspect();
    }
    await ui.controls.calculate();
    expect(ui.element('answer').innerHTML,tab.id).toContain('<tfoot>');
  }
  expect([...keys]).toEqual(expect.arrayContaining(['currency','locale','cash','split','taxMode','order','tipType','base','increment','prefer','payments.0.payer','payments.0.currency']));
});

it('runs all five presets and restores the same requests and results from their share URLs', async () => {
  const ui = calculator();
  for (const button of ui.presets) {
    button.onclick!();
    await ui.controls.calculate();
    expect(ui.element('answer').innerHTML).toContain('<tfoot>');
    expect(ui.url().search).toBe('');
    const shared = new URL(ui.controls.shareURL());
    expect(shared.search).toBe('');
    const reopened = calculator(shared.hash);
    expect(reopened.url().hash).toBe('');
    await reopened.controls.calculate();
    expect(reopened.element('json').textContent).toBe(ui.element('json').textContent);
    expect(reopened.element('curl').textContent).toBe(ui.element('curl').textContent);
    expect((await app.request(ui.url())).status).toBe(200);
  }
});

it('escapes names in markup and copied shell commands', async () => {
  const ui = calculator();
  ui.tabs[2].onclick!();
  ui.controls.change('people.0.name',"O'Neil <img>");
  ui.controls.render();
  await ui.controls.calculate();
  expect(ui.element('fields').innerHTML).not.toContain('<img>');
  expect(ui.element('answer').innerHTML).toContain("O'Neil &lt;img&gt;");
  expect(ui.element('curl').textContent).toContain("O'\\''Neil");
});

it('keeps edits private, asks before copying and restores only on explicit calculation', async () => {
  for (const allow of [false, true]) {
    const ui = calculator('', allow);
    ui.controls.change('people.0.name', 'PrivateName');
    ui.controls.change('items.0.name', 'OtherTab');
    ui.controls.change('total', '47.21');
    ui.controls.sync();
    await ui.controls.calculate();
    expect(ui.url().href).toBe('https://example.org/');
    expect(ui.requests.join('')).not.toContain('PrivateName');
    expect(ui.copies).toEqual([]);
    await ui.element('share').onclick!();
    expect(ui.warnings[0]).toContain('Anyone with the link');
    if (!allow) {
      expect(ui.copies).toEqual([]);
      continue;
    }
    const link = new URL(ui.copies[0]);
    expect(link.search).toBe('');
    const state = new URLSearchParams(link.hash.slice(1)).get('bill')!;
    expect(state).toContain('PrivateName');
    expect(state).toContain('47.21');
    expect(state).not.toContain('OtherTab');
    for (const suffix of [link.hash, '?state=' + encodeURIComponent(state)]) {
      const restored = calculator(suffix);
      expect(restored.url().href).toBe('https://example.org/');
      expect(restored.requests).toEqual([]);
      await restored.controls.calculate();
      expect(restored.requests).toHaveLength(1);
    }
  }
});

it('handles a non-JSON hosting failure without exposing the response body', async () => {
  const ui = calculator('', false, true);
  await ui.controls.calculate();
  expect(ui.element('status').textContent).toContain('HTTP 503');
  expect(ui.element('status').textContent).not.toContain('<html>');
});

it('declines to copy a link that exceeds the sharing budget', async () => {
  const ui = calculator('', true);
  ui.controls.change('people.0.name', 'a'.repeat(12000));
  await ui.element('share').onclick!();
  expect(ui.element('link-note').textContent).toContain('12,000');
  expect(ui.copies).toEqual([]);
});

it('provides landmarks, labelled navigation, keyboard focus, small-screen reflow and reduced motion', async () => {
  const html = await (await app.request('/')).text();
  for (const token of ['<header>', '<nav aria-label=', 'href="#main"', '<main id="main"', '<aside aria-label=',
    '<footer>', 'id="errors"', 'role="status" aria-live="polite"', 'aria-describedby="status"', ':focus-visible',
    'prefers-reduced-motion:reduce', 'min-height:24px', 'overflow-wrap:anywhere', 'table-layout:fixed',
    'ArrowLeft', 'ArrowRight', 'Home:0', 'End:tabs.length-1']) expect(html).toContain(token);
  expect(html).not.toContain('min-width:420px');
  const ui = calculator();
  ui.tabs[2].onclick!();
  const markup = ui.element('fields').innerHTML;
  expect(markup).toContain('aria-label="Remove item 1"');
  for (const [, id] of markup.matchAll(/<select id="([^"]+)"/g)) expect(markup).toContain('<label for="'+id+'">');
  expect(markup).toContain('<label><bdi dir="auto">');
  expect(markup).toContain('aria-label="Filter Locale"');
});

it('announces errors, links them to the invalid control, and clears stale errors', async () => {
  const ui = calculator();
  ui.controls.change('total','invalid');
  await ui.controls.calculate(true);
  const field = ui.element('field-total');
  expect(field.attributes).toMatchObject({'aria-describedby':'status','aria-invalid':'true'});
  expect(field.focused).toBe(true);
  expect(ui.element('status').textContent).toContain('total');
  ui.controls.change('total','1');
  ui.controls.sync();
  expect(field.attributes).toEqual({});
});

it.each(['ar-EG','fa-IR','he-IL','ur-PK'])('isolates names and money and switches result direction for %s', async locale => {
  const ui = calculator();
  ui.controls.change('locale',locale);
  ui.controls.change('people.0.name','علي USD');
  await ui.controls.calculate();
  const answer = ui.element('answer');
  expect(answer.dir).toBe('rtl');
  expect(answer.innerHTML).toContain('<bdi>علي USD</bdi>');
  expect(answer.innerHTML).toMatch(/<td><bdi>.+?<\/bdi><\/td>/);
  ui.controls.change('locale','en');
  await ui.controls.calculate();
  expect(answer.dir).toBe('ltr');
});

it('submits and shares per-item tax and receipt choices with stable IDs', async () => {
  const ui = calculator();
  ui.tabs[2].onclick!();
  for (const [key,value] of Object.entries({taxMode:'per_item','items.0.tax':'10','items.0.taxMode':'included',
    'people.0.id':'one','people.1.id':'two','people.1.name':'Ann',receipt:'50',reconcile:'allocate'})) ui.controls.change(key,value);
  ui.controls.render();
  expect(ui.element('fields').innerHTML).toContain('data-key="items.0.taxMode"');
  expect(ui.element('fields').innerHTML).toContain('Ann (two)');
  await ui.controls.calculate();
  expect(ui.element('answer').innerHTML).toContain('Receipt difference');
  const restored = calculator(new URL(ui.controls.shareURL()).hash);
  await restored.controls.calculate();
  expect(restored.element('json').textContent).toEqual(ui.element('json').textContent);
});
