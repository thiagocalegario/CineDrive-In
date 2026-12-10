import path from 'node:path';
import type { PlanoId } from '../types/models.js';

// Cores da marca (extraídas do logo.png). O azul é a cor principal do "Cine Drive-In".
export const COR_PRIMARIA = '#0088C2';
export const COR_PRIMARIA_ESCURA = '#006B99';
export const COR_TEXTO = '#1A1A1A';
export const COR_SUAVE = '#5A6B75';
export const COR_ALERTA = '#C0392B';

// Cor de destaque de cada plano na carteirinha (§6). O azul da marca fica com
// o plano de entrada; os demais sobem de temperatura conforme o nível.
export const COR_POR_PLANO: Record<PlanoId, string> = {
  member: COR_PRIMARIA,
  fan: '#7B4FB5',
  lover: '#D1345B',
  drive: '#E67E22',
};

// Caminho do logo. Resolvido a partir do cwd (pasta backend em dev e produção).
export const LOGO_PATH = path.resolve(process.cwd(), 'assets', 'logo.png');

// Mascote, usado como marca d'água ao fundo da carteirinha. Opcional: se o
// arquivo não existir, o PDF sai sem ele.
export const MASCOTE_PATH = path.resolve(process.cwd(), 'assets', 'mascote.png');

// Arte de fundo da carteirinha, uma por plano (§6). Exportada do arquivo do
// Illustrator entregue pelo design, já sem os marcadores de posição: todo o
// conteúdo fixo do cartão vive nela, e o gerador só compõe os valores por cima.
export function fundoCarteirinha(planoId: string): string {
  return path.resolve(process.cwd(), 'assets', 'carteirinha', `${planoId}.jpg`);
}
