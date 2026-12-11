# Sistema de Assinaturas — Cine Drive-In

Documento de escopo e contexto para o Claude Code. Contém arquitetura, modelo de dados, regras de negócio e padrões do projeto.

**Desenvolvedor:** Thiago Calegario Ferreira Gomes
**Cliente:** Bruna
**Projeto Firebase:** `club-cine-drive-in`
**Status:** setup concluído, início do desenvolvimento

---

## 1. Visão Geral

Sistema de gerenciamento de assinaturas mensais para o Cine Drive-In. Clientes assinam um plano recorrente, recebem uma carteirinha digital em PDF com QR Code, e o cinema valida a entrada por meio de um painel administrativo que debita os acessos e registra a frequência.

---

## 2. Arquitetura

### Camada 1 — Website Institucional (existente)
- Next.js + Firebase, exportado como site estático e hospedado em cPanel.
- Recebe uma nova página de planos de assinatura.
- O botão "Assinar" chama o backend, que cria a assinatura no Mercado Pago e devolve a URL de checkout.

### Camada 2 — Backend de Assinaturas (novo)
- Node.js + Express + TypeScript, hospedado no Railway.
- Responsabilidades: criar assinaturas no Mercado Pago, receber e validar webhooks, gerar carteirinhas em PDF com QR Code, enviar e-mails, validar acessos e registrar frequência.

### Camada 3 — Painel Administrativo (novo)
- SPA estática (HTML/CSS/JS vanilla) servida pelo próprio Express em `/admin`, protegida por autenticação.
- Consome a API do backend. Não acessa o Firestore diretamente.
- Servir pelo backend evita configuração de CORS e um segundo deploy.

---

## 3. Planos de Assinatura

Planos definitivos do **Clube Cine Drive-In**, confirmados pela cliente.

| id | Plano | Acessos/mês | Pessoas por acesso | Preço/mês | Lanchonete | Ingressos/ano |
|---|---|---|---|---|---|---|
| `member` | Member | 1 | 1 | R$ 20,90 | — | 12 |
| `fan` | Fan | 2 | 1 | R$ 47,90 | 5% OFF | 24 |
| `lover` | Lover | 3 | 1 | R$ 68,90 | 10% OFF | 36 |
| `drive` | Drive | 2 | 4 | R$ 105,90 | 5% OFF | 24 |

Benefícios não-quantitativos por plano (texto do anúncio, exibido na carteirinha e no e-mail), atualizados em 10/12/2026: todos dão pré-venda exclusiva de ingressos de eventos (24h), desconto no ingresso de eventos e maratonas, e carteirinha digital; FAN e LOVER dão benefício no mês do aniversário. O genérico "brindes exclusivos" do LOVER saiu.

O **voucher do Balde Cine Drive-In** chegou a ser cogitado para LOVER e DRIVE e **ficou fora**: é brinde da operação, não do sistema. Não aparece nos benefícios nem nas artes aprovadas da carteirinha.

Pré-venda e desconto em eventos **não são automatizados** — não há bilheteria de eventos no sistema, então são texto honrado na operação. O desconto de eventos **não tem percentual definido**; enquanto não tiver, não pode virar campo estruturado como o `desconto_lanchonete_pct`, e a bilheteria não tem o que conferir.

### Regras de negócio

- **1 acesso = 1 pessoa**, exceto no **DRIVE**, vendido por veículo: 1 acesso cobre **até 4 pessoas**.
- **`pessoas_por_acesso` é configurável por plano** — hoje `1` em member/fan/lover e `4` no drive.
  - **Implicação para o código:** toda validação de acesso deve ler `pessoas_por_acesso` do plano em vez de assumir `1`. O painel exibe quantas pessoas aquele acesso cobre.
  - Nos planos por veículo o **operador informa quantas pessoas entraram de fato**; o valor é limitado a `1..pessoas_por_acesso` e, se não for informado, assume o teto. O débito é sempre de **1 acesso**, independente do número de pessoas.
- **Desconto na lanchonete** é um campo estruturado (`desconto_lanchonete_pct`), não texto: precisa aparecer na carteirinha e na tela de acesso autorizado, senão o caixa não tem como conferir.
- **Acessos não acumulam.** O reset mensal substitui o saldo pelo valor original do plano; saldo não utilizado é perdido. Deve estar explícito na carteirinha e nos e-mails.
- **Cobrança recorrente** via Mercado Pago Preapproval, não pagamento avulso.
- **A taxa do Mercado Pago está embutida no preço, e não é mencionada ao cliente.** O site e o e-mail mostram um valor só.
  - A taxa é cobrada **do cinema**: o MP desconta ~4,99% de cada cobrança antes de repassar. Os preços anunciados eram 19,90 / 44,90 / 64,90 / 99,90 e foram elevados ao `,90` seguinte para absorvê-la. Líquido resultante: R$ 19,86 / 45,51 / 65,46 / 100,62 — o Member fica 4 centavos abaixo do antigo, os outros três acima.
  - **O MP não soma taxa nenhuma automaticamente.** O `auto_recurring` tem só `frequency`, `frequency_type`, `transaction_amount` e `currency_id` — não existe campo de taxa, adesão ou `application_fee` na API de assinaturas. O `transaction_amount` é o único valor cobrado por ciclo, e é exatamente o `preco_centavos` do plano.
  - **Exibir "R$ 19,90 + taxa" foi descartado.** É juridicamente viável (o STJ reconhece a taxa de conveniência), mas exige o preço total com destaque já na publicidade inicial — e o cinema é o próprio vendedor repassando o custo da maquininha, não um intermediário prestando serviço distinto, o que é terreno mais exposto. Preço único evita a discussão e não muda o que o cliente paga.
  - **Mudar a alíquota do MP exige refazer a conta à mão** e atualizar os quatro planos lá, que guardam o valor fechado e não a fórmula. Dá para fazer via `PUT /preapproval_plan/{id}` enviando só o `auto_recurring`: preserva `reason`, `back_url` e `status`, e **mantém os IDs do `.env`**.
  - `dashboard-agg` soma `preco_centavos`, então a receita exibida é **bruta** — o cinema recebe ~95% dela.
- As artes saem do `.ai` do design com os marcadores de posição (`Assinante`, `Plano | CDI-`) removidos — senão ficariam por baixo do texto gerado.
- **Fontes:** o design usa Proxima Nova (comercial, só embutida como subconjunto no `.ai`, sem acentos) e Arial. Como Arial e a Helvetica do PDFKit são metricamente compatíveis, os valores saem fiéis sem nenhum arquivo de fonte. O nome do titular, que no design é Proxima Nova, cai para Helvetica-Bold.
- **A arte do `member` tem o bloco de texto 13,8 pt à esquerda** das outras três, e o `member` é o único de fundo claro (nome em preto, dados em `#575756`; os outros em branco). Ambos estão no gerador como constantes.
- O QR é desenhado sobre um retângulo branco próprio, porque o fundo é JPEG e artefato de compressão na área do código custa leitura na portaria. A quiet zone vem do próprio `qrcode` (`margin: 2` módulos).
- O **nome é truncado por medição**, com reticências: `lineBreak:false` + `ellipsis` do PDFKit 0.15 não corta, e o nome transbordava por cima da linha do plano.

O **aviso de saldo baixo não vai na carteirinha** — só no e-mail de confirmação de acesso (`email.service`, alerta em `acessosRestantes <= 1`). O cartão é gerado uma vez e o saldo muda a cada entrada, então o aviso impresso envelhece; o e-mail chega no momento em que serve.

### Painel Administrativo
- **Autenticação obrigatória** ✅ (Firebase Auth, e-mail/senha, contas criadas manualmente). O painel envia o ID token em `Authorization: Bearer`; o backend valida com o Admin SDK e grava o e-mail **verificado** como `operador` em cada acesso.
  - **Existir conta no Firebase não basta.** A chave web é pública por natureza (vai no JavaScript do painel), então um auto-cadastro criaria conta válida. O middleware exige a marcação `operador` no token, concedida por `npm run operador -- email@dominio.com` (e revogada com `--remover`, listada com `--listar`). A garantia vive no código, com teste, em vez de depender de uma opção de console que ninguém revisa.
  - A revogação vale no próximo login: o token em uso expira em até 1 hora. Para corte imediato, revogue as sessões no console do Firebase.
- Leitura de QR pela câmera (`html5-qrcode`) e campo de digitação com foco automático como fallback.
- Resultado em verde (autorizado) ou vermelho (bloqueado) com mensagem descritiva e número de pessoas cobertas.
- Tabela dos últimos 10 acessos com atualização em tempo real.
- **Consulta de carteirinha pelo número** (ex.: `CDI-2026-0042`): mostra info básica (titular, e-mail, plano, status, saldo, validade, próximo reset, carteirinha ativa/inativa) e a **frequência de uso** (total, autorizados, bloqueados, primeiro/último acesso e os últimos acessos). Busca por nome/e-mail (requer índices) fica para depois.
- **Visão geral (dashboard)**: assinantes ativos (total e por plano), receita mensal estimada, carteirinhas com saldo baixo, entradas hoje/semana/mês, distribuição de entradas por dia da semana, e a **lista de todas as carteirinhas** com filtro rápido. Carregada sob demanda.
- Registro manual de acesso quando o QR falhar (`manual = true`).
- **Histórico** ✅ com filtros por período, plano e situação (autorizado/bloqueado), e **exportação CSV** ✅ com separador `;` e BOM UTF-8 — sem isso o Excel em português joga tudo numa coluna e quebra os acentos. O filtro por plano cruza com `assinaturas` em memória, porque o acesso não guarda o plano. Gráfico de frequência por plano fica para depois.
- Alertas: assinatura vencida, sem acessos, QR já usado hoje, carteirinha inexistente.

### E-mails automáticos
| E-mail | Gatilho | Conteúdo |
|---|---|---|
| Confirmação de assinatura ✅ | pagamento aprovado | dados do plano, PDF anexado, instruções, link de saldo |
| Confirmação de acesso ✅ | cada entrada autorizada | data/hora, saldo restante, próximo reset, alerta se acabando |
| Assinatura suspensa ✅ | status muda para `pausada` | cobrança não aprovada, acesso suspenso, como reativar |
| Cancelamento confirmado ✅ | status muda para `cancelada` | até que dia a carteirinha ainda funciona |
| Ingressos esgotados ✅ | entrada autorizada que zera o saldo | data do próximo reset, plano |
| Assinatura renovada ✅ | cobrança aprovada da 2ª em diante | ingressos do novo mês, próxima renovação |
| Assinatura reativada ✅ | status volta de `pausada` para `ativa` | pagamento regularizado, ingressos de volta |
| Aviso de vencimento ⏳ | 7 dias antes | data, link para renovar |

Todos: template HTML responsivo, personalizado, branding do cinema, link de descadastro (LGPD).

Os avisos de ciclo de vida disparam por **mudança de estado**, nunca por estado: o webhook regrava o mesmo status a cada notificação repetida do Mercado Pago, e disparar por estado encheria a caixa do cliente.

**O e-mail de renovação é disparado pelo pagamento, não pelo reset de saldo.** O reset é lazy (§5.3): ele só acontece quando o cliente aparece na portaria, então um e-mail preso a ele chegaria com o cliente já no portão. A cobrança aprovada chega por webhook no dia certo, que é quando o aviso serve para alguma coisa. Isso também dispensa agendamento — só o aviso de vencimento (⏳) ainda depende do Railway Cron (§7).

A distinção entre primeira cobrança e renovação usa `email_confirmacao_enviado`: na primeira quem avisa é a confirmação de assinatura, com o PDF anexado.

---

## 7. Tecnologias

| Componente | Tecnologia | Observação |
|---|---|---|
| Backend | Node.js + Express + TypeScript | |
| Banco | Firebase Firestore | projeto `club-cine-drive-in` |
| Arquivos | Firebase Storage | bucket `club-cine-drive-in.firebasestorage.app` |
| Auth do painel | Firebase Authentication | e-mail/senha |
| PDF | PDFKit | |
| Geração de QR | `qrcode` | o pacote `qrcode.js` não existe no npm |
| Leitura de QR | `html5-qrcode` | câmera no painel |
| Pagamentos | SDK `mercadopago` | traz validação de webhook; não usar Axios cru |
| E-mails | Brevo | |
| Validação | Zod | |
| Logs | Pino | estruturados, requisito de auditoria |
| Erros | Sentry | opcional em dev |
| Rate limit | `express-rate-limit` | webhook e validação de acesso |
| Testes | Vitest + `supertest` | webhook, validação e reset |
| Agendamento | Railway Cron Jobs | só e-mails; reset é lazy |
| Ambiente | dotenv | |
| Túnel local | ngrok | `ngrok http 3000` |
| Hospedagem | Railway | |

---

## 8. Endpoints da API

| Método | Rota | Descrição | Auth |
|---|---|---|---|
| `POST` | `/api/assinaturas/checkout` | cria preapproval, devolve URL | pública, rate-limited |
| `POST` | `/api/webhooks/mercadopago` | recebe notificações | assinatura MP |
| `GET` | `/api/assinaturas/:id/saldo` | consulta de saldo pelo cliente | token do link |
| `POST` | `/api/acessos/validar` | valida e debita acesso | operador |
| `POST` | `/api/acessos/manual` | registro sem QR | operador |
| `GET` | `/api/acessos` | histórico com filtros (`?inicio=&fim=&plano=&status=`); sem período, últimos 7 dias | operador |
| `GET` | `/api/acessos/export` | CSV dos mesmos filtros (`;` + BOM, para o Excel pt-BR) | operador |
| `GET` | `/api/clientes/buscar` | consulta por número de carteirinha (`?carteirinha=`) → info básica + frequência; nome/e-mail depois | operador |
| `GET` | `/api/painel/dashboard` | visão geral: resumo (ativos, por plano, receita, entradas, saldo baixo) + lista de carteirinhas | operador |
| `GET` | `/health` | healthcheck do Railway | pública |

---

## 9. Estrutura de Pastas

```
backend/
  src/
    controllers/
    services/
    routes/
    middleware/
    jobs/
    schemas/        # Zod
    types/
    config/
  tests/
  server.ts
frontend/
  index.html
  styles.css
  script.js
  assets/
painel-admin/
  index.html
  styles.css
  script.js
  qr-scanner.js
docs/
  SETUP.md
  API.md
  FLUXO.md
.env.example
.gitignore
```

---

## 10. Ambientes

**Fase 1 — Local:** backend em `localhost:3000`, frontend em `localhost:5500`, painel servido pelo backend em `/admin`. Firestore e Storage no projeto real (modo teste), Mercado Pago em sandbox, e-mails para conta própria.
- Webhooks expostos via `ngrok http 3000`. **A URL muda a cada reinício no plano gratuito** — reconfigurar em `PUBLIC_BASE_URL`, `WEBHOOK_URL` e no painel do Mercado Pago sempre que reiniciar.

**Fase 2 — Railway:** backend em `seu-projeto.railway.app`, frontend ainda local ou estático, Mercado Pago ainda em sandbox. Passo a passo em `docs/DEPLOY.md`.
- Root Directory do serviço = `backend` (não há `package.json` na raiz).
- **Gere o domínio antes de preencher as variáveis:** `PUBLIC_BASE_URL` e `WEBHOOK_URL` são obrigatórias e validadas como URL, e o processo encerra no arranque sem elas.
- **`NODE_ENV=production` é obrigatório**, mesmo em sandbox: em `development` o logger carrega `pino-pretty`, que é devDependency e não existe na imagem.
- **`EMAIL_DEV_OVERRIDE` vale em produção também.** Com ela definida, todo e-mail vai para esse endereço, e o arranque registra um `warn`. É o que mantém a fase hospedada segura sem precisar de `NODE_ENV=development`. Remover só na Fase 3.
- **Desative a restrição de IP no Brevo antes do deploy.** O IP do Railway muda entre deploys; com a restrição ligada o backend sobe e nenhum e-mail sai, em silêncio.

**Fase 3 — Produção:** Mercado Pago em produção, frontend integrado ao site no cPanel, backend com domínio customizado, **domínio verificado no Brevo (SPF/DKIM)**.

### E-mail em desenvolvimento
O domínio remetente **não está verificado no Brevo** durante os testes — decisão consciente, a verificação fica para a produção. Consequências esperadas:
- e-mails podem cair em spam ou ser rejeitados por alguns provedores;
- usar um remetente já validado no Brevo em `EMAIL_FROM`;
- enviar apenas para e-mails próprios de teste;
- falha de envio **nunca** deve bloquear um fluxo crítico (principalmente validação de acesso) — logar e seguir.

---

## 11. Padrões de Código

**Backend:** separar controllers, services e routes; validar toda entrada com Zod; nunca acessar o Firestore direto de um controller; erros via middleware central com classes tipadas; logs estruturados com Pino incluindo `request_id`; rate limit no webhook e na validação; toda operação que altera saldo roda em transação.

**Frontend:** HTML semântico, CSS mobile-first, JavaScript vanilla, validação no cliente, feedback visual por cor e mensagem.

**Banco:** índices para `clientes.email`, `carteirinhas.qr_code`, `carteirinhas.numero_carteirinha`, `acessos.data_hora`, `acessos.id_carteirinha`; validar antes de gravar; backup automático habilitado. (Consultas single-field são auto-indexadas pelo Firestore.)

---

## 12. Segurança e Conformidade

- Validar a assinatura de todo webhook (`x-signature`) antes de processar.
- **Credenciais apenas em variáveis de ambiente.** O `.env` está no `.gitignore`; o `.env.example` contém somente placeholders, nunca valores reais.
- Nunca colar chaves privadas em chats, issues ou commits. Se acontecer, revogar imediatamente no console de origem.
- Rotacionar credenciais ao passar de sandbox para produção.
- `qr_code` como UUID v4 — nunca sequencial ou previsível.
- Painel sempre autenticado; nenhum endpoint de débito exposto sem auth. Rotas de operador respondem **401 antes de qualquer processamento** — nem a existência do recurso é revelada.
- LGPD: consentimento explícito para e-mails, link de descadastro, rotina de exclusão de dados sob solicitação.
- URLs de PDF no Storage com expiração, não públicas permanentemente.
- Regras do Firestore e do Storage restritivas: o acesso é sempre pelo Admin SDK no backend, nunca direto do cliente.

---

## 13. Variáveis de Ambiente

Lista completa e comentada em `.env.example`. Resumo:

```
PORT, NODE_ENV
FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, FIREBASE_STORAGE_BUCKET
MERCADO_PAGO_ACCESS_TOKEN, MERCADO_PAGO_PUBLIC_KEY, MERCADO_PAGO_WEBHOOK_SECRET
BREVO_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME
PUBLIC_BASE_URL, WEBHOOK_URL
FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN
SENTRY_DSN, LOG_LEVEL
```

---

## 14. Fases de Desenvolvimento

**Fase 1 — Setup** *(concluída)*: Firebase (Firestore, Storage, Auth), Mercado Pago sandbox, Brevo, ngrok, estrutura de pastas, `.env`.

**Fase 2 — Backend:** Express + TypeScript, config e validação de env com Zod, endpoint de checkout, webhook com idempotência e validação de assinatura, integração Firestore, geração de PDF, envio de e-mails.

**Fase 3 — Frontend e Painel:** página de planos, redirecionamento ao checkout, painel com autenticação e leitor de QR, validação de acesso.

**Fase 4 — Testes e Deploy:** fluxo completo, testes automatizados dos caminhos críticos, deploy no Railway, testes em sandbox hospedado.

---

## 15. Decisões Pendentes

1. ~~Quantas pessoas por acesso em cada plano~~ — **resolvido:** `1` em member/fan/lover, `4` no drive (por veículo).
2. ~~Preapproval habilitado na conta do Mercado Pago~~ — **resolvido:** checkout funcionando no fluxo por plano.
3. ~~Preços finais~~ — **resolvido:** R$ 20,90 / 47,90 / 68,90 / 105,90, com a taxa do Mercado Pago já embutida (§3).
4. ~~Cancelamento: o cliente perde o acesso na hora ou ao fim do período pago?~~ — **resolvido:** mantém o acesso até o fim do período pago; estorno e chargeback encerram na hora.
5. **Carteirinha compartilhável?** Se o QR pode ser repassado, considerar exigir conferência de nome na entrada.
6. **Benefício de aniversário (FAN e LOVER):** qual é o benefício, e como capturar a data de nascimento — o Mercado Pago não devolve esse dado e `clientes` ainda não tem o campo. Hoje o benefício só aparece listado na carteirinha e no e-mail, sem automação.
7. **Criar os quatro planos no painel do Mercado Pago** e preencher `MERCADO_PAGO_PLAN_MEMBER/FAN/LOVER/DRIVE` no `.env`. As assinaturas de teste antigas ficaram com `plano` inválido e devem ser apagadas do Firestore.
