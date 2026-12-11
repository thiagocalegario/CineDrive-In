# Deploy no Railway — Fase 2 (sandbox hospedado)

Backend do Clube Cine Drive-In. O Mercado Pago segue em **sandbox** e os
e-mails continuam indo só para você. Nada de credencial de produção aqui.

---

## Antes de começar

Dois bloqueios que travam o deploy se não forem resolvidos antes.

**1. Desative a restrição de IP no Brevo.**
Em https://app.brevo.com/security/authorised_ips. Não adianta liberar um
endereço: o IP do Railway é diferente do seu e **muda entre deploys**. Com a
restrição ligada, o backend sobe funcionando e nenhum e-mail sai — em silêncio,
porque falha de e-mail nunca bloqueia fluxo crítico (§10).

**2. Confirme que o `.env` local não vai junto.**
Ele está no `.gitignore`. As variáveis são preenchidas no painel do Railway.

---

## Criar o serviço

1. **New Project → Deploy from GitHub repo**, escolha `CineDrive-In`.
2. Em **Settings → Source**, defina **Root Directory = `backend`**.
   Sem isso o build falha: não há `package.json` na raiz do repositório.
3. Em **Settings → Networking**, clique em **Generate Domain**.
   Anote a URL (algo como `cinedrivein-production.up.railway.app`).

> **A ordem importa.** Gere o domínio **antes** de preencher as variáveis:
> `PUBLIC_BASE_URL` e `WEBHOOK_URL` são obrigatórias e validadas como URL no
> arranque. Faltando ou malformadas, o processo encerra com `exit(1)` antes de
> abrir a porta (`config/env.ts`).

O `railway.json` versionado já cuida de build (`npm run build`), start
(`npm start`), healthcheck em `/health` e reinício só em falha.

---

## Variáveis de ambiente

Em **Variables**, cole o bloco abaixo trocando `SEU-DOMINIO` e os valores
marcados. Os segredos saem do seu `.env` local.

```
NODE_ENV=production
LOG_LEVEL=info

PUBLIC_BASE_URL=https://SEU-DOMINIO.up.railway.app
WEBHOOK_URL=https://SEU-DOMINIO.up.railway.app/api/webhooks/mercadopago

FIREBASE_PROJECT_ID=club-cine-drive-in
FIREBASE_CLIENT_EMAIL=<do .env>
FIREBASE_PRIVATE_KEY=<do .env, ENTRE ASPAS, com os \n literais>
FIREBASE_STORAGE_BUCKET=club-cine-drive-in.firebasestorage.app

MERCADO_PAGO_ACCESS_TOKEN=<do .env, TEST-...>
MERCADO_PAGO_PUBLIC_KEY=<do .env, TEST-...>
MERCADO_PAGO_WEBHOOK_SECRET=<do .env>
MERCADO_PAGO_PLAN_MEMBER=<do .env>
MERCADO_PAGO_PLAN_FAN=<do .env>
MERCADO_PAGO_PLAN_LOVER=<do .env>
MERCADO_PAGO_PLAN_DRIVE=<do .env>

BREVO_API_KEY=<do .env>
EMAIL_FROM=<remetente já validado no Brevo>
EMAIL_FROM_NAME=Cine Drive-In
EMAIL_DEV_OVERRIDE=<seu e-mail>

FIREBASE_API_KEY=<do .env>
FIREBASE_AUTH_DOMAIN=<do .env>
```

Três que costumam dar trabalho:

- **`FIREBASE_PRIVATE_KEY`** vai entre aspas, com `\n` literais (não quebras de
  linha reais). O backend converte na validação.
- **`NODE_ENV=production`** é obrigatório. Em `development` o logger tenta
  carregar `pino-pretty`, que é devDependency e não existe na imagem — o
  processo morre no arranque.
- **`EMAIL_DEV_OVERRIDE`** continua valendo em produção: com ela definida,
  **todo** e-mail vai para esse endereço. É o que mantém a Fase 2 segura. O
  arranque registra um `warn` enquanto ela estiver ativa; remova-a só na Fase 3.

`PORT` não precisa ser definida — o Railway injeta, e o `env.ts` tem default.

---

## Apontar o webhook do Mercado Pago

No painel do MP, em **Suas integrações → sua aplicação → Webhooks**, troque a
URL do ngrok pela do Railway:

```
https://SEU-DOMINIO.up.railway.app/api/webhooks/mercadopago
```

Mantenha o mesmo `MERCADO_PAGO_WEBHOOK_SECRET`, senão a validação de assinatura
rejeita tudo.

---

## Conceder acesso de operador

O script depende de `tsx` (devDependency), então rode **da sua máquina**,
apontando para o ambiente hospedado:

```
railway run npm run operador -- email@dominio.com
railway run npm run operador -- --listar
railway run npm run operador -- email@dominio.com --remover
```

Existir conta no Firebase não basta: o middleware exige a marcação `operador`
no token (§6).

---

## Smoke test, nesta ordem

Cada passo depende do anterior; parar no primeiro que falhar poupa tempo.

1. **`GET /health`** devolve `{"status":"ok"}`.
2. **`/admin`** carrega e o login com uma conta marcada como operador entra.
3. **Checkout**: `POST /api/assinaturas/checkout` com `{"plano":"member","email":"..."}`
   devolve uma `checkout_url`.
4. **Pagamento sandbox** com um usuário de teste do MP.
5. **Webhook chegou**: confira `webhooks_recebidos` no Firestore — o documento
   do evento deve existir com `resultado: "sucesso"`.
6. **Carteirinha**: a assinatura aparece em `assinaturas`, e o PDF em
   `carteirinhas/` no Storage.
7. **E-mail de confirmação** chega no `EMAIL_DEV_OVERRIDE`, com o PDF anexado.
   **Olhe o spam** — o domínio remetente ainda não está verificado (§10).
8. **Validação de acesso**: leia o QR pelo painel e confira o débito do saldo.

---

## Quando algo falha

- **Build falha logo no começo** → Root Directory não está em `backend`.
- **Deploy sobe e morre em segundos** → variável de ambiente faltando ou
  inválida. Os logs mostram a lista exata; `env.ts` imprime cada problema antes
  de encerrar.
- **Processo morre citando `pino-pretty`** → `NODE_ENV` não está em `production`.
- **Webhook responde 401** → `MERCADO_PAGO_WEBHOOK_SECRET` divergente.
- **Webhook responde 200 mas nada acontece** → veja `resultado` em
  `webhooks_recebidos`. `ignorado` com "plano desconhecido" significa que os
  `MERCADO_PAGO_PLAN_*` não batem com os do evento.
- **Nenhum e-mail chega** → restrição de IP no Brevo (o erro é 401 "unrecognised
  IP address"), ou o e-mail está no spam.

---

## O que NÃO entra nesta fase

- Credenciais de produção do Mercado Pago.
- Verificação de domínio no Brevo (SPF/DKIM).
- Domínio customizado.
- **CORS**: hoje o painel é servido pelo próprio Express, então não há
  requisição cruzada. Quando o site no cPanel chamar
  `POST /api/assinaturas/checkout` pelo navegador, vai ser bloqueado — o
  backend não tem CORS. Resolver na Fase 3, antes de integrar o site.
