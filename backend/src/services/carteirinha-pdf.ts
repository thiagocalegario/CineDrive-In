import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { fundoCarteirinha } from '../config/branding.js';

// A carteirinha é composta SOBRE a arte final do design (1080x1920, 9:16).
// Todo o conteúdo fixo — cabeçalho, logo, ilustração, nome do plano, rótulos,
// selo do desconto, benefícios e rodapé — já vem embutido no fundo, na
// tipografia original. O gerador desenha apenas os sete valores variáveis e o
// QR Code, nas coordenadas extraídas do arquivo do Illustrator.

const LARGURA = 1080;
const ALTURA = 1920;

// A arte grava a LINHA DE BASE do texto (convenção do PDF, origem embaixo); o
// PDFKit posiciona pelo TOPO da linha, com origem em cima. Converter exige
// espelhar o eixo e recuar a ascendente da fonte. 718/1000 é a ascendente da
// Helvetica e da Helvetica-Bold — as duas únicas usadas aqui.
const ASCENDENTE = 0.718;

interface Ancora {
  x: number;
  /** Linha de base, medida a partir da borda inferior. */
  y: number;
  tamanho: number;
}

// Coordenadas do design, válidas para drive/fan/lover. O member é a mesma
// composição deslocada (ver DESLOCAMENTO_X).
const ANCORAS: Record<string, Ancora> = {
  nome: { x: 115.6, y: 717.0, tamanho: 36.6 },
  planoCdi: { x: 115.4, y: 679.0, tamanho: 24.7 },
  codigo: { x: 115.4, y: 579.9, tamanho: 24.7 },
  acessos: { x: 275.1, y: 579.9, tamanho: 24.7 },
  pessoas: { x: 504.4, y: 579.9, tamanho: 24.7 },
  // As datas são as únicas que dividem a linha com o rótulo impresso no fundo.
  // O x é o fim do rótulo mais a largura de um espaço — medido em Helvetica
  // 24,7pt: 'Próximo reset:' = 171,7pt e 'Validade:' = 108,3pt, espaço = 6,9pt.
  // Encostar no fim do rótulo, sem o espaço, sai colado ('Validade:09/01').
  reset: { x: 294.0, y: 500.5, tamanho: 24.7 },
  validade: { x: 230.6, y: 470.8, tamanho: 24.7 },
};

// A arte do member nasceu com o bloco de texto 13,8 pt à esquerda das outras
// três. Não é erro de medição: os rótulos impressos no fundo dele estão lá.
// O QR não acompanha o deslocamento — fica no mesmo lugar nos quatro.
const DESLOCAMENTO_X: Record<string, number> = { member: -13.8 };

// Quadrado branco reservado ao QR na arte, igual nos quatro planos.
const QR_CAIXA = { x: 673, y: 194, lado: 306, raio: 12 };

// Cores do texto, extraídas da arte. O member é claro e usa tinta escura; os
// outros três são escuros e usam branco.
const CORES: Record<string, { nome: string; dados: string }> = {
  member: { nome: '#000000', dados: '#575756' },
  padrao: { nome: '#FFFFFF', dados: '#FFFFFF' },
};

function formatarData(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export interface DadosCarteirinhaPdf {
  /** Id do plano: escolhe a arte de fundo e o alinhamento do bloco de texto. */
  plano_id: string;
  nome: string;
  /** Nome do plano como o cliente lê, na linha "Plano X | CDI-0000". */
  plano: string;
  numero_carteirinha: string;
  qr_code: string;
  codigo_numerico: string;
  acessos_disponiveis: number;
  pessoas_por_acesso: number;
  data_proximo_reset: Date;
  data_validade: Date;
}

// Gera o PDF da carteirinha (§6) e devolve o Buffer.
export async function gerarPdfCarteirinha(dados: DadosCarteirinhaPdf): Promise<Buffer> {
  const fundo = fundoCarteirinha(dados.plano_id);
  if (!fs.existsSync(fundo)) {
    // Sem a arte não há carteirinha: compor num fundo branco entregaria ao
    // cliente um cartão sem identidade e sem os benefícios, que moram nela.
    // Quem chama trata como best-effort e registra a falha.
    throw new Error(`arte da carteirinha não encontrada para o plano "${dados.plano_id}": ${fundo}`);
  }

  const qrPng = await QRCode.toBuffer(dados.qr_code, {
    // Gerado acima do tamanho de desenho para a borda do módulo não serrilhar.
    width: 600,
    // margin é em MÓDULOS: 2 é a quiet zone mínima da especificação do QR.
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: [LARGURA, ALTURA], margin: 0 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.image(fundo, 0, 0, { width: LARGURA, height: ALTURA });

    // Branco sólido sob o QR: o fundo é JPEG, e artefato de compressão na área
    // do código custa leitura na portaria. O raio acompanha o canto arredondado
    // da arte, senão sobra um quadrado branco sobre o fundo colorido.
    doc
      .roundedRect(QR_CAIXA.x, ALTURA - QR_CAIXA.y - QR_CAIXA.lado, QR_CAIXA.lado, QR_CAIXA.lado, QR_CAIXA.raio)
      .fill('#FFFFFF');
    doc.image(qrPng, QR_CAIXA.x, ALTURA - QR_CAIXA.y - QR_CAIXA.lado, {
      width: QR_CAIXA.lado,
      height: QR_CAIXA.lado,
    });

    const dx = DESLOCAMENTO_X[dados.plano_id] ?? 0;
    const cor = CORES[dados.plano_id] ?? CORES['padrao']!;

    const escrever = (ancora: Ancora, texto: string, negrito: boolean, tinta: string): void => {
      doc
        .font(negrito ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(ancora.tamanho)
        .fillColor(tinta)
        .text(texto, ancora.x + dx, ALTURA - ancora.y - ASCENDENTE * ancora.tamanho, {
          lineBreak: false,
        });
    };

    // O nome é o único campo sem largura garantida. Trunca por medição, não
    // pelas opções do PDFKit: `lineBreak:false` com `ellipsis` não corta nessa
    // versão, e o nome transborda por cima da linha do plano.
    const larguraNome = LARGURA - 2 * (ANCORAS['nome']!.x + dx);
    doc.font('Helvetica-Bold').fontSize(ANCORAS['nome']!.tamanho);
    let nome = dados.nome;
    if (doc.widthOfString(nome) > larguraNome) {
      while (nome.length > 1 && doc.widthOfString(`${nome}…`) > larguraNome) {
        nome = nome.slice(0, -1);
      }
      nome = `${nome.trimEnd()}…`;
    }

    escrever(ANCORAS['nome']!, nome, true, cor.nome);
    // O design escreve o plano em caixa alta nesta linha ('Plano DRIVE | CDI-').
    escrever(
      ANCORAS['planoCdi']!,
      `Plano ${dados.plano.toUpperCase()} | ${dados.numero_carteirinha}`,
      false,
      cor.dados,
    );
    escrever(ANCORAS['codigo']!, dados.codigo_numerico, false, cor.dados);
    escrever(ANCORAS['acessos']!, String(dados.acessos_disponiveis), false, cor.dados);
    escrever(
      ANCORAS['pessoas']!,
      dados.pessoas_por_acesso > 1 ? `ATÉ ${dados.pessoas_por_acesso}` : '1',
      false,
      cor.dados,
    );
    escrever(ANCORAS['reset']!, formatarData(dados.data_proximo_reset), false, cor.dados);
    escrever(ANCORAS['validade']!, formatarData(dados.data_validade), false, cor.dados);

    doc.end();
  });
}
