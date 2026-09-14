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

  // A carteirinha é conferida de relance na portaria: cor e selo identificam
  // o plano antes de qualquer leitura (§6).
  it('dá uma cor própria a cada plano', () => {
    const cores = ['member', 'fan', 'lover', 'drive'].map((id) => verPlano(id).cor);
    expect(new Set(cores).size).toBe(4);
    for (const cor of cores) expect(cor).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('mantém o azul da marca no plano de entrada', () => {
    expect(verPlano('member').cor).toBe('#0088C2');
  });

  it('usa o nome do plano em caixa alta como selo', () => {
    expect(verPlano('drive').selo).toBe('DRIVE');
    expect(verPlano('lover').selo).toBe('LOVER');
  });

  it('cai no azul da marca quando o plano é desconhecido', () => {
    expect(verPlano('xpto').cor).toBe('#0088C2');
  });
});
