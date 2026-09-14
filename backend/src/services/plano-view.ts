import { getPlano } from '../config/planos.js';
import { COR_PRIMARIA, COR_POR_PLANO } from '../config/branding.js';

// Apresentação do plano para carteirinha, painel e e-mail. Um lugar só para
// traduzir o id gravado na assinatura (`fan`) no que o cliente e o operador
// leem (`Fan`, `5% OFF na lanchonete`).
export interface PlanoView {
  nome: string;
  /** Nome em caixa alta, para o selo da carteirinha. */
  selo: string;
  /** Cor de destaque do plano, usada no selo e nos detalhes da carteirinha. */
  cor: string;
  desconto_lanchonete_pct: number;
  /** Texto pronto do desconto, ou `null` quando o plano não dá desconto. */
  desconto_texto: string | null;
  beneficios: string[];
}

export function verPlano(planoId: string): PlanoView {
  const plano = getPlano(planoId);
  if (!plano) {
    // Assinatura antiga ou plano removido: mostra o id cru em vez de quebrar.
    return {
      nome: planoId,
      selo: planoId.toUpperCase(),
      cor: COR_PRIMARIA,
      desconto_lanchonete_pct: 0,
      desconto_texto: null,
      beneficios: [],
    };
  }

  const pct = plano.desconto_lanchonete_pct;
  return {
    nome: plano.nome,
    selo: plano.nome.toUpperCase(),
    cor: COR_POR_PLANO[plano.id],
    desconto_lanchonete_pct: pct,
    desconto_texto: pct > 0 ? `${pct}% OFF na lanchonete` : null,
    beneficios: plano.beneficios,
  };
}
