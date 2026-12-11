import * as brevo from '@getbrevo/brevo';
import { getBrevo } from '../config/brevo.js';
import { env } from '../config/env.js';
import type { Plano } from '../types/models.js';

function escapeHtml(s: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return s.replace(/[&<>"']/g, (c) => map[c] ?? c);
}

function formatarPreco(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(d: Date): string {
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function formatarDataHora(d: Date): string {
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

// Resolve o destinatário final (§10). Se EMAIL_DEV_OVERRIDE estiver definida,
// TODO e-mail vai para ela — inclusive com NODE_ENV=production.
//
// O vínculo com o ambiente foi removido de propósito: a Fase 2 roda hospedada
// no Railway com NODE_ENV=production, porque `pino-pretty` é devDependency e o
// logger o carregaria em `development`, derrubando o arranque. Amarrar o
// redirecionamento ao ambiente obrigaria a escolher entre log que sobe e
// e-mail que não escapa.
//
// A proteção contra acidente deixa de ser o ambiente e passa a ser a variável:
// ela só existe se alguém a definir, e o arranque registra um aviso alto
// enquanto ela estiver ativa (ver avisoRedirecionamento, usado em server.ts).
// `nodeEnv` fica na assinatura porque os testes e a chamada o documentam.
export function destinatarioFinal(
  emailCliente: string,
  override: string | undefined,
  _nodeEnv: string,
): string {
  if (override) return override;
  return emailCliente;
}

// Aviso de arranque: produção com redirecionamento ligado é quase sempre
// engano, e é um engano silencioso — nenhum cliente recebe nada e ninguém
// descobre até alguém reclamar.
export function avisoRedirecionamento(
  override: string | undefined,
  nodeEnv: string,
): string | null {
  if (!override) return null;
  const alerta = nodeEnv === 'production' ? ' — CONFIRA se é isso mesmo' : '';
  return `EMAIL_DEV_OVERRIDE ativo: TODO e-mail vai para ${override}${alerta}`;
}

function montarTo(para: string, nome: string): Array<{ email: string; name?: string }> | null {
  const email = destinatarioFinal(para, env.EMAIL_DEV_OVERRIDE, env.NODE_ENV);
  if (!email) return null; // sem destinatário válido → não envia
  return [{ email, ...(nome ? { name: nome } : {}) }];
}

const CABECALHO = `
  <tr><td style="background:#0088C2;padding:20px 24px;">
    <span style="color:#ffffff;font-size:22px;font-weight:bold;letter-spacing:1px;">CINE DRIVE-IN</span>
    <div style="color:#cdeeff;font-size:11px;letter-spacing:2px;">CINEMA FORA DE SÉRIE</div>
  </td></tr>`;

function envelope(conteudo: string, rodape: string): string {
  return `<!doctype html>
<html lang="pt-BR"><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1A1A1A;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden;">
  ${CABECALHO}
  <tr><td style="padding:24px;">${conteudo}</td></tr>
  <tr><td style="padding:16px 24px;border-top:1px solid #eeeeee;font-size:11px;color:#9aa7b0;">${rodape}</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

// ---------- Confirmação de assinatura ----------

export interface ConfirmacaoAssinaturaParams {
  para: string;
  nome: string;
  plano: Plano;
  numeroCarteirinha: string;
  pdfUrl: string;
  linkSaldo: string;
  linkDescadastro: string;
}

export function montarHtmlConfirmacao(p: ConfirmacaoAssinaturaParams): string {
  const preco = formatarPreco(p.plano.preco_centavos);
  const saudacao = p.nome ? `Olá ${escapeHtml(p.nome)},` : 'Olá,';
  const beneficios = p.plano.beneficios.length
    ? `<ul style="margin:10px 0 0;padding-left:18px;color:#5A6B75;font-size:13px;">${p.plano.beneficios
        .map((b) => `<li>${escapeHtml(b)}</li>`)
        .join('')}</ul>`
    : '';
  const conteudo = `
    <h1 style="font-size:20px;margin:0 0 8px;">Assinatura confirmada!</h1>
    <p style="margin:0 0 16px;color:#5A6B75;font-size:14px;">${saudacao} sua assinatura está ativa. A sua carteirinha digital vai anexada a este e-mail.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ec;border-radius:8px;">
      <tr><td style="padding:14px 16px;">
        <strong style="color:#0088C2;font-size:15px;">Plano ${escapeHtml(p.plano.nome)}</strong><br>
        <span style="color:#5A6B75;font-size:13px;">${p.plano.acessos_mes} acesso(s)/mês &middot; ${p.plano.pessoas_por_acesso} pessoa(s) por acesso &middot; ${preco}/mês</span>
        ${beneficios}
      </td></tr>
    </table>
    <p style="margin:16px 0 0;font-size:13px;color:#5A6B75;">Apresente o QR Code da carteirinha (ou o código numérico) na entrada. <strong>Os acessos não acumulam:</strong> o saldo é renovado a cada mês e o que não for usado é perdido.</p>
    <p style="margin:20px 0 0;"><a href="${p.linkSaldo}" style="background:#0088C2;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:6px;font-size:14px;display:inline-block;">Ver meu saldo</a></p>`;
  const rodape = `Cine Drive-In &middot; Carteirinha ${escapeHtml(p.numeroCarteirinha)}<br>
    Não quer mais receber estes e-mails? <a href="${p.linkDescadastro}" style="color:#9aa7b0;">Descadastrar</a>.`;
  return envelope(conteudo, rodape);
}

export async function enviarConfirmacaoAssinatura(p: ConfirmacaoAssinaturaParams): Promise<void> {
  const to = montarTo(p.para, p.nome);
  if (!to) return;

  const email = new brevo.SendSmtpEmail();
  email.subject = 'Sua assinatura do Cine Drive-In está ativa';
  email.sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME };
  email.to = to;
  email.htmlContent = montarHtmlConfirmacao(p);
  email.attachment = [{ url: p.pdfUrl, name: `carteirinha-${p.numeroCarteirinha}.pdf` }];

  await getBrevo().sendTransacEmail(email);
}

// ---------- Confirmação de acesso (§5.2 passo 7) ----------

export interface ConfirmacaoAcessoParams {
  para: string;
  nome: string;
  plano: string;
  dataHora: Date;
  acessosRestantes: number;
  dataProximoReset: Date;
  linkDescadastro: string;
}

export function montarHtmlAcesso(p: ConfirmacaoAcessoParams): string {
  const saudacao = p.nome ? `Olá ${escapeHtml(p.nome)},` : 'Olá,';
  const alerta =
    p.acessosRestantes <= 1
      ? `<div style="margin:14px 0 0;padding:10px 12px;background:#fff4d6;color:#a06a00;border-radius:8px;font-size:14px;font-weight:600;">Atenção: resta apenas ${p.acessosRestantes} acesso neste mês.</div>`
      : '';
  const conteudo = `
    <h1 style="font-size:20px;margin:0 0 8px;">Entrada registrada</h1>
    <p style="margin:0 0 16px;color:#5A6B75;font-size:14px;">${saudacao} sua entrada foi registrada em <strong>${formatarDataHora(p.dataHora)}</strong>.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ec;border-radius:8px;">
      <tr><td style="padding:14px 16px;">
        <strong style="color:#0088C2;font-size:15px;">Plano ${escapeHtml(p.plano)}</strong><br>
        <span style="color:#5A6B75;font-size:13px;">Acessos restantes no mês: <strong>${p.acessosRestantes}</strong> &middot; Próximo reset: ${formatarData(p.dataProximoReset)}</span>
      </td></tr>
    </table>
    ${alerta}
    <p style="margin:16px 0 0;font-size:12px;color:#9aa7b0;">Os acessos não acumulam: o saldo é renovado a cada mês.</p>`;
  const rodape = `Cine Drive-In<br>
    Não quer mais receber estes e-mails? <a href="${p.linkDescadastro}" style="color:#9aa7b0;">Descadastrar</a>.`;
  return envelope(conteudo, rodape);
}

export async function enviarConfirmacaoAcesso(p: ConfirmacaoAcessoParams): Promise<void> {
  const to = montarTo(p.para, p.nome);
  if (!to) return;

  const email = new brevo.SendSmtpEmail();
  email.subject = 'Entrada registrada — Cine Drive-In';
  email.sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME };
  email.to = to;
  email.htmlContent = montarHtmlAcesso(p);

  await getBrevo().sendTransacEmail(email);
}

// ---------- Avisos de mudança no ciclo de vida ----------
// Disparados por TRANSIÇÃO de estado, nunca por estado: o webhook regrava o
// mesmo status a cada notificação repetida do Mercado Pago (ver webhook.service).

export interface AvisoPausaParams {
  para: string;
  nome: string;
  linkDescadastro: string;
}

export function montarHtmlPausa(p: AvisoPausaParams): string {
  const saudacao = p.nome ? `Olá ${escapeHtml(p.nome)},` : 'Olá,';
  const conteudo = `
    <h1 style="font-size:20px;margin:0 0 8px;">Não conseguimos renovar sua assinatura</h1>
    <p style="margin:0 0 16px;color:#5A6B75;font-size:14px;">${saudacao} a cobrança deste mês não foi aprovada, então seus ingressos ficam suspensos por enquanto.</p>
    <p style="margin:0 0 16px;font-size:14px;color:#5A6B75;"><strong>Nada foi perdido:</strong> assim que você atualizar o cartão no Mercado Pago, a cobrança é refeita e seus ingressos voltam automaticamente.</p>
    <p style="margin:16px 0 0;font-size:13px;color:#9aa7b0;">Se preferir, responda este e-mail que a gente ajuda.</p>`;
  const rodape = `Cine Drive-In<br>
    Não quer mais receber estes e-mails? <a href="${p.linkDescadastro}" style="color:#9aa7b0;">Descadastrar</a>.`;
  return envelope(conteudo, rodape);
}

export async function enviarAvisoPausa(p: AvisoPausaParams): Promise<void> {
  const to = montarTo(p.para, p.nome);
  if (!to) return;

  const email = new brevo.SendSmtpEmail();
  email.subject = 'Sua assinatura do Cine Drive-In está suspensa';
  email.sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME };
  email.to = to;
  email.htmlContent = montarHtmlPausa(p);

  await getBrevo().sendTransacEmail(email);
}

export interface AvisoCancelamentoParams {
  para: string;
  nome: string;
  /** Até quando a carteirinha ainda funciona — o período já pago. */
  validoAte: Date;
  linkDescadastro: string;
}

export function montarHtmlCancelamento(p: AvisoCancelamentoParams): string {
  const saudacao = p.nome ? `Olá ${escapeHtml(p.nome)},` : 'Olá,';
  const conteudo = `
    <h1 style="font-size:20px;margin:0 0 8px;">Assinatura cancelada</h1>
    <p style="margin:0 0 16px;color:#5A6B75;font-size:14px;">${saudacao} sua assinatura foi cancelada e não será mais renovada.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ec;border-radius:8px;">
      <tr><td style="padding:14px 16px;">
        <strong style="color:#0088C2;font-size:15px;">Sua carteirinha funciona até ${formatarData(p.validoAte)}</strong><br>
        <span style="color:#5A6B75;font-size:13px;">Você já pagou por este período, então pode usar os ingressos que ainda tem.</span>
      </td></tr>
    </table>
    <p style="margin:16px 0 0;font-size:13px;color:#5A6B75;">Quiser voltar, é só assinar de novo pelo site — você recebe uma carteirinha nova.</p>`;
  const rodape = `Cine Drive-In<br>
    Não quer mais receber estes e-mails? <a href="${p.linkDescadastro}" style="color:#9aa7b0;">Descadastrar</a>.`;
  return envelope(conteudo, rodape);
}

export async function enviarAvisoCancelamento(p: AvisoCancelamentoParams): Promise<void> {
  const to = montarTo(p.para, p.nome);
  if (!to) return;

  const email = new brevo.SendSmtpEmail();
  email.subject = 'Sua assinatura do Cine Drive-In foi cancelada';
  email.sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME };
  email.to = to;
  email.htmlContent = montarHtmlCancelamento(p);

  await getBrevo().sendTransacEmail(email);
}

export interface AvisoAcessosEsgotadosParams {
  para: string;
  nome: string;
  plano: string;
  dataProximoReset: Date;
  linkDescadastro: string;
}

export function montarHtmlAcessosEsgotados(p: AvisoAcessosEsgotadosParams): string {
  const saudacao = p.nome ? `Olá ${escapeHtml(p.nome)},` : 'Olá,';
  const conteudo = `
    <h1 style="font-size:20px;margin:0 0 8px;">Você usou seu último ingresso do mês</h1>
    <p style="margin:0 0 16px;color:#5A6B75;font-size:14px;">${saudacao} esperamos que tenha sido uma boa sessão.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ec;border-radius:8px;">
      <tr><td style="padding:14px 16px;">
        <strong style="color:#0088C2;font-size:15px;">Novos ingressos em ${formatarData(p.dataProximoReset)}</strong><br>
        <span style="color:#5A6B75;font-size:13px;">Plano ${escapeHtml(p.plano)} &middot; sua carteirinha continua a mesma</span>
      </td></tr>
    </table>
    <p style="margin:16px 0 0;font-size:12px;color:#9aa7b0;">Os acessos não acumulam: o saldo é renovado a cada mês.</p>`;
  const rodape = `Cine Drive-In<br>
    Não quer mais receber estes e-mails? <a href="${p.linkDescadastro}" style="color:#9aa7b0;">Descadastrar</a>.`;
  return envelope(conteudo, rodape);
}

export async function enviarAvisoAcessosEsgotados(p: AvisoAcessosEsgotadosParams): Promise<void> {
  const to = montarTo(p.para, p.nome);
  if (!to) return;

  const email = new brevo.SendSmtpEmail();
  email.subject = 'Seus ingressos do mês acabaram — Cine Drive-In';
  email.sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME };
  email.to = to;
  email.htmlContent = montarHtmlAcessosEsgotados(p);

  await getBrevo().sendTransacEmail(email);
}

export interface AvisoRenovacaoParams {
  para: string;
  nome: string;
  plano: string;
  /** Ingressos do plano liberados para o novo mês. */
  acessos: number;
  dataProximoReset: Date;
  linkDescadastro: string;
}

function blocoIngressos(acessos: number, plano: string, proximoReset: Date): string {
  const ingressos = acessos === 1 ? '1 ingresso' : `${acessos} ingressos`;
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ec;border-radius:8px;">
      <tr><td style="padding:14px 16px;">
        <strong style="color:#0088C2;font-size:15px;">${ingressos} liberados</strong><br>
        <span style="color:#5A6B75;font-size:13px;">Plano ${escapeHtml(plano)} &middot; próxima renovação em ${formatarData(proximoReset)}</span>
      </td></tr>
    </table>`;
}

export function montarHtmlRenovacao(p: AvisoRenovacaoParams): string {
  const saudacao = p.nome ? `Olá ${escapeHtml(p.nome)},` : 'Olá,';
  const conteudo = `
    <h1 style="font-size:20px;margin:0 0 8px;">Pagamento recebido</h1>
    <p style="margin:0 0 16px;color:#5A6B75;font-size:14px;">${saudacao} sua assinatura foi renovada e os ingressos deste mês já estão disponíveis.</p>
    ${blocoIngressos(p.acessos, p.plano, p.dataProximoReset)}
    <p style="margin:16px 0 0;font-size:12px;color:#9aa7b0;">Os acessos não acumulam: o que não for usado neste mês é perdido.</p>`;
  const rodape = `Cine Drive-In<br>
    Não quer mais receber estes e-mails? <a href="${p.linkDescadastro}" style="color:#9aa7b0;">Descadastrar</a>.`;
  return envelope(conteudo, rodape);
}

export async function enviarAvisoRenovacao(p: AvisoRenovacaoParams): Promise<void> {
  const to = montarTo(p.para, p.nome);
  if (!to) return;

  const email = new brevo.SendSmtpEmail();
  email.subject = 'Assinatura renovada — seus ingressos do mês chegaram';
  email.sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME };
  email.to = to;
  email.htmlContent = montarHtmlRenovacao(p);

  await getBrevo().sendTransacEmail(email);
}

// Reativação tem texto próprio: este cliente ficou bloqueado e pode ter ido ao
// cinema à toa, então o e-mail reconhece isso em vez de só anunciar ingressos.
export function montarHtmlReativacao(p: AvisoRenovacaoParams): string {
  const saudacao = p.nome ? `Olá ${escapeHtml(p.nome)},` : 'Olá,';
  const conteudo = `
    <h1 style="font-size:20px;margin:0 0 8px;">Tudo certo com seu pagamento</h1>
    <p style="margin:0 0 16px;color:#5A6B75;font-size:14px;">${saudacao} a cobrança foi aprovada e sua assinatura voltou a funcionar. Desculpe o transtorno se você chegou a ser barrado na entrada.</p>
    ${blocoIngressos(p.acessos, p.plano, p.dataProximoReset)}
    <p style="margin:16px 0 0;font-size:13px;color:#5A6B75;">É só apresentar a mesma carteirinha de sempre — ela continua valendo.</p>`;
  const rodape = `Cine Drive-In<br>
    Não quer mais receber estes e-mails? <a href="${p.linkDescadastro}" style="color:#9aa7b0;">Descadastrar</a>.`;
  return envelope(conteudo, rodape);
}

export async function enviarAvisoReativacao(p: AvisoRenovacaoParams): Promise<void> {
  const to = montarTo(p.para, p.nome);
  if (!to) return;

  const email = new brevo.SendSmtpEmail();
  email.subject = 'Sua assinatura do Cine Drive-In voltou a funcionar';
  email.sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME };
  email.to = to;
  email.htmlContent = montarHtmlReativacao(p);

  await getBrevo().sendTransacEmail(email);
}
