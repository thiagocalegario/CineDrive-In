import { ValidationError } from '../errors/index.js';
import { asyncHandler } from '../middleware/async-handler.js';
import * as consultaService from '../services/consulta.service.js';

// Consulta por número de carteirinha (§8). Busca por nome/e-mail entra depois.
export const buscarClientes = asyncHandler(async (req, res) => {
  const carteirinha =
    typeof req.query['carteirinha'] === 'string' ? req.query['carteirinha'].trim() : '';

  if (!carteirinha) {
    throw new ValidationError('Informe o número da carteirinha (?carteirinha=CDI-...)');
  }

  const resultado = await consultaService.consultarCarteirinha(carteirinha);
  res.status(200).json(resultado);
});
