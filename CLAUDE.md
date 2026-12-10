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
| `member` | Member | 1 | 1 | R$ 19,90 | — | 12 |
| `fan` | Fan | 2 | 1 | R$ 44,90 | 5% OFF | 24 |
| `lover` | Lover | 3 | 1 | R$ 64,90 | 10% OFF | 36 |
| `drive` | Drive | 2 | 4 | R$ 99,90 | 5% OFF | 24 |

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
- **A taxa do Mercado Pago é repassada integralmente ao assinante**, calculada em `config/taxas.ts`.
  - A taxa é cobrada **do cinema**: o MP desconta o percentual de cada cobrança antes de repassar. O repasse integral faz o assinante pagar o suficiente para o cinema receber a mensalidade cheia.
  - **A conta é DIVIDIR por `(1 - taxa)`, nunca multiplicar por `(1 + taxa)`** — a taxa incide também sobre o valor aumentado. Somar 4,99% em R$ 19,90 cobra R$ 20,89 e deixa R$ 19,85: R$ 0,05 a menos em todo assinante, todo mês, e proporcional ao preço (R$ 0,24 por cobrança no Drive). Há teste travando os dois lados disso.
  - **O MP não soma taxa nenhuma automaticamente.** O `auto_recurring` tem só `frequency`, `frequency_type`, `transaction_amount` e `currency_id` — não existe campo de taxa, adesão ou `application_fee` na API de assinaturas. O `transaction_amount` é o único valor cobrado por ciclo, então o repasse vai embutido nele e o sistema guarda as duas parcelas separadas para exibir a quebra.
  - **`TAXA_MERCADO_PAGO_PCT` depende do contrato da conta** e do prazo de recebimento (≈3,99% em 30 dias, 4,49% em 14, 4,99% na hora). Hoje está em 4,99%, valor de tabela — **confirmar no painel da cliente antes da produção**.
  - **Alterar a alíquota exige atualizar os quatro planos no MP**, que guardam o valor fechado e não a fórmula. Dá para fazer via `PUT /preapproval_plan/{id}` enviando só o `auto_recurring`, o que preserva `reason`, `back_url` e `status` e **mantém os IDs do `.env`** — não precisa recriar.
  - O preço anunciado no site deve ser o **total** (o que o cliente paga); a quebra entra como detalhe, como no e-mail de confirmação.
  - Com o repasse integral, `dashboard-agg` somar `preco_centavos` passa a estar **correto**: é exatamente o líquido que o cinema recebe.

---

## 4. Modelo de Dados (Firebase Firestore)

`clientes` é a fonte de verdade para dados pessoais. As demais coleções referenciam por `id_cliente` e não duplicam nome/e-mail.

### `planos` — configuração (pode ser constante em código ou coleção)
| Campo | Tipo | Observação |
|---|---|---|
| `id` | enum | `member` \| `fan` \| `lover` \| `drive` |
| `nome` | string | |
| `acessos_mes` | number | |
| `pessoas_por_acesso` | number | `1`, exceto `drive` = `4` |
| `preco_centavos` | number | mensal; evita float |
| `desconto_lanchonete_pct` | number | `0` quando o plano não dá desconto |
| `beneficios` | string[] | texto do anúncio, para carteirinha e e-mail |
| `ativo` | boolean | |

### `clientes`
| Campo | Tipo | Observação |
|---|---|---|
| `id` | string | UUID v4 |
| `email` | string | único, indexado |
| `nome` | string | |
| `telefone` | string? | opcional |
| `assinatura_ativa` | boolean | denormalizado para consulta rápida |
| `total_acessos_utilizados` | number | acumulado histórico |
| `data_primeiro_acesso` | timestamp? | |
| `data_ultimo_acesso` | timestamp? | |
| `consentimento_email` | boolean | LGPD |
| `created_at` / `updated_at` | timestamp | |

### `assinaturas`
| Campo | Tipo | Observação |
|---|---|---|
| `id` | string | UUID v4 |
| `id_cliente` | string | referência |
| `plano` | enum | `member` \| `fan` \| `lover` \| `drive` |
| `acessos_disponiveis` | number | saldo atual |
| `acessos_originais` | number | valor do reset |
| `pessoas_por_acesso` | number | copiado do plano na contratação, para não alterar assinaturas vigentes quando o plano mudar |
| `data_inicio` | timestamp | |
| `data_vencimento` | timestamp | |
| `data_proximo_reset` | timestamp | usado pelo reset lazy |
| `status` | enum | `ativa` \| `cancelada` \| `pausada` \| `vencida` \| `pendente` |
| `motivo_cancelamento` | string? | `estorno` \| `chargeback` \| `cliente` |
| `preapproval_id` | string | ID da assinatura recorrente no Mercado Pago |
| `created_at` / `updated_at` | timestamp | |

### `carteirinhas`
| Campo | Tipo | Observação |
|---|---|---|
| `id` | string | UUID v4 |
| `id_assinatura` | string | referência |
| `qr_code` | string | **UUID v4, nunca sequencial** |
| `codigo_numerico` | string | 8 dígitos, fallback quando o QR falha |
| `pdf_url` | string | URL assinada do Firebase Storage |
| `numero_carteirinha` | string | identificador visual, ex. `CDI-2026-0042` |
| `data_geracao` | timestamp | |
| `ativa` | boolean | |

### `acessos`
| Campo | Tipo | Observação |
|---|---|---|
| `id` | string | UUID v4 |
| `id_carteirinha` / `id_assinatura` / `id_cliente` | string | referências |
| `data_hora` | timestamp | indexado |
| `data` | string | `AAAA-MM-DD` (fuso America/Sao_Paulo) — frequência |
| `dia_semana` | number | `0`=domingo … `6`=sábado — frequência |
| `hora` | number | `0`–`23` (fuso America/Sao_Paulo) — frequência |
| `pessoas` | number | quantas entraram neste acesso; hoje sempre `1` |
| `acessos_restantes_apos` | number | |
| `status` | enum | `autorizado` \| `bloqueado` |
| `motivo_bloqueio` | string? | |
| `duplicado_hoje` | boolean | segunda entrada no mesmo dia — bloqueia, salvo liberação do operador |
| `duplicado_liberado_por` | string? | e-mail de quem liberou a segunda entrada, quando houve |
| `operador` | string | e-mail de quem validou, para auditoria |
| `manual` | boolean | registrado sem leitura de QR |
| `created_at` | timestamp | |

> `data`/`dia_semana`/`hora` são derivados de `data_hora` (denormalizados) para análise de **frequência de uso** por dia/hora sem recalcular o timestamp. No `cliente`, `total_acessos_utilizados`, `data_primeiro_acesso` e `data_ultimo_acesso` complementam o resumo de frequência.

### `webhooks_recebidos`
O Mercado Pago **reenvia notificações**. Sem idempotência, um reenvio gera assinatura e carteirinha duplicadas.

| Campo | Tipo | Observação |
|---|---|---|
| `id` | string | ID do evento no Mercado Pago (chave de idempotência) |
| `tipo` | string | tipo da notificação |
| `payload` | map | corpo bruto recebido |
| `processado_em` | timestamp | |
| `resultado` | enum | `sucesso` \| `erro` \| `ignorado` |
| `erro` | string? | |

Antes de processar qualquer webhook: verificar se o `id` já existe. Se existir, responder 200 e encerrar.

---

## 5. Fluxos Principais

### 5.1 Assinatura
1. Cliente escolhe o plano na página do site.
2. Frontend chama `POST /api/assinaturas/checkout` com plano e e-mail.
3. Backend cria um **preapproval** no Mercado Pago e devolve a URL de checkout.
4. Cliente conclui o pagamento (sandbox durante os testes).
5. Mercado Pago envia webhook para `POST /api/webhooks/mercadopago`.
6. Backend valida a assinatura do webhook (header `x-signature`) e checa idempotência.
7. Cria/atualiza `clientes` e `assinaturas`, copiando `pessoas_por_acesso` do plano.
8. Gera a carteirinha em PDF com QR Code, envia ao Firebase Storage e grava em `carteirinhas`.
9. Envia e-mail de confirmação com o PDF anexado.

### 5.2 Acesso no cinema
1. Cliente apresenta a carteirinha (tela ou impressa).
2. Operador escaneia pela câmera ou digita o código numérico.
3. Painel chama `POST /api/acessos/validar`.
4. Backend, **em uma transação do Firestore**, verifica nesta ordem:
   - carteirinha existe e está ativa;
   - assinatura com status `ativa` ou `cancelada` (cancelar interrompe a renovação, não o mês pago), sem estorno, e dentro da validade;
   - se `data_proximo_reset` já passou → executa o reset antes de validar (ver 5.3);
   - `acessos_disponiveis > 0`;
   - se já houve acesso hoje com a mesma carteirinha → **bloqueia** (uma entrada por dia).
5. **Uma entrada por dia por carteirinha.** A segunda tentativa é bloqueada, mas o painel oferece "Liberar assim mesmo" para a reentrada legítima (o cliente saiu e voltou) ou o escaneamento duplicado. A liberação debita normalmente e grava `duplicado_liberado_por` com o operador, deixando a exceção auditável. Só acesso autorizado grava `data_ultimo_acesso`, então uma tentativa recusada mais cedo não impede a entrada de verdade depois.
6. Se autorizado: debita **1 acesso** e grava em `acessos` com `pessoas` = o valor informado pelo operador, limitado a `1..pessoas_por_acesso` da assinatura; sem informação, assume o teto.
7. Retorna o resultado ao painel com quantas pessoas o acesso cobre, o nome do plano e o **desconto da lanchonete**. E-mail de confirmação é enviado de forma assíncrona — falha de e-mail nunca bloqueia a entrada.

> A transação é obrigatória. Sem ela, dois escaneamentos simultâneos debitam apenas um acesso.

### 5.3 Reset mensal — modelo lazy
**Não usar `node-cron` como mecanismo principal.** O Railway reinicia containers a cada deploy e pode hibernar instâncias, então um cron in-process pode não disparar no dia 1º.

O reset é verificado sob demanda: sempre que uma assinatura é lida (validação de acesso, consulta de saldo, geração de carteirinha), se `data_proximo_reset <= agora`, o saldo é reposto e `data_proximo_reset` avança um mês. Idempotente, dentro da mesma transação.

Complemento opcional, só para disparar os e-mails de reset e vencimento: **Railway Cron Job** (serviço nativo, não cron em processo).

### 5.4 Ciclo de vida da assinatura
O Mercado Pago é a fonte da verdade sobre até quando o cliente está pago. A cada evento o backend busca o preapproval e grava `status` e `data_vencimento` (vinda do `next_payment_date`). Estados: `authorized`→`ativa`, `cancelled`→`cancelada`, `paused`→`pausada`, `pending`→`pendente`; desconhecido vira `pendente`, que bloqueia.

Cancelamento mantém o acesso até o fim do período pago. Inadimplência bloqueia quando o MP pausa a assinatura. Estorno e chargeback encerram o acesso na hora, com o motivo gravado. Detalhes em `docs/superpowers/specs/2026-09-15-ciclo-de-vida-assinatura-design.md`.

---

## 6. Funcionalidades

### Página de Planos (frontend)
Quatro cards, badge "Mais Popular" no plano Lover, preço com sufixo "/mês", comparação visual de benefícios, hover states, layout mobile-first e responsivo. Exibir quantas pessoas cada acesso cobre — o DRIVE é por veículo (até 4 pessoas), não por pessoa.

### Carteirinha Digital (PDF)
Formato **1080×1920 (9:16, tela de celular)**, uma arte por plano, entregue pelo design e versionada em `backend/assets/carteirinha/<plano>.jpg`.

**A carteirinha é composta SOBRE a arte, não desenhada do zero.** Todo o conteúdo fixo — cabeçalho, logo, ilustração, nome do plano, rótulos dos campos, selo do desconto, lista de benefícios e instruções de rodapé — já vem impresso no fundo, na tipografia original do design. O gerador desenha apenas os **sete valores variáveis** (nome, `Plano X | CDI-0000`, código numérico, acessos/mês, pessoas/acesso, próximo reset, validade) e o **QR Code**, em coordenadas extraídas do arquivo do Illustrator.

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

**Fase 2 — Railway:** backend em `seu-projeto.railway.app`, frontend ainda local ou estático, Mercado Pago ainda em sandbox.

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
3. ~~Preços finais~~ — **resolvido:** R$ 19,90 / 44,90 / 64,90 / 99,90.
4. ~~Cancelamento: o cliente perde o acesso na hora ou ao fim do período pago?~~ — **resolvido:** mantém o acesso até o fim do período pago; estorno e chargeback encerram na hora.
5. **Carteirinha compartilhável?** Se o QR pode ser repassado, considerar exigir conferência de nome na entrada.
6. **Benefício de aniversário (FAN e LOVER):** qual é o benefício, e como capturar a data de nascimento — o Mercado Pago não devolve esse dado e `clientes` ainda não tem o campo. Hoje o benefício só aparece listado na carteirinha e no e-mail, sem automação.
7. **Criar os quatro planos no painel do Mercado Pago** e preencher `MERCADO_PAGO_PLAN_MEMBER/FAN/LOVER/DRIVE` no `.env`. As assinaturas de teste antigas ficaram com `plano` inválido e devem ser apagadas do Firestore.
