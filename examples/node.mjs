const base = process.env.FAIRBILL_BASE_URL ?? 'https://fairbill.nuttakulsv.workers.dev';
const url = new URL('/v1/split/shares', base);
url.search = new URLSearchParams({ total: '100', weights: '2,1,1', names: 'Ann,Bo,Cy', currency: 'USD' });

try {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error.message);
  for (const share of data.shares) console.log(`${share.person}: ${share.formatted}`);
  console.log(JSON.stringify(data, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
