import { limits } from './lib/limits.ts';
import { privacy } from './policy.ts';
import { demo } from './demo.ts';
import { tags } from './lib/locales.ts';
import { health } from './openapi.ts';
import { reference } from './reference.ts';

const tagline = 'Split a bill between friends so everyone pays the right amount and the total still adds up.';
const repo = 'https://github.com/nuttakulsv/fairbill';
const mark = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#4338ca"/><path d="M12 10h17v5H17v4h9v5h-9v7h-5z" fill="white"/><circle cx="28" cy="29" r="2.4" fill="white"/></svg>';
const modes = { equal: 'Split equally', shares: 'By shares / percent', items: 'Item by item', tip: 'Tip & tax', trip: 'Settle up a trip' };
const presets = ['Dinner in New York (sales tax + 18% tip)', 'Ramen in Tokyo (JPY, no decimals)', 'Paris café (VAT included, service compris)', 'Bangkok trip with THB and USD payments', 'Kuwait 3-decimal currency'];

let html: string;
export function page() {
  return html ??= `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FairBill · Bill splitter and free API</title>
<meta name="description" content="${tagline}"><meta name="theme-color" content="#4338ca">
<meta property="og:title" content="FairBill · Bill splitter and free API"><meta property="og:description" content="${tagline}">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(mark)}">
<style>
:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--ink:#181b30;--muted:#555d74;--line:#dfe2ec;--edge:#747b91;--accent:#4338ca;--tint:#eeedff;--button:#4338ca;--soft:#f8f9fd}
@media(prefers-color-scheme:dark){:root{--bg:#10111b;--card:#1a1c29;--ink:#f5f5ff;--muted:#b6bdd3;--line:#393c51;--edge:#727a96;--accent:#b9b6ff;--tint:#2b2955;--soft:#202232;--button:#5046cf}}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,sans-serif;overflow-wrap:anywhere}
header,footer{background:var(--card);border-block:1px solid var(--line)}
.wrap{max-width:1144px;padding:0 24px;margin:auto}
header .wrap,footer .wrap,.between,nav,.brand,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:16px}
header .wrap,footer .wrap,.between,.actions{justify-content:space-between}
header .wrap{min-height:80px;padding-block:16px}
.brand{font-size:24px;font-weight:750;letter-spacing:-.9px;gap:8px}
.brand svg{width:40px;height:40px}
.version{font-size:12px;font-weight:650;letter-spacing:0;color:var(--accent);background:var(--tint);padding:4px 8px;border-radius:8px}
a{color:var(--accent);text-underline-offset:4px;display:inline-block;min-height:24px}
.skip{position:absolute;inset-inline-start:8px;top:-100px;z-index:2;padding:12px;background:var(--card)}
.skip:focus{top:8px}
[aria-invalid=true]{outline:2px dashed var(--accent);outline-offset:2px}
[aria-invalid=true]:focus-visible{outline:3px solid var(--accent)}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important;animation:none!important}}
nav a{color:var(--muted);text-decoration:none;font-weight:550;font-size:14px}
nav a:hover,a:hover{text-decoration:underline}
h1,h2,h3,h4,p{margin:0}
h1{font-size:clamp(32px,4vw,48px);letter-spacing:-.05em;line-height:1.14}
h2{font-size:28px;letter-spacing:-.035em;line-height:1.3}
h3{font-size:17px;letter-spacing:-.02em}
h4{margin:24px 0 8px}
p,li{color:var(--muted)}
.intro{padding:40px 0 24px}
.intro p{margin-top:8px}
.card,.endpoint{background:var(--card);border:1px solid var(--line);border-radius:16px}
.tool{box-shadow:0 8px 32px #1e244009}
button,input,select{font:inherit;border:1px solid var(--edge);background:var(--card);color:var(--ink);border-radius:8px;padding:8px 12px;min-height:44px;max-width:100%}
input,select{display:block;width:100%;font-size:16px;font-weight:450}
input::placeholder{color:var(--muted);opacity:1}
input[type=search]{min-height:32px;font-size:14px;padding-block:4px;background:var(--soft);border-color:var(--edge)}
button,summary{cursor:pointer}
button{font-size:14px;font-weight:600;border-color:var(--line)}
button:hover{border-color:var(--accent);color:var(--accent);background:var(--tint)}
button:disabled{opacity:.6;cursor:default}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.tabs{display:flex;flex-wrap:wrap;gap:8px;padding:8px;border-bottom:1px solid var(--line)}
.tabs button{flex:1 1 auto;min-height:48px;border-color:transparent;color:var(--muted);font-size:15px}
.tabs button[aria-selected=true]{background:var(--tint);color:var(--accent);font-weight:700}
.workspace{display:grid;grid-template-columns:1.25fr 1fr;align-items:start}
form,aside{padding:32px}
form{border-right:1px solid var(--line)}
#fields,form,.field,label,.row{display:grid;gap:16px}
#fields>h3{margin-top:8px}
label,.field{gap:8px;font-size:14px;font-weight:600;align-content:start}
.fields,.people{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.settings{padding-bottom:24px;border-bottom:1px solid var(--line)}
.people{grid-template-columns:repeat(auto-fit,minmax(min(128px,100%),1fr));gap:8px}
.people>div{position:relative}
.people input{padding-right:36px}
.people button{position:absolute;bottom:4px;right:4px;padding:0;width:28px;min-height:36px;border:none;color:var(--muted);font-size:20px;background:transparent}
.small{min-height:36px;color:var(--accent);padding:4px 12px}
.row{background:var(--soft);border-radius:12px;padding:16px;border:1px solid var(--line)}
.checks{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px 16px}
legend{font-size:14px;font-weight:600;padding:0;margin-bottom:8px}
.checks label{display:flex;align-items:center;cursor:pointer}
input[type=checkbox]{width:24px;min-width:24px;min-height:24px;accent-color:var(--button)}
.primary{border:none;color:white;background:var(--button);font-size:16px;min-height:48px;flex:1}
.primary:hover{color:white;background:#372cb7}
#link-note,#fields p,aside p,footer,.smallprint{font-size:14px}
#status{font-size:15px;color:var(--muted);font-weight:600}
.figure{letter-spacing:-.045em;color:var(--accent);font-size:clamp(32px,4vw,48px);line-height:1.25;font-weight:720;margin:8px 0;font-variant-numeric:tabular-nums}
aside table{font-variant-numeric:tabular-nums;margin-top:16px}
.scroll,pre{overflow:auto}
table{border-collapse:collapse;width:100%;font-size:14px;text-align:start}
td,th{padding:12px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-weight:600;color:var(--muted)}
aside td,aside th{vertical-align:middle;padding:12px 0}
aside td:last-child,aside th:last-child{font-weight:650;text-align:end}
tfoot th,tfoot td{border:0;font-size:17px;color:var(--ink)}
.avatar{display:inline-grid;place-items:center;margin-inline-end:8px;background:var(--tint);color:var(--accent);border-radius:50%;width:32px;height:32px;font-weight:650}
.verified{color:var(--accent);font-weight:600}
.notice{padding:12px 16px;background:var(--soft);margin-top:12px;border-inline-start:3px solid var(--accent)}
dl{display:grid;gap:4px;font-size:14px}
dl div{display:flex;justify-content:space-between}
dd{margin:0}
#response{margin-top:24px;padding-top:16px;border-top:1px solid var(--line)}
summary{font-weight:600;min-height:32px}
#response .between{margin-top:16px}
pre,code{font:13px/1.6 ui-monospace,monospace}
pre{direction:ltr;text-align:left;overflow-wrap:anywhere;margin:8px 0;padding:16px;max-height:360px;background:var(--soft);white-space:pre-wrap;border:1px solid var(--line);border-radius:8px}
section{margin:40px 0}
section>p,.notes p{margin:8px 0 16px}
.presets{display:flex;flex-wrap:wrap;gap:8px}
.presets button{text-align:start;padding:12px 16px}
.endpoint{border-radius:12px;margin-top:8px}
.endpoint summary{padding:16px}
.endpoint summary span{margin-left:24px;font-weight:450;color:var(--muted);font-size:14px}
.method{color:var(--accent);font-size:12px;display:inline-block;width:48px}
.endpoint summary code{font-weight:650;font-size:15px}
.inside{padding:0 24px 24px}
.inside table{margin-top:16px}
.inside th{background:var(--soft)}
.notes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-bottom:40px}
.notes section{padding:24px;margin:0}
.notes p{font-size:15px;margin-bottom:0}
footer .wrap{padding-block:32px}
footer a{margin-left:8px}
@media(max-width:800px){.workspace,.notes{grid-template-columns:1fr}form{border-right:0;border-bottom:1px solid var(--line)}.tabs button{flex:1 1 28%}.intro{padding-top:24px}form,aside{padding:24px}}
@media(max-width:540px){.wrap{padding-inline:16px}nav{gap:8px 16px}.tabs button{font-size:14px;padding:8px;flex:1 1 43%}.fields{grid-template-columns:1fr}.people{grid-template-columns:1fr 1fr}form,aside,.notes section{padding:16px}.endpoint summary span{display:block;margin:8px 0 0}.inside{padding:0 16px 16px}.actions{gap:8px}table{table-layout:fixed}.inside th,.inside td{padding:8px 4px}.inside th:nth-child(2){width:25%}
.people{grid-template-columns:1fr}.row{padding:12px}.endpoint summary{padding:12px}
#answer bdi{overflow-wrap:anywhere}dl div{flex-wrap:wrap}.checks label{max-width:100%}.avatar{display:none}}
</style></head><body>
<a class="skip" href="#main">Skip to main content</a>
<header><div class="wrap"><div class="brand">${mark}FairBill <span class="version">v${health.version}</span></div>
<nav aria-label="Main"><a href="#try">Try it</a><a href="#endpoints">Endpoints</a><a href="#examples">Examples</a><a href="#limits">Limits</a><a href="#privacy">Privacy</a><a href="#sources">Sources</a><a href="${repo}">GitHub ↗</a></nav></div></header>
<main id="main" class="wrap" tabindex="-1"><div class="intro" id="try"><h1>Split the bill, down to the last cent.</h1><p>${tagline}</p></div>
<div class="card tool">
<div class="tabs" role="tablist" aria-label="Bill calculator">${Object.entries(modes).map(([key,name])=>`<button role="tab" aria-selected="${key==='equal'}" aria-controls="editor" id="tab-${key}" data-mode="${key}">${name}</button>`).join('')}</div>
<noscript><p class="inside">The calculator needs JavaScript. All endpoint examples and the reference below are available without it.</p></noscript>
<div class="workspace" role="tabpanel" id="editor" aria-labelledby="tab-equal">
<form id="form" aria-label="Bill details" aria-describedby="status"><div id="fields"></div><div class="actions"><button class="primary" id="submit" type="submit">Split the bill</button><button type="button" id="share" data-copy="link">Share this bill…</button></div><p id="link-note" aria-live="polite"></p></form>
<aside aria-label="Your result"><div id="status" role="status" aria-live="polite" aria-atomic="true" tabindex="-1"></div><div id="answer" dir="auto"></div>
<details id="response" hidden><summary>Request &amp; response</summary>
<div class="between"><strong>curl</strong><button class="small" data-copy="curl" aria-label="Copy curl command">Copy</button></div><pre id="curl" dir="ltr" tabindex="0"></pre>
<div class="between"><strong>JSON</strong><button class="small" data-copy="json" aria-label="Copy JSON response">Copy</button></div><pre id="json" dir="ltr" tabindex="0"></pre></details></aside>
</div></div>
<section id="examples"><h2>Try an example</h2><p>These are sample bills. Adjust the rates and charges to match your receipt.</p>
<div class="presets">${presets.map((label,i)=>`<button data-preset="${i}">${label}</button>`).join('')}</div></section>
<section id="endpoints"><h2>Endpoint reference</h2>
<p>Free HTTPS API with CORS and no key. Public references support strong ETags, If-None-Match, 304 and stale-while-revalidate. Expand an endpoint for its parameters and examples. <a href="/openapi.json">OpenAPI 3.1</a> · <a href="/llms.txt">Plain text</a></p>
<p>Money accepts local digits and grouping. Specify locale to disambiguate 1,234. Without locale, warnings explain both readings. Valid tags fall back by lookup, then en. Check locale_requested for changes. Use a people array of names or {id, name} objects in JSON. Reference a participant by ID when names match. Comma-separated lists use decimal points. POST requests use JSON. Query locale and numbering_system override body settings. Set pretty=1 for indented JSON.</p>
${reference()}</section>
<div class="notes"><section class="card" id="limits"><h2>Limits &amp; errors</h2>
<p>120 requests per minute per IP address, counted separately in each Cloudflare location. Over the limit you get 429 with Retry-After set to 60 seconds. GET /v1/health and OPTIONS preflight are exempt. Requests proceed if the limiter is unavailable.</p>
<p>${limits} Use detail=summary on /v1/tip to compare totals without shares. Amounts cannot exceed 10¹² major units. Rates, weights, quantities and percentages have up to six decimal places. Percentages range from 0 to 100.</p>
<h3 id="errors" tabindex="-1">Errors</h3><p>Each error has code, message, field, pointer and docs. The pointer is a GET parameter name or POST JSON Pointer. Missing fields or pointers are null. Status 400 indicates invalid input, 404 an unknown path, 405 a wrong method, 413 a large request, 415 a non-JSON POST and 422 inconsistent amounts, precision or excess work (WORK_LIMIT_EXCEEDED). A 500 indicates an unexpected failure. Errors are never cached.</p></section>
<section class="card"><h2>Rounding</h2><p>Money uses integer minor units. For exact arithmetic use the minor_units string. With round=1, extra decimals round halfway away from zero. Cash rounding moves the total to the nearest increment, then allocates whole increments among people.</p>
<p>On an itemized bill choose a rate or amount for tax and a percent or amount for discounts and tips. Discounts cannot exceed the line or bill. Omit the tip for no tip. Set round_up to true to include any upward adjustment in the tip. The step must be a multiple of the cash increment. Use remainder=balanced to distribute spare units across items or payments shared in the same proportions.</p></section>
<section class="card" id="privacy"><h2>Privacy</h2><p>${privacy}</p><p>Editing a bill does not put it in the address bar. Sharing requires confirmation. The link fragment contains the active bill, including names and amounts. Anyone with the link can read it and it may remain in browser history. Opening it does not calculate until you submit. Simple splits and tips send amounts in GET URLs. Legacy links with a state query can reach hosting logs. Use POST for sensitive bills.</p></section>
<section class="card" id="sources"><h2>Sources</h2><p>Display precision, names and number formatting use the runtime’s <a href="https://tc39.es/ecma402/">Intl implementation</a> and locale data such as <a href="https://cldr.unicode.org/">Unicode CLDR</a> under the <a href="https://www.unicode.org/license.txt">Unicode License</a>.</p><p>For precision_mode=accounting, digits come from <a href="https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml">SIX ISO 4217 List One</a> (2026-09-17). Missing digits fall back to the display precision. You supply exchange rates and tax rules. FairBill does not process payments. No external rate service is called. <a href="${repo}/blob/main/LICENSE">MIT license</a>.</p></section></div>
</main><footer><div class="wrap"><div>FairBill <a href="${repo}/blob/main/LICENSE">MIT license</a><a href="${repo}">Source</a></div><div>More free APIs by nuttakulsv: <a href="https://unitprice.nuttakul-sv.workers.dev">UnitPrice</a> <a href="https://dateclear.nuttakul-sv.workers.dev">DateClear</a> <a href="https://shelfdays.nuttakul-sv.workers.dev">ShelfDays</a></div></div></footer>
<script type="application/json" id="tags">${JSON.stringify(tags)}</script>
<script>${demo}</script></body></html>`;
}
