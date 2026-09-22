'use strict';

// Autenticação do painel com Firebase Auth. Exposto como window.auth para o
// script.js usar; mantido em arquivo próprio porque é a fronteira de segurança
// do painel e merece ser lido isolado.
window.auth = (() => {
  let usuario = null;
  let aoMudar = () => {};

  async function iniciar(callback) {
    aoMudar = callback;
    // A configuração vem do backend: são valores públicos, mas variam entre
    // ambientes — evita hardcode que quebraria no deploy.
    const resp = await fetch('/api/painel/config');
    if (!resp.ok) throw new Error('Não foi possível carregar a configuração do painel');

    firebase.initializeApp(await resp.json());
    // Sessão local: o operador não relogar a cada recarga durante o plantão.
    await firebase.auth().setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    firebase.auth().onAuthStateChanged((u) => {
      usuario = u;
      aoMudar(u ? u.email : null);
    });
  }

  async function entrar(email, senha) {
    await firebase.auth().signInWithEmailAndPassword(email, senha);
  }

  async function sair() {
    await firebase.auth().signOut();
  }

  // O SDK renova o token sozinho quando está perto de expirar; pedir a cada
  // chamada garante que um plantão longo não esbarre num token vencido.
  async function token() {
    if (!usuario) return null;
    return usuario.getIdToken();
  }

  // Cabeçalhos de toda chamada autenticada à API.
  async function cabecalhos(extras = {}) {
    const t = await token();
    return t ? { ...extras, Authorization: `Bearer ${t}` } : extras;
  }

  // Mensagens do Firebase são técnicas e em inglês; o operador lê isto com o
  // cliente esperando no portão.
  function mensagemDeErro(codigo) {
    switch (codigo) {
      case 'auth/invalid-email':
        return 'E-mail inválido.';
      case 'auth/user-disabled':
        return 'Esta conta foi desativada.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'E-mail ou senha incorretos.';
      case 'auth/too-many-requests':
        return 'Muitas tentativas. Aguarde alguns minutos.';
      case 'auth/network-request-failed':
        return 'Sem conexão. Verifique a internet.';
      default:
        return 'Não foi possível entrar. Tente de novo.';
    }
  }

  return { iniciar, entrar, sair, cabecalhos, mensagemDeErro };
})();
