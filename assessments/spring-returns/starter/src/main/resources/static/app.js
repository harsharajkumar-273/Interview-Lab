const desk = {
  list: '/api/orders',
  subtitle: 'Review purchased items and issue credits.',
  headers: ['Order line', 'Customer', 'Paid / unit', 'Remaining'],
  action: 'Issue refund', label: 'Units to return', default: '1',
  metrics: rows => [['Order lines', rows.length], ['Units sold', sum(rows, r=>r.quantity)], ['Returned', sum(rows, r=>r.returned)]],
  cells: r => [r.item, r.customer, display({ cents:r.unitCents-r.discountCents }), r.quantity-r.returned],
  details: r => '/api/returns/' + r.id,
  describe: r => r.units+' units · '+display(r)+' · '+r.requestId.slice(0,8),
  payload: value => ({units:Number(value), requestId:crypto.randomUUID()}),
  success: r => 'Refund issued · '+display(r)
};
const $ = selector => document.querySelector(selector);
const sum = (rows, read) => rows.reduce((n,row)=>n+read(row),0);
let rows = [], chosen;

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

async function request(url, body) {
  const method = body ? 'POST' : 'GET';
  const response = await fetch(url, body ? {
    method, headers:{'Content-Type':'application/json'}, body: JSON.stringify(body)
  } : {});
  const result = await response.json();
  const log = [method+' '+url+' → '+response.status, JSON.stringify(body), JSON.stringify(result,null,2)];
  $('#requests').textContent = (log.join('\n')+'\n\n'+$('#requests').textContent).slice(0,30000);
  if (!response.ok) throw Error(result.error || response.statusText);
  return result;
}

function render() {
  const term = $('#search').value.toLowerCase();
  $('tbody').replaceChildren();
  for (const row of rows) {
    const fields = desk.cells(row);
    if (![row.id,...fields].join(' ').toLowerCase().includes(term)) continue;
    const tr = document.createElement('tr');
    tr.tabIndex = 0;
    if (chosen === row.id) tr.className = 'active';
    fields.forEach((value,index)=>{
      const cell = element('td',value);
      if (!index) cell.append(element('small','#'+row.id));
      tr.append(cell);
    });
    tr.onclick = () => select(row.id).catch(error);
    tr.onkeydown = e => { if (e.key==='Enter') tr.click(); };
    $('tbody').append(tr);
  }
}

async function select(id) {
  chosen = id;
  const row = rows.find(r=>r.id===id);
  render();
  $('#selected').textContent = desk.cells(row)[0];
  $('#id').textContent = 'RECORD #'+id;
  $('#value').value = desk.default;
  $('output').textContent = '';
  $('#activity').textContent = 'Loading…';
  const entries = await request(desk.details(row));
  if (chosen !== id) return;
  $('#activity').replaceChildren(...entries.map(e=>element('p',desk.describe(e))));
  if (!entries.length) $('#activity').append(element('p','No activity yet.'));
}

async function reload() {
  rows = await request(desk.list);
  $('#metrics').replaceChildren(...desk.metrics(rows).map(([label,value])=>{
    const tile = element('div',label);
    tile.append(element('b',value));
    return tile;
  }));
  if (rows.length) await select(chosen || rows[0].id);
}

function error(e) {
  $('output').className = 'error';
  $('output').textContent = e.message;
}

$('form').onsubmit = async e => {
  e.preventDefault();
  $('#submit').disabled = true;
  try {
    const row = rows.find(r=>r.id===chosen);
    const response = await request(desk.details(row),desk.payload($('#value').value,row));
    await reload();
    $('output').className = '';
    $('output').textContent = desk.success(response);
  } catch(e) { error(e); }
  finally { $('#submit').disabled = false; }
};
$('#search').oninput = render;
$('#refresh').onclick = () => reload().catch(error);
$('#subtitle').textContent = desk.subtitle;
$('#label').textContent = desk.label;
$('#submit').textContent = desk.action;
const header = document.createElement('tr');
header.append(...desk.headers.map(text=>element('th',text)));
$('thead').append(header);
reload().catch(error);
