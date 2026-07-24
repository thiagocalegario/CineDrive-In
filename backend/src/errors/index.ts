// Classes de erro tipadas (§11). O middleware central mapeia AppError -> HTTP.

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, statusCode: number, code: string, details?: unknown) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Dados inválidos', details?: unknown) {
    super(message, 400, 'validation_error', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Não autorizado') {
    super(message, 401, 'unauthorized');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Acesso negado') {
    super(message, 403, 'forbidden');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Recurso não encontrado') {
    super(message, 404, 'not_found');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflito', details?: unknown) {
    super(message, 409, 'conflict', details);
  }
}

export class NotImplementedError extends AppError {
  constructor(message = 'Não implementado') {
    super(message, 501, 'not_implemented');
  }
}

// Falha em um serviço externo (Mercado Pago, Brevo, etc.).
export class BadGatewayError extends AppError {
  constructor(message = 'Falha em serviço externo', details?: unknown) {
    super(message, 502, 'bad_gateway', details);
  }
}
