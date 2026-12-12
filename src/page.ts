export const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Split bills between friends with exact currency rounding. Free public API, no account or key.">
<title>FairBill — every share adds up</title>
<style>
:root{color-scheme:light dark;--bg:#f8fafb;--ink:#182b39;--muted:#415764;--panel:#fff;--line:#c8d2d9;--accent:#075e52;--soft:#e8f3ef}
@media(prefers-color-scheme:dark){:root{--bg:#101a20;--ink:#e6edf1;--muted:#b2c3ce;--panel:#192730;--line:#455965;--accent:#8de2c9;--soft:#203c38}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,sans-serif}main{max-width:1000px;margin:auto;padding:40px 22px 70px}header{padding:30px 0}h1{font-size:clamp(2.8rem,7vw,4.6rem);line-height:1.08;letter-spacing:-.05em;margin:10px 0 24px}h2{margin-top:2.5rem;line-height:1.3}h3{margin-top:1.6rem}a{color:var(--accent);text-underline-offset:3px}nav{display:flex;gap:20px;flex-wrap:wrap}p{max-width:76ch}.intro{font-size:1.25rem;color:var(--muted)}.tag{font-size:.9rem;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}section.demo{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:24px}form{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:16px;align-items:end}label{display:block;font-weight:600}input,select,button{font:inherit;padding:10px;width:100%;border:1px solid var(--line);border-radius:5px;background:var(--bg);color:var(--ink)}button{background:var(--accent);color:var(--panel);font-weight:700;cursor:pointer}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:3px}pre{padding:16px;background:var(--soft);border-radius:6px;overflow:auto;font-size:.85rem;white-space:pre-wrap;overflow-wrap:anywhere}code{font-family:ui-monospace,monospace}summary{cursor:pointer;font-weight:600}.table-scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;text-align:left}th,td{border-bottom:1px solid var(--line);padding:10px;vertical-align:top}#answer{font-size:1.2rem;font-weight:600}footer{margin-top:50px;border-top:1px solid var(--line);padding-top:20px;color:var(--muted)}.note{color:var(--muted)}
</style></head><body><main>
<nav aria-label="Main"><strong>FairBill</strong><a href="#demo">Try it</a><a href="#reference">Reference</a><a href="/openapi.json">OpenAPI</a><a href="https://github.com/nuttakulsv/fairbill">GitHub</a></nav>
<header><p class="tag">Free public HTTP API · No key · Worldwide</p><h1>Every share adds up.</h1><p class="intro">Split a bill between friends so everyone pays the right amount and the total still adds up.</p><p>For dinners, shared groceries, trips and rent. FairBill keeps every minor unit, respects each currency’s decimal places and tells you who owes whom.</p></header>
<section class="demo" id="demo" aria-labelledby="demo-title"><h2 id="demo-title" style="margin-top:0">Try an equal split</h2>
<form id="split-form"><div><label for="total">Bill total</label><input id="total" name="total" value="100" inputmode="decimal" required maxlength="64"></div><div><label for="people">People</label><input id="people" name="people" type="number" min="1" max="200" value="3" required></div><div><label for="currency">Currency code</label><input id="currency" name="currency" value="USD" pattern="[A-Z]{3}" maxlength="3" required></div><div><label for="locale">Display locale</label><input id="locale" name="locale" value="en" required></div><button type="submit">Split the bill</button></form>
<p id="answer" role="status" aria-live="polite">100 USD split three ways is $33.34, $33.33 and $33.33.</p><details open><summary>Raw JSON response</summary><pre id="result">Submit the form to see the live response.</pre></details><noscript><p>The demo needs JavaScript. All documentation and examples below work without it.</p></noscript></section>
<h2 id="reference">Endpoint reference</h2><p>Use the same origin as this page. All endpoints are free, use HTTPS when deployed, and accept cross-origin requests. Responses are JSON, except this page and <code>/llms.txt</code>. Every path answers <code>OPTIONS</code> with 204.</p>
<div class="table-scroll"><table><thead><tr><th>Method and path</th><th>Input</th><th>Result</th></tr></thead><tbody>
<tr><td>GET /v1/split/equal</td><td>total, people, optional names</td><td>Equal shares and extra-cent recipients</td></tr>
<tr><td>GET /v1/split/shares</td><td>total, weights, optional names</td><td>Proportional shares</td></tr>
<tr><td>GET /v1/split/percent</td><td>total, percents, optional names</td><td>Percentage shares</td></tr>
<tr><td>POST /v1/split/itemized</td><td>people, items, optional adjustments</td><td>Per-person bill breakdown</td></tr>
<tr><td>GET /v1/tip</td><td>amount, percent, optional people, round_up, increment</td><td>Tip options and shares</td></tr>
<tr><td>POST /v1/settle</td><td>payments or balances, optional people</td><td>Net balances and transfers</td></tr>
<tr><td>GET /v1/currencies</td><td>optional locale</td><td>Currency codes, names, minor units and samples</td></tr>
<tr><td>GET /v1/format</td><td>amount, optional currency, locale, decimal, round</td><td>A formatted signed amount</td></tr>
<tr><td>GET /v1/health</td><td>none</td><td>Status and version</td></tr>
<tr><td>GET /</td><td>none</td><td>This documentation</td></tr>
<tr><td>GET /openapi.json</td><td>none</td><td>Full OpenAPI 3.1 schemas</td></tr>
<tr><td>GET /llms.txt</td><td>none</td><td>Plain-text API summary</td></tr>
</tbody></table></div>
<h3>Copy-paste examples</h3><p>Set the base URL to the origin serving this page, then run the examples.</p><pre id="base-example">export BASE_URL='https://fairbill.nuttakulsv.workers.dev'</pre>
<pre>curl "$BASE_URL/v1/split/equal?total=100&amp;people=3&amp;currency=USD"
curl "$BASE_URL/v1/split/shares?total=100&amp;weights=2,1,1&amp;names=Ann,Bo,Cy"
curl "$BASE_URL/v1/split/percent?total=250&amp;percents=50,30,20"
curl "$BASE_URL/v1/tip?amount=84.5&amp;percent=15,18,20&amp;people=2&amp;round_up=1"
curl "$BASE_URL/v1/currencies?locale=fr"
curl "$BASE_URL/v1/format?amount=1234.5&amp;currency=EUR&amp;locale=de-DE"
curl "$BASE_URL/v1/health"
curl "$BASE_URL/openapi.json"
curl "$BASE_URL/llms.txt"
curl "$BASE_URL/"
curl -X OPTIONS "$BASE_URL/v1/split/equal"</pre>
<pre>curl "$BASE_URL/v1/split/itemized" -H 'Content-Type: application/json' -d '{"currency":"USD","people":["Ann","Bo"],"items":[{"name":"Dinner","price":"40.00","qty":1,"shared_by":"all"}],"tax":{"rate":10,"included":false},"tip":{"percent":15,"on":"pre_tax"}}'
curl "$BASE_URL/v1/settle" -H 'Content-Type: application/json' -d '{"currency":"USD","people":["Ann","Bo","Cy"],"payments":[{"payer":"Ann","amount":"90","for":"all"}]}'</pre>
<h3>Parameters and rounding</h3>
<p><code>currency</code> defaults to USD; use an uppercase code from <code>/v1/currencies</code>. <code>locale</code> defaults to en and accepts BCP 47 tags such as de-DE, ar-EG and ja-JP. Well-formed unsupported locales use the runtime’s fallback. No currency conversion is performed.</p>
<p>Send money as decimal strings for exact input. Each currency’s minor units come from <code>Intl.NumberFormat</code>. Extra decimals return 422 unless <code>round=1</code> (JSON: <code>"round":true</code>), which rounds halfway away from zero. Negative amounts are accepted only for formatting and direct balances. Maximum amount and aggregate bill: 1,000,000,000,000 major units.</p>
<p><code>decimal=comma</code> accepts strings such as <code>12,34</code>; it rejects decimal points in string amounts. URL list parameters <code>weights</code>, <code>percents</code> and <code>percent</code> always separate entries with commas and use decimal points within entries. Names use comma-separated lists in GET requests. Use JSON for names containing commas.</p>
<p>Weights range from 0 to 1,000,000; quantities must be positive and at most 1,000,000. Weights, quantities and percentages accept up to six decimal places. Percentages range from 0 to 100. Split percentages must sum to 100 within 0.000001 percentage point and are normalized within that tolerance. Names must be unique after trimming, at most 100 characters, without control characters.</p>
<p>Largest remainders receive spare minor units first. Equal remainders follow input order. Set <code>remainder=last</code> to reverse tie order, or <code>remainder=random&amp;seed=trip-2026</code> for a reproducible shuffle. A seed is required for random order. The <code>extra_minor_unit</code> flag describes the allocation before cash rounding.</p>
<p><code>cash_increment=0.05</code> rounds the bill total to the nearest increment (half up), then allocates that total in whole increments to people. It reports <code>rounding_difference</code> and each person’s <code>cash_adjustment</code>. This can change the bill total. Increments must be positive, at most 100 major units, and fit the currency’s precision. Cash rounding works on split and tip endpoints, including itemized bills.</p>
<p>Every money object contains <code>amount</code> (a JSON number), <code>minor_units</code> (an exact integer string), and <code>formatted</code> (localized text). At very large magnitudes, use the integer string for exact downstream arithmetic. <code>sums_match</code> checks exact minor units.</p>
<h3>Itemized bills</h3><p>POST an object with <code>people</code> and <code>items</code>. Every item requires <code>name</code>, <code>price</code> and <code>shared_by</code> (a list of people or <code>"all"</code>); <code>qty</code> defaults to 1. Each line price × quantity is rounded to minor units before splitting equally among its recipients. Ties use the global people order.</p>
<p>Optional adjustments: <code>discount: {percent}</code> or <code>{amount}</code>; <code>service_charge: {percent}</code>; <code>tax: {rate, included}</code> or <code>{amount, included}</code>; <code>tip: {percent, on}</code> or <code>{amount, on}</code>. Tax rate is a percentage (10 means 10%). Choose exactly one of the rate/percent and amount fields. Tax included defaults to false; tip on defaults to <code>pre_tax</code> and also accepts <code>post_tax</code>.</p>
<p>Discount applies first; service applies to the discounted subtotal. Tax applies to that subtotal plus service. Included tax is extracted as base × rate / (100 + rate) and reported without adding it twice. Pre-tax tip excludes included tax; post-tax tip includes tax. All adjustments are distributed proportionally to original person subtotals. A discount cannot exceed subtotal; included tax cannot exceed its base. A nonzero adjustment on a zero subtotal returns 422.</p>
<h3>Tips and settlement</h3><p>Tip comparisons accept 1–20 percentages. Returned <code>percent</code> is rounded to two decimals; <code>percent_exact</code> preserves the input used in calculations. <code>people</code> defaults to 1. Set <code>round_up=1</code> to increase the total to a whole major unit, or provide <code>increment</code>. This increase is part of the tip. Optional cash rounding then runs separately and reports its difference.</p>
<p>Settlement accepts <code>payments: [{payer, amount, for, weights?}]</code>, or <code>balances: [{person, balance}]</code>. Positive balances receive money; negative balances owe. Direct balances must sum to zero. Supply <code>people</code> to fix membership and order; otherwise membership is collected from payers and named recipients across all payments. <code>for: "all"</code> uses that full set. Optional weights match recipient order. The deterministic greedy method matches the largest creditor and debtor, with ties by person order. Transfers are near-minimal; the fewest possible transfers are not guaranteed. Cash rounding is not supported for settlement.</p>
<h3>Limits and errors</h3><p>At most 200 people, 500 items or payments, 100 KB (102,400 bytes) per request body or URL. Use <code>Content-Type: application/json</code> for POST. Common formatting and allocation options go in POST bodies; query <code>locale</code> overrides body locale. <code>?pretty=1</code> formats JSON on all endpoints. Unknown fields and duplicate query parameters are rejected.</p>
<p>Errors use <code>{"error":{"code":"INVALID_INPUT","message":"Human readable sentence.","field":"parameter"}}</code>. The field is omitted when irrelevant. Status codes: 400 malformed or invalid input; 404 unknown route; 405 wrong method; 413 body or URL too large; 422 excess precision, limits or inconsistent values. An unexpected server failure returns 500 with a generic message. Error responses also support CORS. Successful deterministic responses use <code>Cache-Control: public, max-age=86400</code>; errors use <code>no-store</code>.</p>
<h2>Privacy and fair use</h2><p>No authentication, cookies, tracking or storage of request data in the application. Names are used only for the current calculation. Query strings may appear in browser history and hosting infrastructure logs; use POST for personal bill details. Hosting providers may process standard connection metadata. Responses can be cached by clients. Keep requests reasonable and reuse results; availability is subject to the hosting provider’s free-tier limits. No availability guarantee is offered.</p>
<h2>Data sources and license</h2><p>Currency codes, precision, names and formatting come from the runtime’s standard <a href="https://tc39.es/ecma402/">ECMA-402 Intl implementation</a>, which uses locale data such as <a href="https://cldr.unicode.org/">Unicode CLDR</a> (<a href="https://www.unicode.org/license.txt">Unicode License</a>). Results may change with runtime locale-data updates. FairBill has no exchange-rate or external data feed. The code is <a href="https://github.com/nuttakulsv/fairbill/blob/main/LICENSE">MIT licensed</a>. Calculations apply the supplied rates; they do not determine local tax rules.</p>
<footer><a href="https://github.com/nuttakulsv/fairbill">Source and contributions</a> · <a href="/openapi.json">Full schemas</a> · Version 1.0.0</footer>
</main><script>
const form = document.getElementById('split-form');
document.getElementById('base-example').textContent = "export BASE_URL='" + location.origin + "'";
form.addEventListener('submit', async function(event) {
  event.preventDefault();
  const answer = document.getElementById('answer');
  const result = document.getElementById('result');
  const button = form.querySelector('button');
  button.disabled = true;
  answer.textContent = 'Calculating…';
  try {
    const params = new URLSearchParams(new FormData(form));
    const response = await fetch(location.origin + '/v1/split/equal?' + params);
    const data = await response.json();
    result.textContent = JSON.stringify(data, null, 2);
    if (!response.ok) { answer.textContent = data.error.message; return; }
    answer.textContent = data.shares.map(function(share) { return share.person + ': ' + share.formatted; }).join('; ') + '. Total: ' + data.total.formatted + '.';
  } catch { answer.textContent = 'Could not connect. Please try again.'; result.textContent = ''; }
  finally { button.disabled = false; }
});
</script></body></html>`;
