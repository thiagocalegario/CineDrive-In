import { describe, it, expect } from 'vitest';
import { verPlano } from '../src/services/plano-view.js';

describe('verPlano', () => {
  it('traduz o id do plano no nome de exibição', () => {
    expect(verPlano('lover').nome).toBe('Lover');
  });

  it('anuncia o desconto da lanchonete de quem tem', () => {
    expect(verPlano('lover').desconto_texto).toBe('10% OFF na lanchonete');
    expect(verPlano('fan').desconto_texto).toBe('5% OFF na lanchonete');
  });

  it('não anuncia desconto para plano sem benefício na lanchonete', () => {
    expect(verPlano('member').desconto_lanchonete_pct).toBe(0);
    expect(verPlano('member').desconto_texto).toBeNull();
  });

  it('entrega os benefícios do plano para carteirinha e e-mail', () => {
    expect(verPlano('drive').beneficios).toContain(
      '2 entradas por mês para um veículo com até 4 pessoas',
    );
  });

  it('degrada sem quebrar quando o plano é desconhecido', () => {
    const v = verPlano('plano-que-nao-existe');
    expect(v.nome).toBe('plano-que-nao-existe');
    expect(v.desconto_texto).toBeNull();
    expect(v.beneficios).toEqual([]);
  });
});
