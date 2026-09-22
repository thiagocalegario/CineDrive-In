// Geração de CSV para o Excel em português.
//
// Duas escolhas que parecem detalhe e não são: o separador é ponto e vírgula
// (com vírgula o Excel pt-BR joga tudo numa coluna só) e o arquivo começa com
// a marca de codificação UTF-8 (sem ela, acentos viram "MaÃ§Ã£").

export const SEPARADOR = ';';
export const BOM_UTF8 = '﻿';

// O Excel espera CRLF; com LF puro, algumas versões não quebram as linhas.
const FIM_DE_LINHA = '\r\n';

function escapar(valor: string | number | undefined | null): string {
  if (valor == null) return '';
  const texto = String(valor);
  // Só protege quando precisa — aspas em tudo poluem o arquivo e atrapalham
  // quem abre em editor de texto.
  if (
    texto.includes(SEPARADOR) ||
    texto.includes('"') ||
    texto.includes('\n') ||
    texto.includes('\r')
  ) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

export type CelulaCsv = string | number | undefined | null;

export function montarCsv(cabecalho: string[], linhas: CelulaCsv[][]): string {
  const corpo = [cabecalho, ...linhas]
    .map((linha) => linha.map(escapar).join(SEPARADOR))
    .join(FIM_DE_LINHA);
  return `${BOM_UTF8}${corpo}${FIM_DE_LINHA}`;
}
