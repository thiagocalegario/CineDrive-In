import { describe, it, expect } from 'vitest';
import { PLANOS, getPlano, isPlanoId, listPlanosAtivos } from '../src/config/planos.js';
import type { PlanoId } from '../src/types/models.js';

// Planos reais do Clube Cine Drive-In (§3). Os valores anuais anunciados
// (12/24/36/24 ingressos) são acessos_mes × 12 e servem de conferência.
const ESPERADO: Record<PlanoId, { acessos: number; pessoas: number; preco: number; desconto: number }> = {
  member: { acessos: 1, pessoas: 1, preco: 2090, desconto: 0 },
  fan: { acessos: 2, pessoas: 1, preco: 4790, desconto: 5 },
  lover: { acessos: 3, pessoas: 1, preco: 6890, desconto: 10 },
  drive: { acessos: 2, pessoas: 4, preco: 10590, desconto: 5 },
};

describe('configuração dos planos', () => {
  it('define os quatro planos do clube', () => {
    expect(Object.keys(PLANOS).sort()).toEqual(['drive', 'fan', 'lover', 'member']);
  });

  it.each(Object.entries(ESPERADO))('%s tem acessos, preço e desconto do anúncio', (id, e) => {
    const plano = PLANOS[id as PlanoId];
    expect(plano.acessos_mes).toBe(e.acessos);
    expect(plano.pessoas_por_acesso).toBe(e.pessoas);
    expect(plano.preco_centavos).toBe(e.preco);
    expect(plano.desconto_lanchonete_pct).toBe(e.desconto);
  });

  // `preco_centavos` é o valor FINAL cobrado do assinante — a taxa do Mercado
  // Pago já está embutida nele (ver §3). Nada pode somar nada por cima: o que
  // está aqui é o que vai no `transaction_amount` e o que o cliente vê.
  it('anuncia preços fechados, terminados em ,90', () => {
    for (const plano of Object.values(PLANOS)) {
      expect(plano.preco_centavos % 100).toBe(90);
    }
  });

  it('cobre um veículo de até 4 pessoas no DRIVE', () => {
    expect(PLANOS.drive.pessoas_por_acesso).toBe(4);
  });

  it('entrega um acesso por pessoa nos demais planos', () => {
    for (const id of ['member', 'fan', 'lover'] as PlanoId[]) {
      expect(PLANOS[id].pessoas_por_acesso).toBe(1);
    }
  });

  it('lista os benefícios de cada plano para carteirinha e e-mail', () => {
    for (const plano of Object.values(PLANOS)) {
      expect(plano.beneficios.length).toBeGreaterThan(0);
    }
  });

  // Os benefícios viram texto na carteirinha e no e-mail — são promessa escrita
  // ao cliente. Por isso são conferidos por plano, e não só pelo tamanho da
  // lista. Casamento por trecho: tolera ajuste de redação, pega benefício
  // ausente ou colocado no plano errado.
  const contem = (id: PlanoId, trecho: string): boolean =>
    PLANOS[id].beneficios.some((b) => b.includes(trecho));

  const TODOS = ['member', 'fan', 'lover', 'drive'] as PlanoId[];

  it.each(TODOS)('%s dá pré-venda de eventos e desconto em eventos', (id) => {
    expect(contem(id, 'Pré-venda exclusiva')).toBe(true);
    expect(contem(id, 'eventos e maratonas')).toBe(true);
  });

  // O Balde saiu dos benefícios: é brinde da operação, não do sistema, e não
  // aparece em nenhuma das artes aprovadas da carteirinha.
  it('não anuncia o voucher do Balde em nenhum plano', () => {
    for (const id of TODOS) expect(contem(id, 'Balde')).toBe(false);
  });

  it('dá o benefício de aniversário só no Fan e no Lover', () => {
    expect(contem('fan', 'aniversário')).toBe(true);
    expect(contem('lover', 'aniversário')).toBe(true);
    expect(contem('member', 'aniversário')).toBe(false);
    expect(contem('drive', 'aniversário')).toBe(false);
  });

  it('anuncia o desconto de lanchonete coerente com desconto_lanchonete_pct', () => {
    // O percentual existe como campo estruturado para a portaria conferir (§3);
    // o texto do anúncio não pode divergir dele.
    for (const id of TODOS) {
      const pct = PLANOS[id].desconto_lanchonete_pct;
      expect(contem(id, `${pct}% de desconto na lanchonete`)).toBe(pct > 0);
    }
  });

  it('reconhece os ids novos e rejeita os antigos', () => {
    expect(isPlanoId('drive')).toBe(true);
    expect(isPlanoId('individual')).toBe(false);
    expect(getPlano('lover')?.nome).toBe('Lover');
  });

  it('mantém os quatro planos ativos para venda', () => {
    expect(listPlanosAtivos()).toHaveLength(4);
  });
});
