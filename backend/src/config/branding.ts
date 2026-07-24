import path from 'node:path';

// Cores da marca (extraídas do logo.png). O azul é a cor principal do "Cine Drive-In".
export const COR_PRIMARIA = '#0088C2';
export const COR_PRIMARIA_ESCURA = '#006B99';
export const COR_TEXTO = '#1A1A1A';
export const COR_SUAVE = '#5A6B75';
export const COR_ALERTA = '#C0392B';

// Caminho do logo. Resolvido a partir do cwd (pasta backend em dev e produção).
export const LOGO_PATH = path.resolve(process.cwd(), 'assets', 'logo.png');
