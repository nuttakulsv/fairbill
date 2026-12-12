const people = Array.from({ length: 200 }, (_, i) => 'Person' + i + 'x'.repeat(42));
const repeat = (n, value) => Array(n).fill(value);
const tip = (n, count) => '/v1/tip?amount=101.01&percent=' + repeat(count,'18.123456').join(',') +
  '&cash_increment=0.05&people=' + n;
const query = '&locale=ar-EG-u-nu-arab&pretty=1&remainder=random&seed=trip';
const item = { name:'Shared dish', qty:'2.5', price:'10.01', shared_by:'all', discount:{percent:'3.125'} };
const bill = (n,count) => ({
  locale:'ar-EG', people:people.slice(0,n), items:repeat(count,item),
  tax:{ rate:10, included:true }, service_charge:{percent:5}, tip:{percent:10}, discount:{percent:15}, cash_increment:'0.05',
});
const trip = (n,count) => ({
  locale:'th-TH', people:people.slice(0,n), prefer:'fewest', remainder:'balanced', fee_per_transfer:'0.01',
  rates:{ THB:'38.9' }, payments:repeat(count,{ payer:people[0], amount:'100.01', currency:'THB', for:'all' }),
});
const post = body => ({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const split = '/v1/split/';
const params = '?total=999999999999.99&cash_increment=0.05&names='+people.join(',')+query;
const mixed = bill(100,128);
mixed.items = mixed.items.map((row,i) => ({
  ...row, name: 'X'.repeat(100), price: String(10000 + i), shared_by: Array.from({length:8}, (_,j)=>people[(i+j)%100]),
}));
mixed.extras = Array.from({ length: 200 }, (_, i) => ({ person: people[i % 100], amount: String(i + 1) }));
const weighted = trip(100,128);
weighted.rates = { EUR:1.12, GBP:0.8, JPY:100, KWD:0.3, CAD:1.2, THB:35, INR:80 };
weighted.payments = weighted.payments.map((p,i) => ({
  ...p, amount:String(i+1), currency:Object.keys(weighted.rates)[i%7],
  for:mixed.items[i].shared_by, weights:Array.from({length:8},(_,j)=>String(10000+i+j)+'.123456'),
}));
const roster = people.map((name, i) => ({ name, id: 'p' + i }));
const receipt = {
  ...mixed, tax: undefined, receipt_total: '3000000.01', reconcile: 'allocate', remainder: 'balanced',
  people: roster.slice(0, 64),
  extras: mixed.extras.map((row, i) => ({ ...row, person: 'p' + i % 64 })),
  items: mixed.items.slice(0,64).map((row, i) => ({
    ...row, shared_by: Array.from({length:8}, (_, j) => 'p' + (i + j) % 64),
    tax: { rate: '12.123456', included: i % 2 === 0 },
  })),
};
export const cases = [
  ['docs','/'], ['spec','/openapi.json?pretty=1'], ['summary','/llms.txt'], ['health','/v1/health?pretty=1'],
  ['currencies','/v1/currencies?locale=ar-EG&pretty=1'], ['locales','/v1/locales?locale=ar-EG-u-nu-arab&pretty=1'],
  ['format','/v1/format?amount=-999999999999.999&currency=KWD&locale=fa-IR&pretty=1'],
  ['equal',split+'equal'+params+'&people=200'],
  ['equal JSON',split+'equal?pretty=1',post({ people:roster,total:'1,234.56' })],
  ['shares JSON',split+'shares?pretty=1',post({ people:roster,total:'1,234.56', weights:repeat(200,'999999.999999') })],
  ['weighted',split+'shares'+params+'&weights='+repeat(200,'999999.999999').join(',')],
  ['percent',split+'percent'+params+'&percents='+repeat(200,'0.5').join(',')],
  ['custom',split+'custom'+params+'&amounts=0.05,'+repeat(199,'*').join(',')],
  ['tips',tip(20,20)+query], ['tip summary',tip(200,20)+query+'&detail=summary'],
  ['rejected tips',tip(200,20)+query,undefined,422],
  ['bill',split+'itemized?pretty=1',post(bill(100,10))],
  ['many lines',split+'itemized?pretty=1',post(bill(8,128))],
  ['mixed bill',split+'itemized?pretty=1',post({...mixed,remainder:'balanced',receipt_total:'3000000.01',reconcile:'allocate'})],
  ['receipt',split+'itemized?pretty=1',post(receipt)],
  ['weighted trip','/v1/settle?pretty=1',post(weighted)],
  ['payments','/v1/settle?pretty=1',post(trip(100,10))],
  ['search','/v1/settle?pretty=1',post(trip(14,73))],
  ['many payments','/v1/settle?pretty=1',post(trip(8,128))],
  ['rejected bill',split+'itemized',post(bill(200,500)),422],
  ['rejected trip','/v1/settle',post(trip(200,500)),422],
  ['bad body','/v1/settle',{...post({}),body:' '.repeat(102399)+'{'},400],
  ['balances','/v1/settle?pretty=1',post({prefer:'fewest',balances:people.map((person,i)=>({person,balance:i?-i:19900}))})],
];
