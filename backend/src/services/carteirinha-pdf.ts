import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import {
  COR_PRIMARIA,
  COR_TEXTO,
  COR_SUAVE,
  COR_ALERTA,
  LOGO_PATH,
} from '../config/branding.js';

export interface DadosCarteirinhaPdf {
  nome: string;
  plano: string;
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

    // Logo (best-effort — se faltar, segue sem quebrar).
    try {
      if (fs.existsSync(LOGO_PATH)) {
        doc.image(LOGO_PATH, left, 18, { width: 110 });
      }
    } catch {
      /* sem logo */
    }

    let y = 78;
    doc
      .fillColor(COR_PRIMARIA)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('CARTEIRINHA DE ASSINATURA', left, y);
    y += 16;

    doc.fillColor(COR_TEXTO).font('Helvetica-Bold').fontSize(13).text(dados.nome, left, y);
    y += 18;
    doc
      .fillColor(COR_SUAVE)
      .font('Helvetica')
      .fontSize(8)
      .text(`Plano ${dados.plano}   |   ${dados.numero_carteirinha}`, left, y);
    y += 20;

    // QR + infos ao lado
    const qrSize = 118;
    doc.image(qrPng, left, y, { width: qrSize });
    const ix = left + qrSize + 14;
    const linha = (rotulo: string, valor: string, dy: number): void => {
      doc.fillColor(COR_SUAVE).font('Helvetica-Bold').fontSize(7).text(rotulo, ix, y + dy);
      doc.fillColor(COR_TEXTO).font('Helvetica').fontSize(9).text(valor, ix, y + dy + 9);
    };
    linha('CÓDIGO', dados.codigo_numerico, 0);
    linha('ACESSOS/MÊS', String(dados.acessos_disponiveis), 26);
    linha('PESSOAS/ACESSO', String(dados.pessoas_por_acesso), 52);

    y += qrSize + 8;
    doc
      .fillColor(COR_SUAVE)
      .font('Helvetica')
      .fontSize(7)
      .text(
        `Próximo reset: ${formatarData(dados.data_proximo_reset)}    |    Validade: ${formatarData(dados.data_validade)}`,
        left,
        y,
        { width: contentW },
      );
    y += 16;

    // Desconto em destaque: é o que o caixa da lanchonete confere (§6).
    if (dados.desconto_texto) {
      doc
        .fillColor(COR_PRIMARIA)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(dados.desconto_texto, left, y, { width: contentW });
      y += 14;
    }

    if (dados.beneficios.length > 0) {
      doc
        .fillColor(COR_SUAVE)
        .font('Helvetica')
        .fontSize(6.5)
        .text(dados.beneficios.map((b) => `• ${b}`).join('   '), left, y, { width: contentW });
      y += 14;
    }

    if (dados.acessos_disponiveis <= 1) {
      doc
        .fillColor(COR_ALERTA)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text('Atenção: você tem 1 acesso ou menos neste mês.', left, y, { width: contentW });
      y += 14;
    }

    doc
      .fillColor(COR_SUAVE)
      .font('Helvetica')
      .fontSize(6.5)
      .text(
        'Apresente este QR Code (ou o código numérico) na entrada do cinema. ' +
          'Os acessos NÃO acumulam: o saldo é renovado a cada mês e o que não for usado é perdido.',
        left,
        y,
        { width: contentW },
      );

    doc.end();
  });
}
