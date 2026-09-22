import type { RequestHandler } from 'express';
import { getAuth } from '../config/firebase.js';
import { UnauthorizedError, ForbiddenError } from '../errors/index.js';
import { asyncHandler } from './async-handler.js';

// Autenticação do painel (§6/§12): ID token do Firebase no cabeçalho
// Authorization, validado pelo Admin SDK.
//
// Existir conta no Firebase NÃO basta: a chave web é pública por natureza (vai
// no JavaScript do painel), então um auto-cadastro criaria uma conta válida.
// Exigimos a marcação `operador`, concedida só por quem administra o projeto
// (scripts/marcar-operador.ts). Assim a garantia vive no código, com teste, e
// não depende de uma opção de console que ninguém revisa.
export const requireOperator: RequestHandler = asyncHandler(async (req, res, next) => {
  const cabecalho = req.header('authorization') ?? '';
  const [esquema, token] = cabecalho.split(' ');

  if (esquema !== 'Bearer' || !token) {
    throw new UnauthorizedError('Autenticação obrigatória');
  }

  let decodificado;
  try {
    decodificado = await getAuth().verifyIdToken(token);
  } catch {
    // A causa (expirado, assinatura inválida, revogado) não volta ao cliente:
    // só informaria quem está tentando adivinhar.
    throw new UnauthorizedError('Sessão inválida ou expirada');
  }

  if (decodificado.operador !== true) {
    throw new ForbiddenError('Conta sem permissão para operar o painel');
  }

  // O e-mail é a identidade gravada na auditoria de cada acesso; sem ele não
  // dá para saber quem liberou uma entrada.
  const email = decodificado.email;
  if (!email) {
    throw new ForbiddenError('Conta de operador sem e-mail');
  }

  res.locals['operador'] = email;
  next();
});
