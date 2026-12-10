// Taxa do Mercado Pago sobre cobrança recorrente no cartão.
//
// Ela é cobrada DO CINEMA: o MP desconta o percentual de cada cobrança antes de
// repassar. O repasse integral (decisão da cliente) faz o assinante pagar o
// suficiente para o cinema receber a mensalidade cheia.
//
// A conta é DIVIDIR por (1 - taxa), nunca multiplicar por (1 + taxa): a taxa
// incide também sobre o valor aumentado. Somando 4,99% em R$ 19,90 cobra-se
// R$ 20,89 e sobram R$ 19,85 — R$ 0,05 a menos, em todo assinante, todo mês, e
// proporcional ao preço (no Drive o buraco é de R$ 0,24 por cobrança).
//
// O valor depende do CONTRATO da conta e do prazo de recebimento escolhido no
// Mercado Pago (quanto mais rápido o repasse, maior a taxa). Alterar este
// número exige atualizar os quatro planos no MP — eles guardam o valor fechado,
// não a fórmula. Use `npm run criar-planos` para ver os totais resultantes.
export const TAXA_MERCADO_PAGO_PCT = 4.99;

export interface PrecoComTaxa {
  /** O que o cinema recebe: o preço anunciado do plano. */
  mensalidade_centavos: number;
  /** O repasse da taxa, para exibir a quebra ao cliente. */
  taxa_centavos: number;
  /** O que o cliente paga e o que vai no `transaction_amount` do MP. */
  total_centavos: number;
}

export function calcularPrecoComTaxa(
  precoCentavos: number,
  taxaPct: number = TAXA_MERCADO_PAGO_PCT,
): PrecoComTaxa {
  if (taxaPct >= 100 || taxaPct < 0) {
    // Dividir por zero ou por negativo devolveria um total absurdo ou negativo,
    // que seguiria calado até virar o valor de cobrança de um cliente real.
    throw new RangeError(`alíquota inválida: ${taxaPct}% — precisa estar entre 0 e 100`);
  }

  const total = Math.round(precoCentavos / (1 - taxaPct / 100));
  return {
    mensalidade_centavos: precoCentavos,
    taxa_centavos: total - precoCentavos,
    total_centavos: total,
  };
}
