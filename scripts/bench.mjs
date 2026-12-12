import { cases } from './workloads.mjs';
const start = performance.now();
const { default: app } = await import('../src/index.ts');
const load = performance.now() - start;
const { openapi } = await import('../src/openapi.ts');
for (const [path, methods] of Object.entries(openapi.paths)) {
  for (const method of Object.keys(methods)) {
    if (!cases.some(([, url, init, status = 200]) =>
      url.split('?')[0] === path && (init?.method ?? 'GET').toLowerCase() === method && status === 200)) {
      throw Error('Missing benchmark for ' + method + ' ' + path);
    }
  }
}
const iterations = Number(process.argv[2] ?? 50);
if (!Number.isInteger(iterations) || iterations < 1) throw Error('Provide a positive sample count.');
console.log(`Node ${process.version}, module load ${load.toFixed(2)} ms. Local estimates only. ${iterations} warm samples per case.`);
console.log('case            1st wall  mean CPU   p95 CPU   p99 CPU  mean wall    bytes');
let heap = 0;
// Rotate through more variants than the public response and sample caches can hold.
const digits = ['arab','latn','thai','deva','beng','arabext','mymr','fullwide','hanidec','tibt'];
for (const [label, path, init, status = 200] of [
  ...cases,
  ['currency miss', '/v1/currencies?locale=ar-EG&pretty=1'],
  ['locale miss', '/v1/locales?locale=ar-EG&pretty=1'],
]) {
  let index = 0;
  async function request() {
    const url = label.endsWith(' miss') ? path + '&numbering_system=' + digits[index++ % digits.length] : path;
    const res = await app.request(url, init);
    if (res.status !== status) throw Error(label + ' HTTP ' + res.status + ' ' + (await res.text()).slice(0,200));
    return (await res.arrayBuffer()).byteLength;
  }
  const firstStart = performance.now();
  const bytes = await request();
  const first = performance.now() - firstStart;
  const times = [];
  const wall = performance.now();
  for (let i=0;i<iterations;i++) {
    const cpu = process.threadCpuUsage();
    await request();
    const delta = process.threadCpuUsage(cpu);
    heap = Math.max(heap, process.memoryUsage().heapUsed);
    times.push((delta.user + delta.system) / 1000);
  }
  const elapsed = (performance.now() - wall) / iterations;
  times.sort((a,b)=>a-b);
  const at = p => times[Math.ceil(iterations*p)-1];
  const values = [first, times.reduce((a,b)=>a+b,0)/iterations, at(0.95), at(0.99), elapsed];
  console.log(label.padEnd(14),values.map(t=>t.toFixed(3).padStart(9)).join(' '),String(bytes).padStart(8));
}
console.log('Peak process RSS including Node:',(process.resourceUsage().maxRSS / 1024).toFixed(1),'MiB');
console.log('Largest sampled JS heap:', (heap / 1024 ** 2).toFixed(1), 'MiB');
