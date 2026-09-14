import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { COR_TEXTO, COR_SUAVE, COR_ALERTA, LOGO_PATH, MASCOTE_PATH } from '../config/branding.js';

export interface DadosCarteirinhaPdf {
  nome: string;
  plano: string;
  /** Nome do plano em caixa alta, exibido no selo colorido. */
  selo: string;
  /** Cor de destaque do plano (§6) — selo, rótulos e desconto. */
  cor: string;
  /** Desconto da lanchonete em destaque, ou `null` quando o plano não dá. */
  desconto_texto: string | null;
  beneficios: string[];
  numero_carteirinha: string;
  qr_code: string;
  codigo_numerico: string;
  acessos_disponiveis: number;
  pessoas_por_acesso: number;
  data_proximo_reset: Date;
  data_validade: Date;
}

function formatarData(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Gera o PDF da carteirinha (§6) e devolve o Buffer.
export async function gerarPdfCarteirinha(dados: DadosCarteirinhaPdf): Promise<Buffer> {
  // QR >= 200px com quiet zone (margin) — codifica o qr_code (UUID v4).
  const qrPng = await QRCode.toBuffer(dados.qr_code, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A6', margin: 22 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const contentW = doc.page.width - left - doc.page.margins.right;

    // --- Mascote como marca d'água, ANTES de tudo, para ficar por baixo.
    // Best-effort: sem o arquivo, o cartão sai igual, só sem a marca d'água.
    try {
      if (fs.existsSync(MASCOTE_PATH)) {
        const largura = doc.page.width * 0.92;
        doc.save().opacity(0.07);
        doc.image(MASCOTE_PATH, (doc.page.width - largura) / 2, doc.page.height * 0.42, {
          width: largura,
        });
        doc.restore();
      }
    } catch {
      /* sem mascote */
    }

    // Faixa colorida do plano no topo — identifica o nível de longe.
    doc.rect(0, 0, doc.page.width, 6).fill(dados.cor);

    try {
      if (fs.existsSync(LOGO_PATH)) {
        doc.image(LOGO_PATH, left, 18, { width: 104 });
      }
    } catch {
      /* sem logo */
    }

    // Selo do plano, alinhado à direita na altura do logo.
    doc.font('Helvetica-Bold').fontSize(10);
    const seloW = doc.widthOfString(dados.selo) + 18;
    const seloX = left + contentW - seloW;
    doc.roundedRect(seloX, 30, seloW, 20, 10).fill(dados.cor);
    doc.fillColor('#FFFFFF').text(dados.selo, seloX, 36, { width: seloW, align: 'center' });

    let y = 76;
    doc.fillColor(dados.cor).font('Helvetica-Bold').fontSize(7.5);
    doc.text('CARTEIRINHA DE ASSINATURA', left, y);
    y += 14;

    doc.fillColor(COR_TEXTO).font('Helvetica-Bold').fontSize(13).text(dados.nome, left, y, {
      width: contentW,
      ellipsis: true,
      lineBreak: false,
    });
    y += 18;
    doc
      .fillColor(COR_SUAVE)
      .font('Helvetica')
      .fontSize(8)
      .text(`Plano ${dados.plano}   |   ${dados.numero_carteirinha}`, left, y);
    y += 18;

    // --- QR sobre fundo branco sólido: a marca d'água não pode passar por
    // baixo, senão a câmera da portaria perde contraste e falha na leitura.
    const qrSize = 116;
    const folga = 4;
    doc.rect(left - folga, y - folga, qrSize + folga * 2, qrSize + folga * 2).fill('#FFFFFF');
    doc.image(qrPng, left, y, { width: qrSize });

    const ix = left + qrSize + 14;
    const linha = (rotulo: string, valor: string, dy: number): void => {
      doc.fillColor(dados.cor).font('Helvetica-Bold').fontSize(7).text(rotulo, ix, y + dy);
      doc.fillColor(COR_TEXTO).font('Helvetica').fontSize(9).text(valor, ix, y + dy + 9);
    };
    linha('CÓDIGO', dados.codigo_numerico, 0);
    linha('ACESSOS/MÊS', String(dados.acessos_disponiveis), 26);
    linha(
      'PESSOAS/ACESSO',
      dados.pessoas_por_acesso > 1 ? `até ${dados.pessoas_por_acesso}` : '1',
      52,
    );

    y += qrSize + 10;

    // A partir daqui a altura de cada bloco é medida, nunca chutada — texto
    // que quebra em mais linhas empurra o resto em vez de sobrepor.
    const escrever = (
      texto: string,
      opts: { fonte: string; tamanho: number; cor: string; espaco?: number },
    ): void => {
      doc.font(opts.fonte).fontSize(opts.tamanho).fillColor(opts.cor);
      const altura = doc.heightOfString(texto, { width: contentW });
      doc.text(texto, left, y, { width: contentW });
      y += altura + (opts.espaco ?? 6);
    };

    escrever(
      `Próximo reset: ${formatarData(dados.data_proximo_reset)}    |    Validade: ${formatarData(dados.data_validade)}`,
      { fonte: 'Helvetica', tamanho: 7, cor: COR_SUAVE },
    );

    if (dados.desconto_texto) {
      escrever(dados.desconto_texto, {
        fonte: 'Helvetica-Bold',
        tamanho: 10,
        cor: dados.cor,
        espaco: 4,
      });
    }

    if (dados.beneficios.length > 0) {
      escrever(dados.beneficios.map((b) => `• ${b}`).join('\n'), {
        fonte: 'Helvetica',
        tamanho: 6.5,
        cor: COR_SUAVE,
      });
    }

    if (dados.acessos_disponiveis <= 1) {
      escrever('Atenção: você tem 1 acesso ou menos neste mês.', {
        fonte: 'Helvetica-Bold',
        tamanho: 7.5,
        cor: COR_ALERTA,
      });
    }

    escrever(
      'Apresente este QR Code (ou o código numérico) na entrada do cinema. ' +
        'Os acessos NÃO acumulam: o saldo é renovado a cada mês e o que não for usado é perdido.',
      { fonte: 'Helvetica', tamanho: 6.5, cor: COR_SUAVE },
    );

    doc.end();
  });
}
