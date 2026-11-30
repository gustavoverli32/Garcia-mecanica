import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const dir = 'src/legacy/source';
const files = (await readdir(dir)).filter(n => /^(0[4-9]|1[01])-.*\.js$/.test(n)).sort();
const source = (await Promise.all(files.map(n => readFile(`${dir}/${n}`, 'utf8')))).join('\n');
const Component = new Function('DCLogic', `${source}\nreturn Component;`)(class {});

function fixture({ failWrite = 0 } = {}) {
  const tables = {
    ordens: [{ id: 1, cliente_id: 1, valor: 300, valor_pago: 200, status_pagamento: 'Parcial', status: 'Concluída', data: '2026-11-30', hora: '09:00:00', veiculo: 'Corolla', servico: 'Revisão', observacoes: 'Observação antiga' }],
    faturamentos: [
      { id: 10, os_id: 1, cliente_id: 1, valor: 120, forma: 'Pix', status: 'Pago', data: '2026-11-29' },
      { id: 11, os_id: 1, cliente_id: 1, valor: 80, forma: 'Dinheiro', status: 'Pago', data: '2026-11-30' },
      { id: 99, os_id: 99, cliente_id: 99, valor: 999, forma: 'Pix', status: 'Pago', data: '2026-11-30' },
    ],
  };
  const app = new Component();
  app.state = { ...structuredClone(tables), clientes: [{ id: 1, nome: 'Cliente A' }, { id: 2, nome: 'Cliente B' }] };
  app._edicaoOSOriginal = structuredClone(tables.ordens[0]);
  app._pagamentosEdicaoOS = { os: structuredClone(tables.ordens[0]), receitas: structuredClone(tables.faturamentos.slice(0, 2)) };
  app.setState = (patch, cb) => { Object.assign(app.state, patch); cb?.(); };
  app._render = () => {};
  const writes = [];
  let attempts = 0;
  app._db = { from(table) {
    let patch;
    const filters = [];
    const query = {
      select() { return query; },
      update(value) { patch = value; return query; },
      eq(k, v) { filters.push(r => r[k] === v); return query; },
      is(k, v) { filters.push(r => (r[k] ?? null) === v); return query; },
      then(resolve, reject) {
        const rows = tables[table].filter(r => filters.every(f => f(r)));
        if (patch && ++attempts === failWrite) return Promise.resolve({ error: { message: 'Falha simulada' }, data: null }).then(resolve, reject);
        if (patch) { writes.push({ table, ids: rows.map(r => r.id), patch: structuredClone(patch) }); rows.forEach(r => Object.assign(r, patch)); }
        return Promise.resolve({ error: null, data: structuredClone(rows) }).then(resolve, reject);
      },
    };
    return query;
  } };
  return { app, tables, writes };
}

const orderPatch = changes => ({ cliente_id: 1, valor: 300, data: '2026-11-30', veiculo: 'Corolla', status: 'Concluída', observacoes: '', ...changes });
const paymentPatch = changes => ({ valor: 120, forma: 'Pix', data: '2026-11-29', status: 'Pago', ...changes });

test('editar etapa e limpar observações preserva recebimentos da OS concluída', async () => {
  const { app, tables } = fixture();
  await app._persistirEdicaoOS(1, orderPatch({ status: 'Aguardando Pagamento' }));
  assert.equal(tables.ordens[0].valor_pago, 200);
  assert.equal(tables.ordens[0].status_pagamento, 'Parcial');
  assert.equal(tables.ordens[0].observacoes, '');
  assert.equal(tables.faturamentos.length, 3);
});

test('edição só conclui depois de atualizar o estado usado pelos detalhes', async () => {
  const { app } = fixture();
  app.setState = (patch, cb) => setTimeout(() => { Object.assign(app.state, patch); cb(); }, 0);
  await app._persistirPagamentoEditadoOS(10, paymentPatch({ valor: 100 }));
  assert.equal(app.state.ordens[0].valor_pago, 180);
  assert.equal(app.state.faturamentos[0].valor, 100);
});

test('total dos serviços aceita centavos com vírgula e não apaga total ao digitar valor inválido', () => {
  const { app } = fixture();
  const input = { value: '250.00' };
  const amounts = [{ value: '100,50' }, { value: '20,25' }];
  const previous = globalThis.document;
  globalThis.document = { querySelectorAll: () => amounts, getElementById: () => input };
  try {
    app._calcEditTotal();
    assert.equal(input.value, '120.75');
    amounts[0].value = 'inválido';
    app._calcEditTotal();
    assert.equal(input.value, '120.75');
  } finally { globalThis.document = previous; }
});

test('trocar cliente atualiza apenas receitas vinculadas à OS', async () => {
  const { app, tables } = fixture();
  const other = structuredClone(tables.faturamentos[2]);
  await app._persistirEdicaoOS(1, orderPatch({ cliente_id: 2 }));
  assert.equal(tables.ordens[0].cliente_id, 2);
  assert.deepEqual(tables.faturamentos.slice(0, 2).map(f => f.cliente_id), [2, 2]);
  assert.deepEqual(tables.faturamentos[2], other);
});

test('não reduz total abaixo do recebido nem sobrescreve OS alterada em outra tela', async () => {
  const { app, tables, writes } = fixture();
  await assert.rejects(app._persistirEdicaoOS(1, orderPatch({ valor: 199 })), /Corrija os pagamentos/);
  tables.ordens[0].observacoes = 'Alteração de outra pessoa';
  await assert.rejects(app._persistirEdicaoOS(1, orderPatch({})), /atualizada/);
  assert.equal(writes.length, 0);
});

test('corrigir pagamento altera receita existente e recalcula saldo sem reabrir OS', async () => {
  const { app, tables, writes } = fixture();
  await app._persistirPagamentoEditadoOS(10, paymentPatch({ valor: 220, forma: 'Cartão', data: '2026-11-30' }));
  assert.equal(tables.faturamentos.length, 3);
  assert.equal(tables.faturamentos[0].valor, 220);
  assert.equal(tables.faturamentos[0].forma, 'Cartão');
  assert.equal(tables.ordens[0].valor_pago, 300);
  assert.equal(tables.ordens[0].status_pagamento, 'Pago');
  assert.equal(tables.ordens[0].status, 'Concluída');
  assert.deepEqual(writes.map(w => w.table), ['faturamentos', 'ordens']);
});

test('pagamento pendente sai da soma recebida sem apagar o lançamento', async () => {
  const { app, tables } = fixture();
  await app._persistirPagamentoEditadoOS(10, paymentPatch({ status: 'Pendente' }));
  assert.equal(tables.ordens[0].valor_pago, 80);
  assert.equal(tables.faturamentos[0].status, 'Pendente');
  assert.equal(tables.faturamentos.length, 3);
});

test('dashboard deixa de contar recebimento corrigido para pendente', () => {
  const app = new Component();
  const date = new Date();
  const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
  app.state = { page: 'dashboard', ordens: [], clientes: [], despesas: [], recomendacoesIA: [], faturamentos: [
    { data: today, valor: 200, forma: 'Pix', status: 'Pago' },
    { data: today, valor: 100, forma: 'Cartão', status: 'Pendente' },
  ] };
  const el = { innerHTML: '' };
  const previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'main-content' ? el : null };
  try {
    app._render();
    assert.ok(el.innerHTML.includes(app._fmt(200)));
    assert.ok(!el.innerHTML.includes(app._fmt(300)));
    assert.match(el.innerHTML, /PIX/);
    assert.match(el.innerHTML, /100%/);
  } finally { globalThis.document = previous; }
});

test('falha ao atualizar saldo reverte a correção do pagamento', async () => {
  const { app, tables } = fixture({ failWrite: 2 });
  await assert.rejects(app._persistirPagamentoEditadoOS(10, paymentPatch({ valor: 100 })), /não foi concluída/);
  assert.equal(tables.faturamentos[0].valor, 120);
  assert.equal(tables.ordens[0].valor_pago, 200);
});

test('falha na troca de cliente reverte receitas já alteradas', async () => {
  const { app, tables } = fixture({ failWrite: 3 });
  await assert.rejects(app._persistirEdicaoOS(1, orderPatch({ cliente_id: 2 })), /não foi concluída/);
  assert.equal(tables.ordens[0].cliente_id, 1);
  assert.deepEqual(tables.faturamentos.slice(0, 2).map(f => f.cliente_id), [1, 1]);
});

test('valida valor, vínculo e alterações concorrentes antes de corrigir pagamento', async () => {
  const { app, tables, writes } = fixture();
  await assert.rejects(app._persistirPagamentoEditadoOS(10, paymentPatch({ valor: 221 })), /ultrapassar/);
  await assert.rejects(app._persistirPagamentoEditadoOS(99, paymentPatch({})), /não pertence/);
  await assert.rejects(app._persistirPagamentoEditadoOS(10, paymentPatch({ valor: 'abc' })), /Valor do pagamento/);
  tables.faturamentos[1].valor = 85;
  await assert.rejects(app._persistirPagamentoEditadoOS(10, paymentPatch({})), /outra tela/);
  assert.equal(writes.length, 0);
});

test('valores brasileiros são lidos sem truncar centavos e datas inválidas são recusadas', () => {
  const { app } = fixture();
  assert.equal(app._valorEdicaoOS('1.234,56', 'Valor'), 1234.56);
  for (const value of ['', '-1', '1.001', 'Infinity']) assert.throws(() => app._valorEdicaoOS(value, 'Valor'));
  assert.throws(() => app._dataEdicaoOS('2026-02-30'));
});
