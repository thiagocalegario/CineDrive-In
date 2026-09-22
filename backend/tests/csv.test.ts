import { describe, it, expect } from 'vitest';
import { montarCsv, BOM_UTF8 } from '../src/services/csv.js';

describe('montarCsv', () => {
  it('separa colunas por ponto e vírgula (Excel em português)', () => {
    const csv = montarCsv(['data', 'titular'], [['2026-09-21', 'Fulano']]);
    expect(csv).toContain('data;titular');
    expect(csv).toContain('2026-09-21;Fulano');
  });

  // Sem a marca de codificação o Excel pt-BR mostra "Maçã" como "MaÃ§Ã£".
  it('começa com a marca de codificação UTF-8', () => {
    expect(montarCsv(['a'], [['x']]).startsWith(BOM_UTF8)).toBe(true);
  });

  // O motivo de bloqueio contém travessão e pode ganhar pontuação a qualquer
  // momento; um ponto e vírgula solto quebraria as colunas de todas as linhas.
  it('protege campo que contém o próprio separador', () => {
    const csv = montarCsv(['motivo'], [['Pagamento pendente; atualize o cartão']]);
    expect(csv).toContain('"Pagamento pendente; atualize o cartão"');
  });

  it('protege campo com quebra de linha', () => {
    const csv = montarCsv(['obs'], [['linha um\nlinha dois']]);
    expect(csv).toContain('"linha um\nlinha dois"');
  });

  it('dobra as aspas dentro de um campo protegido', () => {
    const csv = montarCsv(['nome'], [['Fulano "Teste" Silva']]);
    expect(csv).toContain('"Fulano ""Teste"" Silva"');
  });

  it('deixa passar campo simples sem aspas desnecessárias', () => {
    expect(montarCsv(['nome'], [['Fulano']])).toContain('\nFulano');
  });

  it('usa quebra de linha do Windows, que o Excel espera', () => {
    expect(montarCsv(['a', 'b'], [['1', '2']])).toContain('a;b\r\n1;2');
  });

  it('trata valor ausente como campo vazio', () => {
    const csv = montarCsv(['a', 'b'], [['x', undefined]]);
    expect(csv).toContain('x;');
  });

  it('gera só o cabeçalho quando não há linhas', () => {
    const csv = montarCsv(['a', 'b'], []);
    expect(csv).toBe(`${BOM_UTF8}a;b\r\n`);
  });
});
