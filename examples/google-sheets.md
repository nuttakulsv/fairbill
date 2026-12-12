# Google Sheets

FairBill returns JSON. Use Apps Script because `IMPORTDATA` expects CSV or TSV.
This example creates a formula that returns one row per person.

1. Open your spreadsheet and select **Extensions → Apps Script**.
2. Paste and save the function below.
3. In a cell, enter `=FAIRBILL(100, 3, "USD")`. Leave room below the cell for the rows.

```javascript
/**
 * Split a bill into rows containing person, amount, and formatted amount.
 * @customfunction
 */
function FAIRBILL(total, people, currency) {
  const base = 'https://fairbill.nuttakul-sv.workers.dev';
  const query = 'total=' + encodeURIComponent(String(total)) +
    '&people=' + encodeURIComponent(String(people)) +
    '&currency=' + encodeURIComponent(currency || 'USD');
  const response = UrlFetchApp.fetch(base + '/v1/split/equal?' + query, {
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  if (status === 429) throw new Error('Too many requests. Retry in one minute.');
  if (status !== 200) throw new Error('FairBill returned HTTP ' + status);
  const data = JSON.parse(response.getContentText());
  return [['Person', 'Amount', 'Formatted']].concat(
    data.shares.map(s => [s.person, s.amount, s.formatted])
  );
}
```

The result for 100 USD and three people is 33.34, 33.33, and 33.33.
Some spreadsheet locales use semicolons between formula arguments: `=FAIRBILL(100; 3; "USD")`.
Your spreadsheet sends these inputs to the API. Avoid private names in query strings.
Apps Script has its own request and execution quotas. Reuse results rather than recalculating many identical cells.
