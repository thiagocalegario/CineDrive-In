# Ciclo de vida da assinatura

**Data:** 2026-09-15
**Status:** aprovado, aguardando implementação

## Problema

O backend sabe criar assinaturas, mas nunca atualizá-las. `processarAssinatura` descarta
qualquer preapproval cujo status não seja `authorized`, e `data_vencimento` é escrita uma
única vez, na criação (`webhook.service.ts:69`, `agora + 1 mês`). Nenhum código a atualiza
depois — confirmado rastreando todas as ocorrências do campo.

Três consequências, em ordem de gravidade:

1. **Cliente adimplente é bloqueado após ~30 dias.** A cobrança mensal é aprovada, o webhook
   chega, enriquece o cliente, envia e-mail — e não estende a assinatura. Como
   `decidir-acesso.ts:83` bloqueia quando `data_vencimento < agora`, a carteirinha para de
   funcionar. Pior: o reset lazy repõe o saldo normalmente, então o cliente chega à portaria
   com os ingressos do mês cheios e recebe "Assinatura vencida". As assinaturas de teste
   atuais vencem em 14/10/2026.
2. **Cancelamento não tem efeito.** O cliente cancela no Mercado Pago, o evento chega, é
   ignorado, e a carteirinha continua válida até a data de vencimento original.
3. **Inadimplência não tem efeito.** Pagamento recusado cai em `fim.ignorar`; nada muda.

A raiz é comum: o sistema trata um único evento do ciclo de vida e descarta o resto.

## Decisões de negócio

| Situação | Regra | Quem decidiu |
|---|---|---|
| Cliente cancela | mantém acesso até o fim do período já pago | Thiago, 15/09/2026 (resolve §15 #4) |
| Cobrança falha | bloqueia quando o Mercado Pago pausar a assinatura | Thiago, 15/09/2026 |
| Estorno / chargeback | encerra o período pago imediatamente | Thiago |

A regra de inadimplência delega a tolerância ao Mercado Pago, que já faz várias tentativas
de cobrança antes de pausar. Não mantemos prazo próprio, para não ter duas regras de
carência a sincronizar.

## Abordagem

**O Mercado Pago é a fonte da verdade sobre até quando o cliente está pago.** A cada evento,
buscamos o preapproval na API e usamos o `next_payment_date` que ele devolve como
`data_vencimento`, em vez de calcular datas por conta própria.

Descartadas:

- **Calcular `+1 mês` a cada pagamento aprovado.** Evita uma chamada de API, mas nossa data
  diverge da do MP com o tempo — cobrança que atrasa um dia, meses de 28 a 31 dias,
  retentativa bem-sucedida no terceiro dia. Cada divergência vira cliente bloqueado
  indevidamente ou entrando de graça. É a mesma classe de erro que causou o bug atual.
- **Reconciliação periódica.** Protege contra webhook perdido, mas exige agendamento e é mais
  peça para manter. Vale como complemento depois, junto do Railway Cron previsto no §7.

## Estados

Valores do Mercado Pago (verificados na documentação): `pending`, `authorized`, `paused`,
`cancelled`.

| Mercado Pago | Nosso status | Significado |
|---|---|---|
| `authorized` | `ativa` | pagando em dia |
| `cancelled` | `cancelada` | não renova mais; o período pago continua valendo |
| `paused` | `pausada` *(novo)* | o MP desistiu de cobrar — inadimplente |
| `pending` | `pendente` | nunca chegou a pagar |

`pausada` é acrescentado ao enum em vez de reaproveitar `vencida` porque, na tela do operador,
as duas situações pedem conversas diferentes: "seu plano acabou" versus "seu cartão foi
recusado".

> **Armadilha de grafia:** a API do MP **responde** `cancelled` (dois L), mas o cancelamento
> via `PUT /preapproval/{id}` usa `canceled` (um L). O mapeamento deve aceitar a forma que a
> API devolve.

## Regra de acesso

Substitui as duas checagens atuais de `decidir-acesso.ts`:

```
acesso permitido  se  status ∈ {ativa, cancelada}
                  E  motivo_cancelamento ∉ {estorno, chargeback}
                  E  data_vencimento >= agora
```

Cancelar apenas interrompe a renovação; quem decide até quando o cliente entra é a
`data_vencimento`. `pausada` e `pendente` bloqueiam de imediato, porque nesses casos não
existe período pago a honrar.

A cláusula do `motivo_cancelamento` existe porque estorno e chargeback devolvem o dinheiro do
período: não há período pago a honrar, mesmo que a `data_vencimento` ainda esteja no futuro.
Bloquear por motivo, e não por manipulação de data, deixa a regra explícita e auditável —
ajustar `data_vencimento = agora` faria o bloqueio depender de um milissegundo na comparação.

Mensagens de bloqueio, específicas porque quem lê é o operador com o cliente à frente:

| Situação | Mensagem |
|---|---|
| `pausada` | Pagamento pendente — peça para atualizar o cartão |
| `pendente` | Assinatura não confirmada |
| estorno ou chargeback | Assinatura cancelada por estorno |
| `data_vencimento` no passado | Assinatura encerrada |
| carteirinha inativa | Carteirinha inativa *(inalterada)* |

A ordem de avaliação do `decidir-acesso` permanece: carteirinha, assinatura, vencimento,
reset lazy, saldo. Assim uma assinatura bloqueada não dispara reset de saldo.

## Componentes

### `sincronizarAssinatura(preapprovalId)` — novo, em `webhook.service.ts`

Operação única, chamada pelos dois tipos de evento:

1. busca o preapproval no Mercado Pago;
2. mapeia o status;
3. se a assinatura existe → atualiza `status` e `data_vencimento`;
4. se não existe e está `authorized` → cria cliente, assinatura, carteirinha e dispara o
   e-mail de confirmação, como hoje.

**Por que os dois eventos chamam a mesma operação:** `subscription_preapproval` já chega com
`action: "updated"` (confirmado no payload real capturado em 14/09). Não há certeza de que o
MP emite esse evento a cada renovação, então `subscription_authorized_payment` também
sincroniza. Qualquer um dos caminhos captura a renovação, e quem chegar depois reescreve o
mesmo estado.

**Resistência a eventos fora de ordem:** como o estado atual é sempre buscado na API do MP e
nunca lido do corpo da notificação, um evento atrasado não regride o estado. Essa é a mesma
classe de problema que causou a falha do e-mail de confirmação em 14/09.

**Preservação do período pago:** quando a assinatura é cancelada, o MP pode devolver
`next_payment_date` vazio. Nesse caso a `data_vencimento` já gravada é preservada — sobrescrever
apagaria justamente o período que o cliente pagou.

### `mapearStatusMP(status)` — novo, função pura

Traduz o status do MP para o nosso. Testável isoladamente. Status desconhecido é tratado como
`pendente` (bloqueia) e registrado em log, para que uma mudança futura na API do MP falhe de
forma segura em vez de liberar acesso.

### Estorno e chargeback — em `processarPagamento`

Pagamento com status `refunded` ou `charged_back` encerra o período pago na hora:
`status = cancelada` e `motivo_cancelamento` preenchido (`estorno` ou `chargeback`). A
`data_vencimento` **não** é manipulada — quem bloqueia é a cláusula do motivo na regra de
acesso, o que mantém o registro do período originalmente contratado intacto para auditoria.

O enriquecimento de cliente e o e-mail de confirmação continuam como estão.

## Modelo de dados

| Campo | Mudança |
|---|---|
| `Assinatura.status` | enum ganha `pausada` |
| `Assinatura.motivo_cancelamento` | novo, opcional: `estorno` \| `chargeback` \| `cliente` |

Nenhuma migração é necessária: assinaturas existentes se corrigem sozinhas no próximo evento.
Uma sincronização pode ser forçada para não esperar.

## Efeitos no painel

A consulta por carteirinha passa a exibir o status real e, quando houver, o motivo do
cancelamento — é a tela usada para responder "por que não estou entrando?".

**Mudança de significado no dashboard:** `assinantes_ativos` conta `status === 'ativa'`. Um
cliente que cancelou mas ainda tem período pago deixa de aparecer nesse número, embora
continue entrando no cinema. Decidido manter assim: o número serve para projetar receita, e
esse cliente não renova.

## Testes

Funções puras, por TDD:

- `mapearStatusMP`: os quatro status do MP e um desconhecido.
- `decidirAcesso`, casos que hoje falham ou não existem:
  - cliente adimplente 40 dias após a contratação → **autorizado** (é o bug principal);
  - cancelado dentro do período pago → autorizado;
  - cancelado após o período → bloqueado, "Assinatura encerrada";
  - pausado → bloqueado, mensagem de pagamento pendente;
  - pendente → bloqueado;
  - estornado dentro do período pago → bloqueado (a cláusula do motivo vence a data).

Com mocks existentes, em `webhook.test.ts`:

- evento de preapproval de assinatura já existente → atualiza em vez de criar;
- `next_payment_date` ausente no cancelamento → `data_vencimento` preservada;
- pagamento `refunded` → assinatura cancelada com motivo.

## Fora de escopo

- E-mail de aviso de vencimento (§6) — depende do Railway Cron.
- Reconciliação periódica contra a API do MP — fatia própria, depois do Cron.
- Autenticação real do painel — pendência anterior, independente desta.
