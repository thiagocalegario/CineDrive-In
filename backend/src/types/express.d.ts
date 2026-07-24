// Augmenta o Request do Express com o corpo bruto da requisição,
// preservado para validar o x-signature do webhook do Mercado Pago (§12/§5.1).

export {};

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}
