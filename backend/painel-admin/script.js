'use strict';

const $ = (id) => document.getElementById(id);

// Quem é o operador vem do token verificado pelo Firebase, não de um campo
// que o próprio cliente preenche — é essa identidade que fica na auditoria.
let operadorAtual = '';

function mostrarApp() {
  $('setup').hidden = true;
  $('app').hidden = false;
  $('op-email').textContent = operadorAtual;
  $('codigo').focus();
}
function mostrarSetup() {
  $('app').hidden = true;
  $('setup').hidden = false;
  $('setup-email').focus();
}

function mostrarErroLogin(texto) {
  const el = $('setup-erro');
  el.textContent = texto || '';
  el.hidden = !texto;
}

// Sessão expirada ou revogada no meio do plantão: volta ao login em vez de
// deixar o operador clicando em algo que já não funciona.
async function tratarNaoAutorizado(resp) {
  if (resp.status !== 401 && resp.status !== 403) return false;
  await auth.sair();
  mostrarErroLogin('Sua sessão expirou. Entre de novo.');
  return true;
}

function escaparHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

function renderResultado(data) {
  const el = $('resultado');
  el.hidden = false;
  el.className = 'resultado ' + (data.autorizado ? 'ok' : 'bloqueado');

  const pessoas = data.pessoas === 1 ? '1 pessoa' : `${data.pessoas} pessoas`;
  let html = '';

  if (data.autorizado) {
    html += '<p class="selo">✓ AUTORIZADO</p>';
    html += `<p class="grande">Liberar ${pessoas}</p>`;
    if (typeof data.acessos_restantes === 'number') {
      html += `<p class="info">Acessos restantes no mês: <strong>${data.acessos_restantes}</strong></p>`;
    }
  } else {
    html += '<p class="selo">✕ BLOQUEADO</p>';
    html += `<p class="grande">${escaparHtml(data.motivo_bloqueio || 'Acesso negado')}</p>`;
  }

  // Desconto da lanchonete: o operador precisa ver na hora da entrada.
  if (data.autorizado && data.desconto_texto) {
    html += `<div class="alerta-desconto">🍿 ${escaparHtml(data.desconto_texto)}</div>`;
  }

  // Duplicidade bloqueia, mas o operador pode liberar a reentrada legítima
  // (o cliente saiu e voltou) ou consertar um escaneamento duplicado.
  if (data.duplicado_hoje && !data.autorizado) {
    html +=
      '<div class="alerta-dup">⚠ Esta carteirinha já entrou hoje.' +
      `<button type="button" class="btn btn-liberar" data-codigo="${escaparHtml(ultimoCodigo)}">Liberar assim mesmo</button></div>`;
  } else if (data.duplicado_hoje) {
    html += '<div class="alerta-dup">⚠ Segunda entrada do dia, liberada pelo operador.</div>';
  }

  const meta = [];
  if (data.titular) meta.push('Titular: ' + escaparHtml(data.titular));
  if (data.plano) meta.push('Plano: ' + escaparHtml(data.plano));
  if (data.numero_carteirinha) meta.push(escaparHtml(data.numero_carteirinha));
  if (meta.length) html += `<p class="meta">${meta.join(' &middot; ')}</p>`;

  el.innerHTML = html;

  const btnLiberar = el.querySelector('.btn-liberar');
  if (btnLiberar) {
    btnLiberar.addEventListener('click', () => {
      btnLiberar.disabled = true; // evita duplo clique debitar dois acessos
      validarCodigo(btnLiberar.dataset.codigo, true);
    });
  }

  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Guardado para o botão de liberar duplicidade repetir a mesma validação.
let ultimoCodigo = '';

// Exposta globalmente para o leitor de QR (qr-scanner.js) também chamar.
async function validarCodigo(codigo, permitirDuplicado = false) {
  codigo = (codigo || '').trim();
  if (!codigo) return;
  ultimoCodigo = codigo;

  // Contagem informada pelo operador (planos por veículo). Vazio = teto do plano.
  const campoPessoas = $('pessoas');
  const bruto = campoPessoas ? parseInt(campoPessoas.value, 10) : NaN;
  const pessoas = Number.isInteger(bruto) && bruto > 0 ? bruto : null;

  try {
    const resp = await fetch('/api/acessos/validar', {
      method: 'POST',
      headers: await auth.cabecalhos({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        codigo,
        ...(pessoas != null ? { pessoas } : {}),
        ...(permitirDuplicado ? { permitir_duplicado: true } : {}),
      }),
    });
    if (await tratarNaoAutorizado(resp)) return;
    const data = await resp.json();
    renderResultado(data);
    // Zera para o próximo carro não herdar a contagem deste.
    if (campoPessoas) campoPessoas.value = '';
  } catch (err) {
    renderResultado({ autorizado: false, motivo_bloqueio: 'Falha de conexão. Tente de novo.', pessoas: 0 });
  }
}
window.validarCodigo = validarCodigo;

// --- Consulta de carteirinha ---
function fmtData(iso) {
  return iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
}
function fmtDataHora(iso) {
  return iso
    ? new Date(iso).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';
}

function renderConsulta(d) {
  const el = $('consulta-resultado');
  el.hidden = false;

  if (!d.encontrada) {
    el.innerHTML = '<p class="vazio">Carteirinha não encontrada.</p>';
    return;
  }

  const f = d.frequencia || {};
  const linha = (rot, val) => `<div class="linha"><span>${rot}</span><span>${val}</span></div>`;
  const ultimos =
    (f.ultimos || [])
      .map(
        (a) =>
          `<div class="acesso-item"><span>${fmtDataHora(a.data_hora)}</span><span class="${
            a.status === 'autorizado' ? 'tag-ok' : 'tag-bloq'
          }">${a.status}${a.duplicado_hoje ? ' • dup' : ''}</span></div>`,
      )
      .join('') || '<div class="vazio">Nenhum acesso ainda.</div>';

  el.innerHTML = `
    <h3>${escaparHtml(d.titular || '—')} <span style="font-weight:400;font-size:13px;color:var(--suave)">${escaparHtml(d.numero_carteirinha || '')}</span></h3>
    ${linha('E-mail', escaparHtml(d.email || '—'))}
    ${linha('Plano', escaparHtml(d.plano || '—') + (d.status_assinatura ? ` (${escaparHtml(d.status_assinatura)})` : ''))}
    ${d.motivo_cancelamento ? linha('Motivo do cancelamento', escaparHtml(d.motivo_cancelamento)) : ''}
    ${linha('Acessos disponíveis', (d.acessos_disponiveis ?? '—') + (d.pessoas_por_acesso ? ` · ${d.pessoas_por_acesso} pessoa(s)/acesso` : ''))}
    ${linha('Validade', fmtData(d.data_vencimento))}
    ${linha('Próximo reset', fmtData(d.data_proximo_reset))}
    ${linha('Carteirinha', d.carteirinha_ativa ? 'ativa' : 'inativa')}
    <div class="bloco-titulo">Frequência de uso</div>
    <div class="freq-cards">
      <div class="freq-card"><b>${f.total ?? 0}</b><small>acessos</small></div>
      <div class="freq-card"><b>${f.autorizados ?? 0}</b><small>autorizados</small></div>
      <div class="freq-card"><b>${f.bloqueados ?? 0}</b><small>bloqueados</small></div>
    </div>
    ${linha('Primeiro acesso', fmtDataHora(f.primeiro_acesso))}
    ${linha('Último acesso', fmtDataHora(f.ultimo_acesso))}
    <div class="bloco-titulo">Últimos acessos</div>
    ${ultimos}
  `;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function consultarCarteirinha(numero) {
  numero = (numero || '').trim();
  if (!numero) return;
  try {
    const resp = await fetch('/api/clientes/buscar?carteirinha=' + encodeURIComponent(numero), {
      headers: await auth.cabecalhos(),
    });
    if (await tratarNaoAutorizado(resp)) return;
    renderConsulta(await resp.json());
  } catch (err) {
    renderConsulta({ encontrada: false });
  }
}

// --- Visão geral (dashboard) ---
function fmtMoeda(centavos) {
  return ((centavos || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function renderDashboard(d) {
  const el = $('dash-conteudo');
  el.hidden = false;
  const r = d.resumo || {};
  const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const porDia = r.por_dia_semana || [0, 0, 0, 0, 0, 0, 0];
  const maxDia = Math.max(1, ...porDia);
  const barras = porDia
    .map(
      (n, i) =>
        `<div class="dia"><div class="barra" style="height:${Math.round((n / maxDia) * 48) + 2}px" title="${n}"></div><small>${dias[i]}</small><b>${n}</b></div>`,
    )
    .join('');
  const kpi = (rot, val, cor = '') => `<div class="kpi"><b class="${cor}">${val}</b><small>${rot}</small></div>`;
  const carts =
    (d.carteirinhas || [])
      .map(
        (c) =>
          `<div class="cart-item" data-busca="${((c.numero || '') + ' ' + (c.titular || '')).toLowerCase()}">
            <div><strong>${escaparHtml(c.titular || '—')}</strong> <span class="cart-num">${escaparHtml(c.numero || '')}</span></div>
            <div class="cart-meta">${escaparHtml(c.plano || '—')} · ${escaparHtml(c.status_assinatura || '—')} · saldo ${c.acessos_disponiveis ?? '—'}${c.ativa ? '' : ' · inativa'}${c.ultimo_acesso ? ' · últ. ' + fmtDataHora(c.ultimo_acesso) : ''}</div>
          </div>`,
      )
      .join('') || '<div class="vazio" style="padding:12px">Nenhuma carteirinha ainda.</div>';

  el.innerHTML = `
    <div class="kpis">
      ${kpi('Assinantes ativos', r.assinantes_ativos ?? 0)}
      ${kpi('Receita mensal', fmtMoeda(r.receita_mensal_centavos))}
      ${kpi('Saldo baixo', r.carteirinhas_saldo_baixo ?? 0, (r.carteirinhas_saldo_baixo ?? 0) > 0 ? 'alerta' : '')}
      ${kpi('Entradas hoje', r.entradas_hoje ?? 0)}
      ${kpi('Entradas na semana', r.entradas_semana ?? 0)}
      ${kpi('Entradas no mês', r.entradas_mes ?? 0)}
    </div>
    <div class="bloco-titulo">Ativos por plano</div>
    <div class="plano-chips">
      <span class="chip">Individual <b>${r.por_plano?.individual ?? 0}</b></span>
      <span class="chip">Casal <b>${r.por_plano?.casal ?? 0}</b></span>
      <span class="chip">Família <b>${r.por_plano?.familia ?? 0}</b></span>
    </div>
    <div class="bloco-titulo">Entradas por dia da semana</div>
    <div class="semana">${barras}</div>
    <div class="bloco-titulo">Carteirinhas (${(d.carteirinhas || []).length})</div>
    <input id="cart-filtro" class="filtro" placeholder="Filtrar por nome ou número..." />
    <div class="cart-lista">${carts}</div>
  `;

  const filtro = $('cart-filtro');
  filtro.addEventListener('input', () => {
    const q = filtro.value.toLowerCase().trim();
    el.querySelectorAll('.cart-item').forEach((item) => {
      item.style.display = item.dataset.busca.includes(q) ? '' : 'none';
    });
  });
}

async function carregarDashboard() {
  const btn = $('dash-atualizar');
  btn.textContent = 'Carregando...';
  btn.disabled = true;
  try {
    const resp = await fetch('/api/painel/dashboard', { headers: await auth.cabecalhos() });
    if (await tratarNaoAutorizado(resp)) return;
    renderDashboard(await resp.json());
  } catch (err) {
    const el = $('dash-conteudo');
    el.hidden = false;
    el.innerHTML = '<div class="vazio" style="padding:12px">Falha ao carregar. Tente de novo.</div>';
  } finally {
    btn.textContent = 'Atualizar';
    btn.disabled = false;
  }
}

// --- Eventos ---
document.addEventListener('DOMContentLoaded', () => {
  // O Firebase decide quem está logado; a tela só reage.
  auth
    .iniciar((email) => {
      operadorAtual = email || '';
      if (email) mostrarApp();
      else mostrarSetup();
    })
    .catch(() => {
      mostrarSetup();
      mostrarErroLogin('Painel indisponível. Recarregue a página.');
    });

  $('setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = e.target.querySelector('button[type="submit"]');
    botao.disabled = true;
    mostrarErroLogin('');
    try {
      await auth.entrar($('setup-email').value.trim(), $('setup-senha').value);
      $('setup-senha').value = '';
    } catch (err) {
      mostrarErroLogin(auth.mensagemDeErro(err && err.code));
    } finally {
      botao.disabled = false;
    }
  });

  $('trocar').addEventListener('click', async () => {
    await auth.sair();
  });

  $('manual-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('codigo');
    await validarCodigo(input.value);
    input.value = '';
    input.focus();
  });

  $('consulta-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await consultarCarteirinha($('num-carteirinha').value);
  });

  $('dash-atualizar').addEventListener('click', carregarDashboard);

  $('hist-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await carregarHistorico();
  });
  $('hist-csv').addEventListener('click', baixarCsv);
});

// --- Histórico de acessos ---
function filtrosHistorico() {
  const p = new URLSearchParams();
  const campos = { inicio: 'hist-inicio', fim: 'hist-fim', plano: 'hist-plano', status: 'hist-status' };
  for (const [chave, id] of Object.entries(campos)) {
    const v = $(id).value;
    if (v) p.set(chave, v);
  }
  return p;
}

function renderHistorico(d) {
  const el = $('hist-conteudo');
  el.hidden = false;

  if (!d.acessos || !d.acessos.length) {
    el.innerHTML = '<p class="vazio">Nenhum acesso no período.</p>';
    return;
  }

  const linhas = d.acessos
    .map((a) => {
      const marcas = [];
      if (a.duplicado_hoje) marcas.push('2ª do dia');
      if (a.manual) marcas.push('manual');
      return `<tr>
        <td>${fmtDataHora(a.data_hora)}</td>
        <td>${escaparHtml(a.titular)}<br><small>${escaparHtml(a.numero_carteirinha)}</small></td>
        <td>${escaparHtml(a.plano)}</td>
        <td class="num">${a.pessoas}</td>
        <td><span class="${a.status === 'autorizado' ? 'tag-ok' : 'tag-bloq'}">${escaparHtml(a.status)}</span>
          ${a.motivo_bloqueio ? `<br><small>${escaparHtml(a.motivo_bloqueio)}</small>` : ''}
          ${marcas.length ? `<br><small>${escaparHtml(marcas.join(' · '))}</small>` : ''}</td>
        <td><small>${escaparHtml(a.operador)}</small></td>
      </tr>`;
    })
    .join('');

  el.innerHTML = `
    <p class="hist-resumo">${d.total} acesso(s) de ${fmtData(d.periodo.inicio)} a ${fmtData(d.periodo.fim)}</p>
    <div class="tabela-rolagem">
      <table class="tabela">
        <thead><tr><th>Quando</th><th>Quem</th><th>Plano</th><th>Pess.</th><th>Situação</th><th>Operador</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table>
    </div>`;
}

async function carregarHistorico() {
  const el = $('hist-conteudo');
  el.hidden = false;
  el.innerHTML = '<p class="vazio">Carregando…</p>';
  try {
    const resp = await fetch('/api/acessos?' + filtrosHistorico(), { headers: await auth.cabecalhos() });
    if (await tratarNaoAutorizado(resp)) return;
    if (!resp.ok) {
      el.innerHTML = '<p class="vazio">Não foi possível buscar. Confira as datas.</p>';
      return;
    }
    renderHistorico(await resp.json());
  } catch (err) {
    el.innerHTML = '<p class="vazio">Falha de conexão.</p>';
  }
}

// O token vai no cabeçalho, então um link comum não serve: o arquivo é
// buscado com fetch e o download dispara a partir do blob.
async function baixarCsv() {
  const botao = $('hist-csv');
  botao.disabled = true;
  try {
    const resp = await fetch('/api/acessos/export?' + filtrosHistorico(), {
      headers: await auth.cabecalhos(),
    });
    if (await tratarNaoAutorizado(resp)) return;
    if (!resp.ok) return;

    const nome =
      (resp.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'acessos.csv';
    const url = URL.createObjectURL(await resp.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
  } finally {
    botao.disabled = false;
  }
}
