// Injeta variáveis de ambiente dummy ANTES de env.ts ser importado, para que
// os testes rodem sem um .env real. Os SDKs externos usam lazy-init, então
// esses valores nunca chegam a autenticar em nenhum serviço.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';

process.env.FIREBASE_PROJECT_ID = 'test-project';
process.env.FIREBASE_CLIENT_EMAIL = 'test@test-project.iam.gserviceaccount.com';
process.env.FIREBASE_PRIVATE_KEY =
  '-----BEGIN PRIVATE KEY-----\\ntest\\n-----END PRIVATE KEY-----\\n';
process.env.FIREBASE_STORAGE_BUCKET = 'test-project.firebasestorage.app';

process.env.MERCADO_PAGO_ACCESS_TOKEN = 'TEST-access-token';
process.env.MERCADO_PAGO_PUBLIC_KEY = 'TEST-public-key';
process.env.MERCADO_PAGO_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.MERCADO_PAGO_PLAN_MEMBER = 'plan_member_test';
process.env.MERCADO_PAGO_PLAN_FAN = 'plan_fan_test';
process.env.MERCADO_PAGO_PLAN_LOVER = 'plan_lover_test';
process.env.MERCADO_PAGO_PLAN_DRIVE = 'plan_drive_test';

process.env.BREVO_API_KEY = 'test-brevo-key';
process.env.EMAIL_FROM = 'no-reply@test-project.com';
process.env.EMAIL_FROM_NAME = 'Cine Drive-In (teste)';

process.env.PUBLIC_BASE_URL = 'http://localhost:3000';
process.env.WEBHOOK_URL = 'http://localhost:3000/api/webhooks/mercadopago';

process.env.FIREBASE_API_KEY = 'AIza-test-key';
process.env.FIREBASE_AUTH_DOMAIN = 'test-project.firebaseapp.com';
