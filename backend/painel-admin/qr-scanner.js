'use strict';

// Leitor de QR pela câmera (html5-qrcode). Ao decodificar, chama window.validarCodigo.
(function () {
  let leitor = null;
  let ligada = false;
  let ultimo = { codigo: '', em: 0 };

  function debounced(codigo) {
    const agora = Date.now();
    // Evita revalidar o mesmo código em leituras seguidas (câmera lê ~10x/s).
    if (codigo === ultimo.codigo && agora - ultimo.em < 3000) return;
    ultimo = { codigo, em: agora };
    window.validarCodigo(codigo);
  }

  async function ligar(botao) {
    if (typeof Html5Qrcode === 'undefined') {
      alert('Biblioteca de leitura de QR não carregou (sem internet?). Use o campo de digitação.');
      return;
    }
    leitor = new Html5Qrcode('reader');
    try {
      await leitor.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (texto) => debounced(texto),
        () => {},
      );
      ligada = true;
      botao.textContent = 'Desligar câmera';
    } catch (err) {
      alert('Não foi possível acessar a câmera. Verifique a permissão ou use a digitação.');
      leitor = null;
    }
  }

  async function desligar(botao) {
    if (leitor) {
      try {
        await leitor.stop();
        await leitor.clear();
      } catch (_) {
        /* noop */
      }
      leitor = null;
    }
    ligada = false;
    botao.textContent = 'Ligar câmera';
  }

  document.addEventListener('DOMContentLoaded', () => {
    const botao = document.getElementById('toggle-cam');
    if (!botao) return;
    botao.addEventListener('click', () => {
      if (ligada) desligar(botao);
      else ligar(botao);
    });
  });
})();
