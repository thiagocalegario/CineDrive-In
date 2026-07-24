import { getStorage } from '../config/firebase.js';

// Validade da URL assinada do PDF (§12 — não pública permanente).
// Em produção, o ideal é regenerar sob demanda; aqui geramos uma URL de janela ampla.
const EXPIRACAO_MS = 30 * 24 * 60 * 60 * 1000;

export async function uploadPdfCarteirinha(carteirinhaId: string, pdf: Buffer): Promise<string> {
  const arquivo = getStorage()
    .bucket()
    .file(`carteirinhas/${carteirinhaId}.pdf`);

  await arquivo.save(pdf, { contentType: 'application/pdf', resumable: false });

  const [url] = await arquivo.getSignedUrl({
    action: 'read',
    expires: Date.now() + EXPIRACAO_MS,
  });
  return url;
}
