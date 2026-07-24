import type { RequestHandler } from 'express';

// STUB (Fase 3). A implementação real irá:
//   1. ler o ID token do Firebase em `Authorization: Bearer <token>`;
//   2. validar via getAuth().verifyIdToken(token);
//   3. conferir o e-mail em env.ADMIN_ALLOWED_EMAILS;
//   4. injetar res.locals.operador (e-mail verificado) para auditoria (§6).
//
// Por ora, para o e-mail do operador ser registrado na auditoria dos acessos,
// lemos um header de dev `x-operator-email`. NÃO expor em produção sem a auth real.
export const requireOperator: RequestHandler = (req, res, next) => {
  res.locals['operador'] = req.header('x-operator-email') || 'operador-dev';
  next();
};
