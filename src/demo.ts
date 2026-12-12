export const demo = String.raw`const $ = id => document.getElementById(id);
const tabs = Array.from(document.querySelectorAll('[role=tab]'));
const tags = JSON.parse($('tags').textContent);
const codes = Intl.supportedValuesOf('currency');
const browser = tags.find(t => t.toLowerCase() === navigator.language.toLowerCase()) ||
  tags.find(t => t.split('-')[0] === navigator.language.split('-')[0]) || 'en';
const localeList = tags.map(t => [t, new Intl.DisplayNames(t, {type:'language'}).of(new Intl.Locale(t).baseName) + ' · ' + t]);
const increments = [['','None'], ...['0.05','0.10','1','5','10','100'].map(n => [n,n])];
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const moneyText = obj => '<bdi>' + esc(obj.formatted) + '</bdi>';
const person = (name, weight = '1', percent = '0') => ({name, id:'', weight, percent, fixed:'', extra:'0'});
const item = (name, price, qty = '1') => ({name,price,qty,tax:'0',taxMode:'added',discount:'0',who:[]});
const payment = (payer, amount, currency) => ({payer, amount, currency, who:[]});
function defaults() {
  return {
    mode:'equal', precision:'display', remainder:'balanced', currency:'USD', locale:browser, total:'100', cash:'', increment:'', split:'weight',
    people:[person('Ann','2','50'),person('Bo','1','25'),person('Cy','1','25')],
    items:[item('Noodles','12','3'),item('Tea','6')], payments:[payment('0','90','USD')],
    taxMode:'added', tax:'0', service:'0', order:'before_tax', tipType:'none', tip:'18', base:'pre_tax',
    prefer:'largest_creditor', fee:'0', rates:{}, discount:'0', receipt:'', reconcile:'report'
  };
}
const presets = [
  {mode:'tip',locale:'en-US',total:'84.50',tax:'8.875',tipType:'percent',tip:'18'},
  {mode:'items',currency:'JPY',locale:'ja-JP',items:[item('Ramen','1150','3'),item('Gyoza','580')]},
  {mode:'tip',currency:'EUR',locale:'fr-FR',total:'46.80',taxMode:'included',tax:'10'},
  {mode:'trip',locale:'th-TH',payments:[payment('0','2450','THB'),payment('1','40','USD')],rates:{THB:'35'}},
  {mode:'equal',currency:'KWD',locale:'ar-KW',total:'14.005'}
];
let state = defaults(), serial = 0, currencies = [];
let restored = true;
const saved = new URLSearchParams(location.hash.slice(1)).get('bill') ?? new URLSearchParams(location.search).get('state');
if (saved !== null) history.replaceState(null, '', new URL(location.pathname, location.origin));
try {
  if (saved) {
    const data = JSON.parse(saved);
    data.precision ??= 'display';
    data.receipt ??= '';
    data.reconcile ??= 'report';
    if (!['report','allocate'].includes(data.reconcile)) throw Error();
    for (const p of data.people) p.id ??= '';
    for (const row of data.items) {
      row.tax ??= '0';
      row.taxMode ??= 'added';
      if (!['added','included'].includes(row.taxMode)) throw Error();
    }
    data.remainder ??= 'first';
    if (!['accounting','display'].includes(data.precision) || !['balanced','first','last'].includes(data.remainder)) throw Error();
    if (!tabs.some(t => t.dataset.mode === data.mode) || !tags.includes(data.locale) || !codes.includes(data.currency)) throw Error();
    for (const key of ['people','payments','items']) {
      if (!Array.isArray(data[key]) || !data[key].length || data[key].length > (key === 'people' ? 200 : 128)) throw Error();
      if (data[key].some(row => !row || typeof row !== 'object')) throw Error();
    }
    if (data.people.some(p => typeof p.name !== 'string') ||
      [...data.items,...data.payments].some(row => !Array.isArray(row.who)) ||
      data.payments.some(p => !codes.includes(p.currency)) || !data.rates || typeof data.rates !== 'object') throw Error();
    for (const [key,value] of Object.entries(defaults())) {
      if (typeof value==='string' && typeof data[key]!=='string') throw Error();
    }
    if (!['weight','percent','fixed'].includes(data.split) || !['none','percent','amount'].includes(data.tipType) ||
      !['added','included','per_item'].includes(data.taxMode) || !['before_tax','after_tax'].includes(data.order) ||
      !['pre_tax','post_tax'].includes(data.base) || !['fewest','largest_creditor'].includes(data.prefer) ||
      ![data.cash,data.increment].every(v=>increments.some(([n])=>n===v))) throw Error();
    for (const [list,model] of [[data.people,person('')],[data.items,item('','')],[data.payments,payment('','','')]]) {
      for (const row of list) {
        if (Object.keys(model).some(k=>k!=='who' && typeof row[k]!=='string')) throw Error();
        if (row.who?.some(i=>!Number.isInteger(i) || i<0 || i>=data.people.length)) throw Error();
      }
    }
    if(data.payments.some(p=>!data.people.some((_,i)=>String(i)===p.payer)) ||
      Object.entries(data.rates).some(([k,v])=>!codes.includes(k)||typeof v!=='string')) throw Error();
    state = {...state,...data};
  }
} catch { restored = false; }
function shareURL() {
  const bill = defaults();
  const keys = ['mode','currency','locale','precision','remainder'];
  if (state.mode !== 'trip') keys.push('cash');
  if (!['items','trip'].includes(state.mode)) keys.push('total');
  if (state.mode === 'shares') keys.push('split');
  if (['tip','items'].includes(state.mode)) {
    keys.push('taxMode','tax','service','order','tipType','base','increment');
    if (state.tipType !== 'none') keys.push('tip');
  }
  if (state.mode === 'items') keys.push('items','discount','receipt','reconcile');
  if (state.mode === 'trip') {
    keys.push('payments','prefer','fee');
    bill.rates = Object.fromEntries(rateCodes().map(code=>[code,state.rates[code]??'']));
  }
  for (const key of keys) bill[key] = state[key];
  bill.people = state.people.map(p=>{
    const entry = person(p.name);
    if (['items','trip'].includes(state.mode)) entry.id = p.id;
    if(state.mode==='shares') entry[state.split]=p[state.split];
    if(state.mode==='items') entry.extra=p.extra;
    return entry;
  });
  const url = new URL(location.pathname,location.origin);
  url.hash = new URLSearchParams({bill:JSON.stringify(bill)}).toString();
  return url.href;
}
let invalidField;
function clearError() {
  invalidField?.removeAttribute('aria-invalid');
  invalidField?.removeAttribute('aria-describedby');
  invalidField = undefined;
}
function showError(message, field, focus) {
  const aliases = {amount:'total',cash_increment:'cash',increment:'increment',tax_rate:'tax',tip_amount:'tip',
    percent:'tip',service_percent:'service','tax.rate':'tax','service_charge.percent':'service','tip.percent':'tip','tip.amount':'tip',
    receipt_total:'receipt','discount.percent':'discount',fee_per_transfer:'fee'};
  const key = (Object.hasOwn(aliases,field) ? aliases[field] : field ?? '').replace(/^extras\.(\d+)\.amount$/, 'people.$1.extra')
    .replace(/^(people\.\d+)$/, '$1.name').replace(/\.(tax\.rate|discount\.percent)$/, (_, part)=>'.'+part.split('.')[0]);
  const control = Array.from(document.querySelectorAll('[data-key]')).find(el=>el.dataset.key===key);
  if (control) {
    invalidField = control;
    const details = control.closest?.('details');
    if (details) details.open = true;
    control.setAttribute('aria-invalid','true');
    control.setAttribute('aria-describedby','status');
  }
  $('status').textContent = (field ? field+' · ' : '') + message;
  if (focus) (control ?? $('status')).focus();
}
function sync() {
  clearError();
  serial++;
  $('link-note').textContent = 'Sharing is optional. Links include names and amounts from this bill.';
  $('status').textContent = 'Calculate to update the result.';
  $('response').hidden = true;
}
function lookup(key) {
  return key.split('.').reduce((obj, part) => obj[part], state);
}
function change(key, value) {
  const parts = key.split('.');
  const field = parts.pop();
  const target = parts.reduce((obj, part) => obj[part],state);
  target[field] = value;
}
function input(label,key,type='decimal',placeholder='') {
  return '<label><bdi dir="auto">'+esc(label)+'</bdi><input dir="auto" id="field-'+key+'" data-key="'+key+'" inputmode="'+type+'" maxlength="'+(type==='text'?100:64)+'" value="'+esc(lookup(key) ?? '')+'" placeholder="'+esc(placeholder)+'"></label>';
}
function options(list,value) {
  return list.map(([v,name]) => '<option dir="auto" value="'+esc(v)+'"'+(String(value)===v?' selected':'')+'>'+esc(name)+'</option>').join('');
}
function select(label,key,list,filter=false) {
  const id = 'field-'+key;
  return '<div class="field"><label for="'+id+'">'+esc(label)+'</label>'+
    (filter?'<input type="search" aria-label="Filter '+esc(label)+'" placeholder="Filter '+esc(label.toLowerCase())+'…" data-filter="'+id+'">':'')+
    '<select id="'+id+'" data-key="'+key+'">'+options(list,lookup(key))+'</select></div>';
}
function action(text,kind,index='') {
  const label = kind.startsWith('remove-') ? ' aria-label="Remove '+kind.slice(7)+' '+(index+1)+'"' : '';
  return '<button type="button" class="small"'+label+' data-action="'+kind+'" data-i="'+index+'">'+esc(text)+'</button>';
}
function participantLabel(p,i) {
  const name = p.name || 'Person '+(i+1);
  return p.id && ['items','trip'].includes(state.mode) ? name+' ('+p.id+')' : name;
}
function checks(key,title) {
  return '<fieldset class="checks"><legend>'+title+'</legend>'+state.people.map((p,i)=>
    '<label><input type="checkbox" data-who="'+key+'" value="'+i+'" '+(lookup(key).includes(i)?'':'checked')+'><bdi dir="auto">'+esc(participantLabel(p,i))+'</bdi></label>').join('')+'</fieldset>';
}
function charges() {
  return '<h3>Tax &amp; service</h3><div class="fields">'+
    select('Tax mode','taxMode',[['added','Add tax'],['included','Already included'],...(state.mode==='items'?[['per_item','By item']]:[])])+
    (state.taxMode==='per_item'?'':input('Tax rate (%)','tax'))+
    select('Service charge','order',[['before_tax','Before tax'],['after_tax','After tax']])+input('Service (%)','service')+
    select('Tip','tipType',[['none','No tip'],['percent','Percentage'],['amount','Fixed amount']])+
    (state.tipType==='none'?'':input(state.tipType==='percent'?'Tip (%)':'Tip amount','tip'))+
    (state.tipType==='percent'?select('Tip base','base',[['pre_tax','Before tax'],['post_tax','After tax']]):'')+
    select('Round total up to','increment',increments)+'</div>';
}
function trip() {
  const payers = state.people.map((p,i)=>[String(i),participantLabel(p,i)]);
  const rows = state.payments.map((p,i)=>{
    const key = 'payments.'+i;
    return '<div class="row"><div class="between"><strong>Payment '+(i+1)+'</strong>'+action('Remove','remove-payment',i)+'</div><div class="fields">'+
      select('Who paid',key+'.payer',payers)+input('Amount',key+'.amount')+select('Payment currency',key+'.currency',currencies,true)+'</div>'+
      checks(key+'.who','For whom')+'</div>';
  }).join('');
  const rates = rateCodes().map(code=>input(code+' per 1 '+state.currency,'rates.'+code)).join('');
  return rows+action('+ Add payment','add-payment')+
    (rates?'<h3>Exchange rates</h3><p>Enter your own rates. No live prices are fetched.</p><div class="fields">'+rates+'</div>':'')+
    '<h3>Transfers</h3><div class="fields">'+select('Preference','prefer',[['largest_creditor','Largest creditor first'],['fewest','Fewest transfers']])+input('Sender fee per transfer','fee')+'</div>';
}
function rateCodes() {
  return [...new Set(state.payments.map(p=>p.currency))].filter(c=>c!==state.currency);
}
function itemRows() {
  return state.items.map((row,i)=>{
    const key = 'items.'+i;
    return '<div class="row"><div class="between"><strong>Item '+(i+1)+'</strong>'+action('Remove','remove-item',i)+'</div><div class="fields">'+
      input('Item name',key+'.name','text')+input('Price',key+'.price')+input('Quantity',key+'.qty')+input('Line discount (%)',key+'.discount')+
      (state.taxMode==='per_item'?input('Tax rate (%)',key+'.tax')+select('Tax on this item',key+'.taxMode',[['added','Add tax'],['included','Already included']]):'')+
      '</div>'+checks(key+'.who','Shared by')+'</div>';
  }).join('')+action('+ Add item','add-item')+'<h3>Personal extras</h3><div class="fields">'+
    state.people.map((p,i)=>input(participantLabel(p,i)+' · extra','people.'+i+'.extra')).join('')+input('Bill discount (%)','discount')+'</div>'+charges()+
    '<h3>Receipt check</h3><div class="fields">'+input('Receipt total (optional)','receipt')+
    select('Difference','reconcile',[['report','Report only'],['allocate','Allocate proportionally']])+'</div>';
}
function render() {
  const display = new Intl.DisplayNames(state.locale,{type:'currency'});
  currencies = codes.map(c=>[c,c+' · '+display.of(c)]);
  tabs.forEach(t=>{
    const active = t.dataset.mode === state.mode;
    t.setAttribute('aria-selected',String(active));
    t.tabIndex = active ? 0 : -1;
    if (active) $('editor').setAttribute('aria-labelledby',t.id);
  });
  const mode = state.mode;
  let fields = mode==='trip' ? trip() : mode==='items' ? itemRows() :
    '<div class="fields">'+input(mode==='tip'?'Bill before charges':'Bill total','total')+
    (mode==='shares'?select('Split method','split',[['weight','By shares'],['percent','By percent'],['fixed','Fixed amounts']]):'')+'</div>';
  if (mode==='shares') {
    fields += '<p>'+({weight:'Use any ratio, such as 2 to 1.',percent:'Percentages must add up to 100.',fixed:'Leave a box blank to share the remainder.'}[state.split] || '')+'</p><div class="fields">'+
      state.people.map((p,i)=>input(p.name,'people.'+i+'.'+state.split,'decimal',state.split==='fixed'?'Remainder':'')).join('')+'</div>';
  }
  if (mode==='tip') fields += charges();
  $('fields').innerHTML = '<div class="fields settings">'+select(mode==='trip'?'Output currency':'Currency','currency',currencies,true)+
    select('Locale','locale',localeList,true)+'</div><div class="between"><h3>People</h3>'+action('+ Add person','add-person')+'</div>'+
    '<div class="people">'+state.people.map((p,i)=>'<div>'+input('Person '+(i+1),'people.'+i+'.name','text')+
      '<button type="button" aria-label="Remove person '+(i+1)+'" data-i="'+i+'" data-action="remove-person">×</button></div>').join('')+'</div>'+
    (['items','trip'].includes(mode)?'<details'+(state.people.some(p=>p.id)?' open':'')+'><summary>Person IDs for matching names</summary><div class="fields">'+
      state.people.map((p,i)=>input('Person '+(i+1)+' ID','people.'+i+'.id','text')).join('')+'</div></details>':'')+
    '<div class="fields">'+select('Currency precision','precision',[['display','Display (Intl)'],['accounting','Accounting (ISO)']])+
    select('Spare units','remainder',[['balanced','Balance repeated charges'],['first','First person'],['last','Last person']])+'</div>'+
    fields+(mode==='trip'?'':select('Cash increment per person','cash',increments));
  $('submit').textContent = mode==='trip'?'Settle payments':mode==='tip'?'Calculate total':'Split the bill';
}

function makeRequest() {
  const s = state, names = s.people.map(p=>p.name.trim().normalize('NFC'));
  const withIds = ['items','trip'].includes(s.mode);
  const people = s.people.map((p,i)=>p.id.trim()?{id:p.id.trim(),name:names[i]}:names[i]);
  const keys = s.people.map((p,i)=>p.id.trim() || names[i]);
  const seen = new Set();
  names.forEach((name,i)=>{
    if (!name || (!withIds && seen.has(name.toLowerCase()))) {
      throw Object.assign(Error('Enter a distinct name for each person.'),{field:'people.'+i+'.name'});
    }
    seen.add(name.toLowerCase());
  });
  const common = {currency:s.currency,locale:s.locale,precision_mode:s.precision,remainder:s.remainder};
  if (s.cash && s.mode!=='trip') common.cash_increment = s.cash;
  const get = (path,params) => ({path:'/v1/'+path+'?'+new URLSearchParams({...common,...params}),method:'GET'});
  const post = (path,params) => ({path:'/v1/'+path,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...common,people,...params})});
  const recipients = row => keys.filter((_,i)=>!row.who.includes(i));
  if (s.mode==='equal') return get('split/equal',{total:s.total,people:names.length});
  if (s.mode==='shares') {
    const [path,field] = {weight:['shares','weights'],percent:['percent','percents'],fixed:['custom','amounts']}[s.split];
    const entries = s.people.map(p=>s.split==='fixed' && !p.fixed?'*':p[s.split]);
    return get('split/'+path,{total:s.total,[field]:entries.join(',')});
  }
  if (s.mode==='trip') {
    return post('settle',{prefer:s.prefer,fee_per_transfer:s.fee,base:s.currency,
      rates:Object.fromEntries(rateCodes().map(c=>[c,s.rates[c]??''])),
      payments:s.payments.map(p=>({payer:keys[p.payer],amount:p.amount,currency:p.currency,for:recipients(p)}))});
  }
  const round = s.increment ? {round_up:s.mode==='tip'?'1':true,increment:s.increment} : {};
  if (s.mode==='tip') {
    if (s.tipType==='percent' && s.tip.includes(',')) throw Error('Enter one tip percentage with a decimal point.');
    return get('tip',{amount:s.total,people:names.length,tax_mode:s.taxMode,tax_rate:s.tax,service_percent:s.service,
      service_order:s.order,tip_on:s.base,...(s.tipType==='amount'?{tip_amount:s.tip}:{percent:s.tipType==='none'?'0':s.tip}),...round});
  }
  const lineTax = s.taxMode === 'per_item';
  return post('split/itemized',{items:s.items.map(row=>({name:row.name,price:row.price,qty:row.qty,discount:{percent:row.discount},...(lineTax?{tax:{rate:row.tax,included:row.taxMode==='included'}}:{}),shared_by:recipients(row)})),
    extras:s.people.map((p,i)=>({person:keys[i],amount:p.extra})),discount:{percent:s.discount},
    ...(lineTax?{}:{tax:{rate:s.tax,included:s.taxMode==='included'}}),
    ...(s.receipt?{receipt_total:s.receipt,reconcile:s.reconcile}:{}),service_charge:{percent:s.service,order:s.order},
    tip:{on:s.base,[s.tipType==='amount'?'amount':'percent']:s.tipType==='none'?'0':s.tip},...round});
}
function displayResult(data) {
  const result = data.options?.[0] ?? data;
  const trip = !!result.balances;
  const rows = result.shares ?? result.people ?? result.balances;
  const count = new Intl.NumberFormat(state.locale);
  const warnings = [...(data.warnings ?? [])];
  if (data.locale_requested) warnings.push('Using '+data.locale+' for '+data.locale_requested+'.');
  if (result.receipt_total) warnings.push('Receipt difference '+result.receipt_difference.formatted+
    (result.reconcile==='allocate'?' allocated before cash rounding.':' reported only.'));
  let message = '', detail = '';
  if (trip) {
    const n = result.transfers.length;
    message = n ? count.format(n)+(n===1?' transfer':' transfers') : 'All settled';
    detail = '<p>In '+esc(result.currency)+' · Negative balances owe money.</p>';
    if (n) detail += '<ol>'+result.transfers.map(t=>'<li dir="auto">'+esc(t.sentence)+'</li>').join('')+'</ol>';
    if (result.total_fees.amount) detail += '<p>Sender fees · '+moneyText(result.total_fees)+'</p>';
    if (result.prefer==='fewest' && result.method!=='minimum_transfers') warnings.push('Large group. The transfer count may be above the minimum.');
    if (Object.keys(result.rates_used).length>1) warnings.push('Using supplied rates per '+result.base+' · '+Object.entries(result.rates_used).map(([c,r])=>c+' '+new Intl.NumberFormat(state.locale,{maximumFractionDigits:6}).format(r)).join(' / '));
  } else {
    message = result.total.formatted;
    detail = '<p>Split between '+count.format(rows.length)+' '+(rows.length===1?'person':'people')+'</p>';
    if (result.tax) detail += '<dl>'+[['Subtotal',result.subtotal??data.amount],['Discount',result.discount],...(result.added_tax?[['Tax included',result.included_tax],['Tax added',result.added_tax]]:[[result.tax_included?'Tax included':'Tax added',result.tax]]),['Service',result.service],['Tip',result.tip]].filter(([,v])=>v).map(([label,v])=>'<div><dt>'+label+'</dt><dd>'+moneyText(v)+'</dd></div>').join('')+'</dl>';
    if (result.round_up_adjustment?.amount) warnings.push('Tip includes '+result.round_up_adjustment.formatted+' to round up the total.');
    if (result.rounding_difference.amount) warnings.push('Cash rounding changed the total by '+result.rounding_difference.formatted+'.');
    if (rows.some(row=>row.extra_minor_unit)) warnings.push('Extra minor unit assigned to '+rows.filter(row=>row.extra_minor_unit).map(row=>state.people[rows.indexOf(row)].name).join(', ')+'.');
  }
  const cash = rows.some(r=>r.cash_adjustment?.amount);
  const table = '<table><thead><tr><th>Person</th>'+(cash?'<th>Cash ±</th>':'')+'<th>'+(trip?'Balance':'Pays')+'</th></tr></thead><tbody>'+
    rows.map((r,i)=>{
      const name = result.shares ? state.people[i].name : r.person+(r.id?' ('+r.id+')':'');
      return '<tr><td><span class="avatar" aria-hidden="true">'+esc(Array.from(name)[0]??'')+'</span><bdi>'+esc(name)+'</bdi></td>'+
        (cash?'<td>'+moneyText(r.cash_adjustment)+'</td>':'')+'<td>'+moneyText(r.total??r)+'</td></tr>';
    }).join('')+'</tbody><tfoot><tr><th colspan="'+(cash?2:1)+'">'+(trip?'Net balance':'Total')+'</th><td>'+
    (trip?moneyText({formatted:new Intl.NumberFormat(result.locale,{style:'currency',currency:result.currency}).format(0)}):moneyText(result.total))+'</td></tr></tfoot></table>';
  $('status').textContent = (trip?'Settlement':'Total to pay')+' · '+message;
  $('answer').innerHTML = '<div class="figure" dir="auto">'+esc(message)+'</div>'+detail+'<div class="scroll">'+table+'</div>'+
    '<p class="verified">'+((trip?result.settled:result.sums_match)?'✓ '+(trip?'All balances settle':'Shares add up'):'Check totals')+'</p>'+
    warnings.map(w=>'<p class="notice"><bdi dir="auto">'+esc(w)+'</bdi></p>').join('');
}
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
async function calculate(focus = false) {
  clearError();
  const locale = new Intl.Locale(state.locale);
  const rtl = ['Arab','Hebr','Thaa','Syrc','Adlm','Nkoo'].includes(locale.maximize().script);
  $('answer').dir = rtl ? 'rtl' : 'ltr';
  const ticket = ++serial;
  $('answer').replaceChildren();
  $('response').hidden = true;
  $('status').textContent = 'Calculating…';
  try {
    const {path,...init} = makeRequest();
    $('curl').textContent = 'curl '+quote(location.origin+path)+(init.body?" -H 'Content-Type: application/json' -d "+quote(init.body):'');
    const response = await fetch(location.origin + path,init);
    if (!response.headers.get('Content-Type')?.includes('application/json')) {
      throw Error('The service returned HTTP '+response.status+' without a JSON result. Please try again later.');
    }
    const data = await response.json();
    if (ticket!==serial) return;
    $('json').textContent = JSON.stringify(data,null,2);
    $('response').hidden = false;
    if (!response.ok) {
      showError(data.error.message,data.error.field,focus);
      return;
    }
    displayResult(data);
  } catch (error) {
    if (ticket===serial) showError(error.message || 'Could not calculate this bill.',error.field,focus);
  }
}
function activate(button) {
  state.mode = button.dataset.mode;
  if (state.mode==='tip' && state.taxMode==='per_item') state.taxMode='added';
  render();
  sync();
  calculate();
}
tabs.forEach((button,i)=>{
  button.onclick=()=>activate(button);
  button.onkeydown=e=>{
    const index = {ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[e.key];
    if(index===undefined) return;
    e.preventDefault();
    const target=tabs[(index+tabs.length)%tabs.length];
    target.focus();
    activate(target);
  };
});
$('form').onsubmit=e=>{e.preventDefault();sync();calculate(true);};
$('fields').oninput=e=>{
  const el=e.target;
  if(el.dataset.filter) {
    const selectEl=$(el.dataset.filter);
    const list=selectEl.dataset.key==='locale'?localeList:currencies;
    const matches=list.filter(([v,name])=>(name+' '+v).toLowerCase().includes(el.value.trim().toLowerCase()));
    selectEl.innerHTML=options(matches,lookup(selectEl.dataset.key));
    if (!matches.some(([v])=>v===lookup(selectEl.dataset.key))) {
      selectEl.insertAdjacentHTML('afterbegin','<option value="">'+(matches.length?'Choose a match':'No matches')+'</option>');
      selectEl.selectedIndex=0;
    }
    selectEl.required=true;
    return;
  }
  if(el.dataset.key && el.tagName==='INPUT') {
    change(el.dataset.key,el.value);
    sync();
    $('answer').replaceChildren();
  }
};
$('fields').onchange=e=>{
  const el=e.target;
  if(el.dataset.who) {
    const row=lookup(el.dataset.who);
    const i=Number(el.value);
    change(el.dataset.who,el.checked?row.filter(n=>n!==i):[...row,i]);
  } else if(el.tagName==='SELECT') {
    if(!el.value && el.required) return;
    if (el.dataset.key==='currency' && state.currency!==el.value) state.rates={};
    change(el.dataset.key,el.value);
    const redraw=['locale','split','tipType','taxMode','currency'].includes(el.dataset.key)||el.dataset.key.endsWith('.currency');
    if(redraw) {
      render();
      $(el.id)?.focus();
    }
  } else if(/^people\.\d+\.(name|id)$/.test(el.dataset.key)) {
    const i=Number(el.dataset.key.split('.')[1]);
    const label=participantLabel(state.people[i],i);
    $('fields').querySelectorAll('[data-who]').forEach(box=>{if(+box.value===i) box.parentNode.lastChild.textContent=label;});
    $('fields').querySelectorAll('select[data-key$=".payer"]').forEach(sel=>{sel.options[i].textContent=label;});
    $('fields').querySelectorAll('input[data-key^="people.'+i+'."]').forEach(field=>{
      if(!/\.(name|id)$/.test(field.dataset.key)) field.parentNode.firstChild.textContent=label+(field.dataset.key.endsWith('.extra')?' · extra':'');
    });
  } else return;
  sync();
  $('answer').replaceChildren();
};
$('fields').onclick=e=>{
  const {action:kind,i}=e.target.dataset;
  if(!kind) return;
  const index=Number(i);
  const list=kind.endsWith('person')?state.people:kind.endsWith('payment')?state.payments:state.items;
  if(kind.startsWith('remove')) {
    if(list.length===1) { $('status').textContent='Keep at least one entry.'; return; }
    list.splice(index,1);
    if(list===state.people) {
      [...state.items,...state.payments].forEach(row=>{row.who=row.who.filter(n=>n!==index).map(n=>n>index?n-1:n);});
      state.payments.forEach(p=>{p.payer=String(+p.payer===index?0:+p.payer>index?+p.payer-1:+p.payer);});
    }
  } else {
    const limit=state.mode==='items' && state.taxMode==='per_item'?64:list===state.people?(['trip','items'].includes(state.mode)?100:200):128;
    if(list.length>=limit) { $('status').textContent='Entry limit reached.'; return; }
    list.push(list===state.people?person('Person '+(list.length+1)):list===state.items?item('Item '+(list.length+1),'0'):payment('0','0',state.currency));
  }
  render();sync();$('answer').replaceChildren();
  const row = kind.startsWith('remove') ? Math.min(index,list.length-1) : list.length-1;
  const key = list===state.people?'people.'+row+'.name':list===state.items?'items.'+row+'.name':'payments.'+row+'.payer';
  $('field-'+key).focus();
  const focus=kind==='add-person'?'people.'+(list.length-1)+'.name':kind==='add-payment'?'payments.'+(list.length-1)+'.payer':kind==='add-item'?'items.'+(list.length-1)+'.name':'';
  const target=focus?document.querySelector('[data-key="'+focus+'"]'):document.querySelector('[data-action="add-'+kind.split('-')[1]+'"]');
  target?.focus();
};
document.querySelectorAll('[data-preset]').forEach(button=>button.onclick=()=>{
  state={...defaults(),...structuredClone(presets[button.dataset.preset])};
  render();sync();calculate();
  $('editor').scrollIntoView?.({block:'start'});
});
document.querySelectorAll('[data-copy]').forEach(button=>button.onclick=async()=>{
  let text;
  if(button.id==='share') {
    if (!window.confirm('This link includes names, amounts and details from the current bill. Anyone with the link can read them. It may stay in browser history. Copy this link?')) return;
    text=shareURL();
    if (text.length > 12000) {
      $('link-note').textContent='This bill exceeds the 12,000 character link limit.';
      return;
    }
  } else text=$(button.dataset.copy).textContent;
  const label=button.textContent;
  try { await navigator.clipboard.writeText(text);button.textContent='Copied'; }
  catch { button.textContent='Select and copy'; if(button.id!=='share') window.getSelection().selectAllChildren($(button.dataset.copy)); }
  setTimeout(()=>button.textContent=label,1800);
});
render();
if (restored) { sync(); if(saved===null) calculate(); }
else $('status').textContent='This link is incomplete. Check the form and calculate again.';
`;
