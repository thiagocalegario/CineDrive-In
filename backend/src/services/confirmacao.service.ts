import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { PLANOS } from '../config/planos.js';
import * as assinaturasRepo from './assinaturas.repo.js';
import * as carteirinhasRepo from './carteirinhas.repo.js';
import * as emailService from './email.service.js';

// Envia o e-mail de confirmação UMA única vez por assinatura (§6). Best-effort:
// falha só loga, nunca bloqueia o webhook (§10). Chamado no evento de pagamento,
// que é onde temos o e-mail do cliente.
export async function enviarSePrimeira(
  preapprovalId: string,
  email: string,
  nome: string,
): Promise<void> {
  try {
    const assinatura = await assinaturasRepo.buscar(preapprovalId);
    if (!assinatura || assinatura.email_confirmacao_enviado) {
      return;
    }

    const carteirinha = await carteirinhasRepo.buscarPorAssinatura(preapprovalId);
    if (!carteirinha) {
      // Carteirinha ainda não gerada (ordem de eventos) — tenta na próxima cobrança.
      return;
    }

    await emailService.enviarConfirmacaoAssinatura({
      para: email,
      nome,
      plano: PLANOS[assinatura.plano],
      numeroCarteirinha: carteirinha.numero_carteirinha,
      pdfUrl: carteirinha.pdf_url,
      linkSaldo: `${env.PUBLIC_BASE_URL}/saldo/${assinatura.id}`,
      linkDescadastro: `${env.PUBLIC_BASE_URL}/descadastro/${assinatura.id_cliente}`,
    });

    await assinaturasRepo.marcarConfirmacaoEnviada(preapprovalId);
  } catch (err) {
    logger.error({ err, preapproval: preapprovalId }, 'Falha ao enviar e-mail de confirmação (não bloqueia)');
  }
}
