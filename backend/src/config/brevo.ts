import { TransactionalEmailsApi, TransactionalEmailsApiApiKeys } from '@getbrevo/brevo';
import { env } from './env.js';

// Lazy-init do cliente de e-mails transacionais do Brevo (§7).
let client: TransactionalEmailsApi | undefined;

export function getBrevo(): TransactionalEmailsApi {
  if (!client) {
    client = new TransactionalEmailsApi();
    client.setApiKey(TransactionalEmailsApiApiKeys.apiKey, env.BREVO_API_KEY);
  }
  return client;
}
