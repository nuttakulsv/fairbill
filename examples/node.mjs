const clean = value => String(value).replace(/[\r\n\u2028\u2029]+/g, ' ');
const base = process.env.FAIRBILL_BASE_URL ?? 'https://fairbill.nuttakul-sv.workers.dev';
const url = new URL('/v1/split/shares', base);
url.search = new URLSearchParams({ total: '100', weights: '2,1,1', names: 'Ann,Bo,Cy', currency: 'USD' });

try {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (response.status === 429) throw new Error('Retry in ' + (response.headers.get('Retry-After') ?? 60) + ' seconds.');
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('Expected JSON, received HTTP ' + response.status);
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error.message);
  for (const share of data.shares) console.log(clean(`${share.person}: ${share.formatted}`));
  console.log(JSON.stringify(data, null, 2));
} catch (error) {
  console.error(clean(error.message));
  process.exitCode = 1;
}
