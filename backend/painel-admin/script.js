'use strict';

const CHAVE_OPERADOR = 'cdi_operador';

const $ = (id) => document.getElementById(id);

function getOperador() {
  return localStorage.getItem(CHAVE_OPERADOR) || '';
}
function setOperador(email) {
  localStorage.setItem(CHAVE_OPERADOR, email);
}

function mostrarApp() {
  $('setup').hidden = true;
  $('app').hidden = false;
  $('op-email').textContent = getOperador();
  $('codigo').focus();
}
function mostrarSetup() {
  $('app').hidden = true;
  $('setup').hidden = false;
  $('setup-email').focus();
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

  if (data.duplicado_hoje) {
    html +=
      '<div class="alerta-dup">⚠ Já houve um acesso hoje com esta carteirinha. Confira antes de liberar.</div>';
  }

  const meta = [];
  if (data.titular) meta.push('Titular: ' + escaparHtml(data.titular));
  if (data.plano) meta.push('Plano: ' + escaparHtml(data.plano));
  if (data.numero_carteirinha) meta.push(escaparHtml(data.numero_carteirinha));
  if (meta.length) html += `<p class="meta">${meta.join(' &middot; ')}</p>`;

  el.innerHTML = html;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Exposta globalmente para o leitor de QR (qr-scanner.js) também chamar.
async function validarCodigo(codigo) {
  codigo = (codigo || '').trim();
  if (!codigo) return;

  try {
    const resp = await fetch('/api/acessos/validar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-operator-email': getOperador(),
      },
      body: JSON.stringify({ codigo }),
    });
    const data = await resp.json();
    renderResultado(data);
  } catch (err) {
    renderResultado({ autorizado: false, motivo_bloqueio: 'Falha de conexão. Tente de novo.', pessoas: 0 });
  }
}
window.validarCodigo = validarCodigo;

// --- Eventos ---
document.addEventListener('DOMContentLoaded', () => {
  if (getOperador()) mostrarApp();
  else mostrarSetup();

  $('setup-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = $('setup-email').value.trim();
    if (email) {
      setOperador(email);
      mostrarApp();
    }
  });

  $('trocar').addEventListener('click', () => {
    localStorage.removeItem(CHAVE_OPERADOR);
    mostrarSetup();
  });

  $('manual-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('codigo');
    await validarCodigo(input.value);
    input.value = '';
    input.focus();
  });
});
