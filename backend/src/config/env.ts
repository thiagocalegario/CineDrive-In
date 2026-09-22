import dotenv from 'dotenv';
import { z } from 'zod';

// Carrega o .env (em produção, as vars vêm do ambiente do Railway).
dotenv.config();

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),

  // --- Firebase ---
  FIREBASE_PROJECT_ID: z.string().min(1),
  FIREBASE_CLIENT_EMAIL: z.string().email(),
  // A chave chega com \n literais (env de uma linha); convertemos em quebras reais.
  FIREBASE_PRIVATE_KEY: z
    .string()
    .min(1)
    .transform((key) => key.replace(/\\n/g, '\n')),
  FIREBASE_STORAGE_BUCKET: z.string().min(1),

  // --- Mercado Pago ---
  MERCADO_PAGO_ACCESS_TOKEN: z.string().min(1),
  MERCADO_PAGO_PUBLIC_KEY: z.string().min(1),
  MERCADO_PAGO_WEBHOOK_SECRET: z.string().min(1),
  // IDs dos preapproval_plan (assinatura por plano). Gerados uma vez por ambiente.
  MERCADO_PAGO_PLAN_MEMBER: z.string().min(1),
  MERCADO_PAGO_PLAN_FAN: z.string().min(1),
  MERCADO_PAGO_PLAN_LOVER: z.string().min(1),
  MERCADO_PAGO_PLAN_DRIVE: z.string().min(1),

  // --- Brevo / e-mail ---
  BREVO_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().email(),
  EMAIL_FROM_NAME: z.string().min(1),
  // Dev: se setado (e fora de produção), redireciona TODO e-mail para este
  // endereço, ignorando o e-mail do cliente (§10 — enviar só para e-mails próprios).
  EMAIL_DEV_OVERRIDE: z.string().email().optional(),

  // --- URLs públicas ---
  PUBLIC_BASE_URL: z.string().url(),
  WEBHOOK_URL: z.string().url(),

  // --- Painel ---
  // Configuração web do Firebase, entregue ao painel por GET /api/painel/config.
  // São valores públicos por natureza (vão no JavaScript do navegador) — quem
  // autoriza é a marcação `operador` no token, validada no backend.
  FIREBASE_API_KEY: z.string().min(1),
  FIREBASE_AUTH_DOMAIN: z.string().min(1),

  // --- Observabilidade (opcional) ---
  SENTRY_DSN: z.string().url().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(raiz)'}: ${issue.message}`)
    .join('\n');
  // O logger ainda não existe neste ponto do boot; usar console é intencional.
  console.error(`\n[env] Variáveis de ambiente inválidas ou ausentes:\n${issues}\n`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
