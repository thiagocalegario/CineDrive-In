import { v4 as uuidv4 } from 'uuid';
import type { Assinatura, Carteirinha } from '../types/models.js';
import { gerarCodigoNumerico, formatarNumeroCarteirinha } from './carteirinha-codigos.js';
import { verPlano } from './plano-view.js';
import { gerarPdfCarteirinha } from './carteirinha-pdf.js';
import { uploadPdfCarteirinha } from './storage.service.js';
import * as carteirinhasRepo from './carteirinhas.repo.js';

type AssinaturaParaCarteirinha = Pick<
  Assinatura,
  'id' | 'plano' | 'acessos_disponiveis' | 'pessoas_por_acesso' | 'data_proximo_reset' | 'data_vencimento'
>;

// Gera a carteirinha de uma assinatura (§5.1 passo 8). Idempotente: se já
// existir carteirinha para a assinatura, não gera outra (retorna null).
export async function gerar(
  assinatura: AssinaturaParaCarteirinha,
  cliente: { id: string; nome: string },
): Promise<Carteirinha | null> {
  if (await carteirinhasRepo.existePorAssinatura(assinatura.id)) {
    return null;
  }

  const id = uuidv4();
  const qr_code = uuidv4(); // §12 — UUID v4, nunca sequencial
  const codigo_numerico = gerarCodigoNumerico();
  const ano = new Date().getFullYear();
  const seq = await carteirinhasRepo.proximoNumeroSequencial(ano);
  const numero_carteirinha = formatarNumeroCarteirinha(ano, seq);

  // Selo, cor, desconto e benefícios saíram daqui: agora vêm impressos na arte
  // de fundo, que é escolhida pelo `plano_id`.
  const plano = verPlano(assinatura.plano);
  const pdf = await gerarPdfCarteirinha({
    plano_id: assinatura.plano,
    nome: cliente.nome || 'Assinante',
    plano: plano.nome,
    numero_carteirinha,
    qr_code,
    codigo_numerico,
    acessos_disponiveis: assinatura.acessos_disponiveis,
    pessoas_por_acesso: assinatura.pessoas_por_acesso,
    data_proximo_reset: assinatura.data_proximo_reset,
    data_validade: assinatura.data_vencimento,
  });

  const pdf_url = await uploadPdfCarteirinha(id, pdf);

  const carteirinha: Carteirinha = {
    id,
    id_assinatura: assinatura.id,
    qr_code,
    codigo_numerico,
    pdf_url,
    numero_carteirinha,
    data_geracao: new Date(),
    ativa: true,
  };

  await carteirinhasRepo.criar(carteirinha);
  return carteirinha;
}
