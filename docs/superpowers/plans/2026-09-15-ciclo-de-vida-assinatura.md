# Ciclo de Vida da Assinatura — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o backend acompanhar o ciclo de vida da assinatura no Mercado Pago — renovação, cancelamento, inadimplência e estorno — em vez de só criar assinaturas e nunca atualizá-las.

**Architecture:** O Mercado Pago é a fonte da verdade sobre até quando o cliente está pago. Uma operação única, `sincronizarAssinatura`, busca o preapproval na API a cada evento, mapeia o status e grava `status` + `data_vencimento` (vinda do `next_payment_date` do MP). Os dois tipos de evento convergem nela. A regra de acesso passa a permitir assinatura cancelada dentro do período já pago.

**Tech Stack:** Node.js, TypeScript, Express, Firestore (Admin SDK), SDK `mercadopago`, Vitest.

**Spec:** `docs/superpowers/specs/2026-09-15-ciclo-de-vida-assinatura-design.md`

## Global Constraints

- Português nos comentários, nomes de domínio e mensagens ao usuário; o código segue o estilo do repositório.
- Toda entrada validada com Zod; controllers nunca acessam o Firestore direto (§11 do CLAUDE.md).
- Falha de e-mail nunca bloqueia fluxo crítico — logar e seguir (§10).
- O webhook responde 200 para processado, ignorado ou duplicado, para o MP parar de reenviar.
- Testes com Vitest: `npx vitest run`. Typecheck: `npx tsc --noEmit`. Ambos rodam de `backend/`.
- Todos os comandos deste plano assumem `cwd = /Users/thiagocalegario/Desktop/Claude/backend`.
- A API do MP **responde** `cancelled` (dois L). Não escrever `canceled`.

## Estrutura de arquivos

| Arquivo | Responsabilidade | Ação |
|---|---|---|
| `src/types/models.ts` | tipos do domínio | modificar: `pausada`, `motivo_cancelamento` |
| `src/services/assinatura-status.ts` | traduzir status do MP para o nosso | **criar** |
| `src/services/decidir-acesso.ts` | regra pura de acesso | modificar: nova regra |
| `src/services/mercadopago.service.ts` | cliente da API do MP | modificar: `next_payment_date` |
| `src/services/assinaturas.repo.ts` | persistência de assinaturas | modificar: `atualizarCicloDeVida` |
| `src/services/webhook.service.ts` | orquestração dos eventos | modificar: `sincronizarAssinatura` |
| `src/services/consulta.service.ts` | consulta do painel | modificar: expor motivo |

---

### Task 1: Status `pausada` e tradução do status do Mercado Pago

**Files:**
- Modify: `src/types/models.ts:5` (enum `AssinaturaStatus`), `src/types/models.ts:39-57` (interface `Assinatura`)
- Create: `src/services/assinatura-status.ts`
- Test: `tests/assinatura-status.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `mapearStatusMP(statusMP: string): AssinaturaStatus`, `STATUS_MP_CONHECIDOS: ReadonlySet<string>`, `MotivoCancelamento = 'estorno' | 'chargeback' | 'cliente'`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `tests/assinatura-status.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { mapearStatusMP, STATUS_MP_CONHECIDOS } from '../src/services/assinatura-status.js';

describe('mapearStatusMP', () => {
  it.each([
    ['authorized', 'ativa'],
    ['cancelled', 'cancelada'],
    ['paused', 'pausada'],
    ['pending', 'pendente'],
  ])('traduz %s do Mercado Pago em %s', (mp, nosso) => {
    expect(mapearStatusMP(mp)).toBe(nosso);
  });

  // Se o MP criar um status novo, o seguro é bloquear o acesso — nunca liberar.
  it('trata status desconhecido como pendente', () => {
    expect(mapearStatusMP('status_que_o_mp_inventou')).toBe('pendente');
    expect(mapearStatusMP('')).toBe('pendente');
  });

  it('reconhece exatamente os quatro status documentados', () => {
    expect([...STATUS_MP_CONHECIDOS].sort()).toEqual([
      'authorized',
      'cancelled',
      'paused',
      'pending',
    ]);
  });

  it('usa a grafia que a API devolve (cancelled, dois L)', () => {
    expect(STATUS_MP_CONHECIDOS.has('cancelled')).toBe(true);
    expect(STATUS_MP_CONHECIDOS.has('canceled')).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/assinatura-status.test.ts`
Expected: FAIL com `Failed to load url ../src/services/assinatura-status.js`

- [ ] **Step 3: Acrescentar `pausada` e `motivo_cancelamento` ao modelo**

Em `src/types/models.ts`, trocar a linha do enum:

```typescript
export type AssinaturaStatus = 'ativa' | 'cancelada' | 'vencida' | 'pausada' | 'pendente';
```

E acrescentar, dentro de `interface Assinatura`, logo abaixo de `status`:

```typescript
  /** Por que a assinatura foi cancelada — auditoria e regra de acesso (estorno bloqueia). */
  motivo_cancelamento?: MotivoCancelamento;
```

E, acima de `interface Plano`, o tipo:

```typescript
export type MotivoCancelamento = 'estorno' | 'chargeback' | 'cliente';
```

- [ ] **Step 4: Criar o tradutor**

Criar `src/services/assinatura-status.ts`:

```typescript
import type { AssinaturaStatus } from '../types/models.js';

// Tradução do status do preapproval do Mercado Pago para o nosso domínio.
// A API responde `cancelled` (dois L) — a grafia `canceled` só vale no PUT
// que cancela a assinatura, e não aparece em resposta.
const MAPA: Record<string, AssinaturaStatus> = {
  authorized: 'ativa',
  cancelled: 'cancelada',
  paused: 'pausada',
  pending: 'pendente',
};

export const STATUS_MP_CONHECIDOS: ReadonlySet<string> = new Set(Object.keys(MAPA));

// Status desconhecido vira `pendente`, que bloqueia o acesso: se o Mercado Pago
// criar um estado novo, falhamos fechado em vez de liberar entrada indevida.
export function mapearStatusMP(statusMP: string): AssinaturaStatus {
  return MAPA[statusMP] ?? 'pendente';
}
```

- [ ] **Step 5: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/assinatura-status.test.ts`
Expected: PASS (7 testes)

- [ ] **Step 6: Typecheck e suíte completa**

Run: `npx tsc --noEmit && npx vitest run`
Expected: sem erros de tipo; todos os testes passando.

- [ ] **Step 7: Commit**

```bash
git add src/types/models.ts src/services/assinatura-status.ts tests/assinatura-status.test.ts
git commit -m "Traduz o status do preapproval do Mercado Pago para o domínio

Acrescenta o status 'pausada' (inadimplência) e o campo motivo_cancelamento.
Status desconhecido do MP vira 'pendente', que bloqueia — falhar fechado
evita liberar entrada se a API ganhar um estado novo."
```

---

### Task 2: Nova regra de acesso

**Files:**
- Modify: `src/services/decidir-acesso.ts:1-8` (interface), `src/services/decidir-acesso.ts:75-90` (regra)
- Test: `tests/decidir-acesso.test.ts`

**Interfaces:**
- Consumes: `MotivoCancelamento` da Task 1.
- Produces: `AssinaturaParaDecisao` ganha `motivo_cancelamento?: string`. Comportamento: acesso permitido se `status ∈ {ativa, cancelada}` E motivo não for estorno/chargeback E `data_vencimento >= agora`.

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar em `tests/decidir-acesso.test.ts`, antes do fechamento do `describe`:

```typescript
  // O bug que motivou esta fatia: o cliente paga em dia, o MP estende a
  // assinatura, e ele precisa continuar entrando depois de 30 dias.
  it('autoriza cliente adimplente 40 dias depois da contratação', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        data_vencimento: new Date('2026-09-01T00:00:00-03:00'),
        data_proximo_reset: new Date('2026-09-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora: new Date('2026-08-25T15:00:00-03:00'),
    });
    expect(d.autorizado).toBe(true);
  });

  // Cancelar interrompe a renovação, não o mês já pago.
  it('autoriza assinatura cancelada dentro do período já pago', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'cancelada' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(true);
  });

  it('bloqueia assinatura cancelada depois do período pago', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        status: 'cancelada',
        data_vencimento: new Date('2026-07-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toBe('Assinatura encerrada');
  });

  // Inadimplência não tem período pago a honrar.
  it('bloqueia assinatura pausada por falta de pagamento', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'pausada' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/cart[ãa]o/i);
  });

  it('bloqueia assinatura pendente de confirmação', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'pendente' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toBe('Assinatura não confirmada');
  });

  // O dinheiro voltou: não há período pago, mesmo com a data no futuro.
  it('bloqueia assinatura estornada ainda dentro do período', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'cancelada', motivo_cancelamento: 'estorno' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/estorno/i);
  });

  it('bloqueia chargeback do mesmo jeito que estorno', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'cancelada', motivo_cancelamento: 'chargeback' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
  });

  it('não repõe saldo de assinatura bloqueada', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        status: 'pausada',
        acessos_disponiveis: 0,
        acessos_originais: 3,
        data_proximo_reset: new Date('2026-07-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.reset_aplicado).toBe(false);
  });
```

O teste existente `bloqueia sem assinatura ou com status não-ativa` usa `status: 'cancelada'`, que agora é autorizado dentro do período. Substituir esse caso por `'pausada'`:

```typescript
  it('bloqueia sem assinatura ou com status não-ativa', () => {
    expect(decidirAcesso({ carteirinhaAtiva: true, assinatura: null, ultimoAcesso: null, agora }).autorizado).toBe(false);
    const d = decidirAcesso({ carteirinhaAtiva: true, assinatura: assin({ status: 'pausada' }), ultimoAcesso: null, agora });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/pagamento|cart[ãa]o/i);
  });
```

E o teste `bloqueia assinatura vencida` espera a mensagem `/vencida/i`, que muda para "Assinatura encerrada". Trocar a asserção:

```typescript
    expect(d.motivo_bloqueio).toBe('Assinatura encerrada');
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npx vitest run tests/decidir-acesso.test.ts`
Expected: FAIL — os casos de `cancelada` autorizada e as mensagens novas.

- [ ] **Step 3: Implementar a regra**

Em `src/services/decidir-acesso.ts`, acrescentar o campo à interface:

```typescript
export interface AssinaturaParaDecisao {
  status: string;
  data_vencimento: Date;
  acessos_disponiveis: number;
  acessos_originais: number;
  data_proximo_reset: Date;
  pessoas_por_acesso: number;
  /** Estorno e chargeback bloqueiam mesmo dentro do período pago. */
  motivo_cancelamento?: string;
}
```

Acrescentar, acima de `export function decidirAcesso`:

```typescript
// Estorno e chargeback devolvem o dinheiro do período: não há período pago a
// honrar, mesmo com data_vencimento no futuro.
const MOTIVOS_QUE_BLOQUEIAM = new Set(['estorno', 'chargeback']);

// Status que permitem entrada: `cancelada` continua valendo até o vencimento,
// porque cancelar interrompe a renovação, não o mês já pago.
const STATUS_COM_ACESSO = new Set(['ativa', 'cancelada']);

// Mensagem para o operador, que lê isso com o cliente à frente.
function motivoBloqueioDaAssinatura(a: AssinaturaParaDecisao): string | null {
  if (a.status === 'pausada') return 'Pagamento pendente — peça para atualizar o cartão';
  if (a.status === 'pendente') return 'Assinatura não confirmada';
  if (!STATUS_COM_ACESSO.has(a.status)) return 'Assinatura inativa ou inexistente';
  if (a.motivo_cancelamento && MOTIVOS_QUE_BLOQUEIAM.has(a.motivo_cancelamento)) {
    return 'Assinatura cancelada por estorno';
  }
  return null;
}
```

Substituir o bloco de checagem (hoje nas linhas 79-85, as duas condições de status e vencimento) por:

```typescript
  const a = e.assinatura;
  if (!a) {
    return bloqueio('Assinatura inativa ou inexistente');
  }
  const motivoStatus = motivoBloqueioDaAssinatura(a);
  if (motivoStatus) {
    return bloqueio(motivoStatus, { data_proximo_reset: a.data_proximo_reset });
  }
  if (a.data_vencimento.getTime() < e.agora.getTime()) {
    return bloqueio('Assinatura encerrada', { data_proximo_reset: a.data_proximo_reset });
  }
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npx vitest run tests/decidir-acesso.test.ts`
Expected: PASS

- [ ] **Step 5: Passar o motivo adiante no service**

Em `src/services/acessos.service.ts`, no objeto `assinatura` montado dentro da transação (hoje por volta da linha 101), acrescentar o campo:

```typescript
          pessoas_por_acesso: (assinData['pessoas_por_acesso'] as number) ?? 1,
          ...(assinData['motivo_cancelamento']
            ? { motivo_cancelamento: assinData['motivo_cancelamento'] as string }
            : {}),
```

- [ ] **Step 6: Typecheck e suíte completa**

Run: `npx tsc --noEmit && npx vitest run`
Expected: tudo passando.

- [ ] **Step 7: Commit**

```bash
git add src/services/decidir-acesso.ts src/services/acessos.service.ts tests/decidir-acesso.test.ts
git commit -m "Acesso respeita o período pago de assinatura cancelada

Cancelar passa a interromper apenas a renovação: quem decide até quando o
cliente entra é a data_vencimento. 'pausada' e 'pendente' bloqueiam na hora,
porque não há período pago a honrar, e estorno/chargeback bloqueiam mesmo
com a data no futuro — o dinheiro voltou.

Mensagens de bloqueio ficam específicas: o operador lê isso com o cliente
à frente."
```

---

### Task 3: Sincronizar a assinatura com o Mercado Pago

**Files:**
- Modify: `src/services/mercadopago.service.ts:7-15` (`PreapprovalMP`)
- Modify: `src/services/assinaturas.repo.ts` (novo `atualizarCicloDeVida`, `motivo_cancelamento` em `AssinaturaDetalhe`)
- Modify: `src/services/webhook.service.ts` (`sincronizarAssinatura`, ligação dos dois eventos)
- Test: `tests/webhook.test.ts`

**Interfaces:**
- Consumes: `mapearStatusMP`, `STATUS_MP_CONHECIDOS` (Task 1).
- Produces: `assinaturasRepo.atualizarCicloDeVida(id: string, patch: CicloDeVidaPatch): Promise<void>` com `CicloDeVidaPatch = { status: AssinaturaStatus; data_vencimento?: Date; motivo_cancelamento?: MotivoCancelamento }`.

- [ ] **Step 1: Escrever os testes que falham**

Em `tests/webhook.test.ts`, acrescentar `buscarPorId` e `atualizarCicloDeVida` ao mock do repositório de assinaturas:

```typescript
vi.mock('../src/services/assinaturas.repo.js', () => ({
  criarSeNaoExiste: vi.fn(),
  buscarPorId: vi.fn(),
  atualizarCicloDeVida: vi.fn(),
}));
```

No `beforeEach`, acrescentar o padrão "assinatura ainda não existe":

```typescript
  vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(null);
  vi.mocked(assinaturasRepo.atualizarCicloDeVida).mockResolvedValue();
```

Acrescentar os casos:

```typescript
  // Renovação: o MP estende a assinatura e nós copiamos a data dele.
  it('atualiza vencimento e status de assinatura já existente', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-09-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-09-14T00:00:00Z'),
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: '2026-10-14T11:09:13.000-04:00',
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(res.status).toBe(200);
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'ativa',
      data_vencimento: new Date('2026-10-14T11:09:13.000-04:00'),
    });
  });

  it('marca como cancelada quando o MP cancela', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'cancelled',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    // Sem next_payment_date, a data_vencimento gravada é preservada — é
    // exatamente o período que o cliente pagou e tem direito de usar.
    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'cancelada',
      motivo_cancelamento: 'cliente',
    });
  });

  it('marca como pausada quando o MP pausa por falta de pagamento', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'paused',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'pausada',
    });
  });

  it('não cria assinatura quando ela não existe e o status não é autorizado', async () => {
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'cancelled',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(res.body.resultado).toBe('ignorado');
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
    expect(assinaturasRepo.atualizarCicloDeVida).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npx vitest run tests/webhook.test.ts`
Expected: FAIL — `atualizarCicloDeVida` não existe e a assinatura existente ainda seria recriada.

- [ ] **Step 3: Expor `next_payment_date` no cliente do MP**

Em `src/services/mercadopago.service.ts`, acrescentar o campo à interface:

```typescript
export interface PreapprovalMP {
  id: string;
  status: string;
  preapproval_plan_id?: string;
  payer_id?: number;
  payer_first_name?: string;
  payer_last_name?: string;
  payer_email?: string;
  /** Data da próxima cobrança — fonte da verdade do vencimento (ISO 8601). */
  next_payment_date?: string;
}
```

- [ ] **Step 4: Acrescentar a escrita no repositório**

Em `src/services/assinaturas.repo.ts`, acrescentar `motivo_cancelamento` a `AssinaturaDetalhe`:

```typescript
export interface AssinaturaDetalhe {
  id: string;
  plano: PlanoId;
  id_cliente: string;
  status: string;
  acessos_disponiveis: number;
  pessoas_por_acesso: number;
  data_vencimento: Date;
  data_proximo_reset: Date;
  motivo_cancelamento?: MotivoCancelamento;
}
```

E, no retorno de `buscarPorId`, logo após `data_proximo_reset`:

```typescript
    ...(d['motivo_cancelamento']
      ? { motivo_cancelamento: d['motivo_cancelamento'] as MotivoCancelamento }
      : {}),
```

Acrescentar ao topo do arquivo o import do tipo (junto dos que já existem):

```typescript
import type { Assinatura, AssinaturaStatus, MotivoCancelamento, PlanoId } from '../types/models.js';
```

E acrescentar a função, depois de `marcarConfirmacaoEnviada`:

```typescript
export interface CicloDeVidaPatch {
  status: AssinaturaStatus;
  /** Ausente preserva o vencimento gravado — o período que o cliente já pagou. */
  data_vencimento?: Date;
  motivo_cancelamento?: MotivoCancelamento;
}

// Atualiza o ciclo de vida sem tocar em saldo nem em datas de reset: quem
// manda nisso é o reset lazy (§5.3).
export async function atualizarCicloDeVida(id: string, patch: CicloDeVidaPatch): Promise<void> {
  const dados: Record<string, unknown> = { status: patch.status, updated_at: new Date() };
  if (patch.data_vencimento) dados['data_vencimento'] = patch.data_vencimento;
  if (patch.motivo_cancelamento) dados['motivo_cancelamento'] = patch.motivo_cancelamento;
  await getFirestore().collection(COLLECTION).doc(id).set(dados, { merge: true });
}
```

- [ ] **Step 5: Escrever `sincronizarAssinatura` no webhook**

Em `src/services/webhook.service.ts`, acrescentar os imports:

```typescript
import { mapearStatusMP, STATUS_MP_CONHECIDOS } from './assinatura-status.js';
import type { MotivoCancelamento } from '../types/models.js';
```

Renomear a função `processarAssinatura` existente para `criarAssinatura` e mudar sua assinatura para receber o preapproval já buscado, removendo de dentro dela a chamada `buscarPreapproval` e as duas primeiras guardas (`status !== 'authorized'` e busca do plano continua):

```typescript
// Cria cliente, assinatura e carteirinha a partir de um preapproval autorizado.
async function criarAssinatura(
  pre: PreapprovalMP,
  dataId: string,
  fim: Finalizador,
): Promise<ResultadoProcessamento> {
  const plano = getPlanoPorPreapprovalPlanId(pre.preapproval_plan_id ?? '');
  if (!plano) {
    return fim.ignorar(`plano desconhecido: ${pre.preapproval_plan_id}`);
  }
  // ... o restante do corpo atual permanece igual, a partir de `const payerId = pre.payer_id;`
}
```

Acrescentar o import do tipo no topo:

```typescript
import { buscarPreapproval, buscarAuthorizedPayment, buscarPagamento, type PreapprovalMP } from './mercadopago.service.js';
```

Acrescentar a nova função:

```typescript
// Ponto único de sincronização (spec: ciclo de vida). Busca o estado atual no
// Mercado Pago em vez de confiar no corpo da notificação — assim um evento
// atrasado nunca regride o estado gravado.
async function sincronizarAssinatura(
  dataId: string,
  fim: Finalizador,
): Promise<ResultadoProcessamento> {
  const pre = await buscarPreapproval(dataId);

  if (!STATUS_MP_CONHECIDOS.has(pre.status)) {
    logger.warn(
      { preapproval: dataId, status_mp: pre.status },
      'Status de preapproval desconhecido — tratado como pendente',
    );
  }
  const status = mapearStatusMP(pre.status);

  const existente = await assinaturasRepo.buscarPorId(dataId);
  if (!existente) {
    if (status !== 'ativa') {
      return fim.ignorar(`assinatura inexistente e status ${pre.status}`);
    }
    return criarAssinatura(pre, dataId, fim);
  }

  // Estorno e chargeback já foram registrados pelo evento de pagamento; não
  // deixar o cancelamento subsequente sobrescrever o motivo real.
  const motivo: MotivoCancelamento | undefined =
    status === 'cancelada' && !existente.motivo_cancelamento ? 'cliente' : undefined;

  await assinaturasRepo.atualizarCicloDeVida(dataId, {
    status,
    // Sem next_payment_date (acontece no cancelamento), preserva o vencimento
    // gravado — é o período que o cliente pagou e tem direito de usar.
    ...(pre.next_payment_date ? { data_vencimento: new Date(pre.next_payment_date) } : {}),
    ...(motivo ? { motivo_cancelamento: motivo } : {}),
  });

  return fim.sucesso();
}
```

Trocar, no final de `processarNotificacao`, a chamada do evento de assinatura:

```typescript
  if (tipo === TIPO_ASSINATURA) {
    return sincronizarAssinatura(dataId, fim);
  }
```

- [ ] **Step 6: Rodar e confirmar que passa**

Run: `npx vitest run tests/webhook.test.ts`
Expected: PASS

- [ ] **Step 7: Typecheck e suíte completa**

Run: `npx tsc --noEmit && npx vitest run`
Expected: tudo passando.

- [ ] **Step 8: Commit**

```bash
git add src/services/mercadopago.service.ts src/services/assinaturas.repo.ts src/services/webhook.service.ts tests/webhook.test.ts
git commit -m "Sincroniza a assinatura com o Mercado Pago a cada evento

O webhook passa a atualizar assinaturas existentes em vez de só criar novas.
A data de vencimento vem do next_payment_date do MP, que é quem cobra e
portanto sabe até quando o cliente está pago — calcular +1 mês por conta
própria foi o que quebrou clientes adimplentes após 30 dias.

O estado atual é sempre buscado na API, nunca lido do corpo da notificação,
então um evento fora de ordem não regride o que já foi gravado."
```

---

### Task 4: Renovação pelo evento de pagamento, estorno e chargeback

**Files:**
- Modify: `src/services/webhook.service.ts` (`processarPagamento`)
- Test: `tests/webhook.test.ts`

**Interfaces:**
- Consumes: `sincronizarAssinatura` e `atualizarCicloDeVida` (Task 3).
- Produces: nada novo.

- [ ] **Step 1: Escrever os testes que falham**

Em `tests/webhook.test.ts`, dentro do bloco que trata o evento de pagamento, acrescentar:

```typescript
  // Não há garantia de que o MP emita o evento de preapproval a cada
  // renovação — o de pagamento também sincroniza, e quem chegar depois
  // reescreve o mesmo estado.
  it('sincroniza a assinatura no pagamento aprovado', async () => {
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'approved',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'comprador@teste.com',
      nome: 'Test User',
      status: 'approved',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: '2026-11-14T11:09:13.000-04:00',
    });
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
    });

    await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'ativa',
      data_vencimento: new Date('2026-11-14T11:09:13.000-04:00'),
    });
  });

  it.each([['refunded', 'estorno'], ['charged_back', 'chargeback']])(
    'encerra o período pago quando o pagamento é %s',
    async (statusPagamento, motivoEsperado) => {
      vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
        payment_id: '999',
        status: statusPagamento,
        preapproval_id: 'pa-1',
      });
      vi.mocked(buscarPagamento).mockResolvedValue({
        payer_id: 3563024306,
        email: 'comprador@teste.com',
        nome: 'Test User',
        status: statusPagamento,
      });

      const res = await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

      expect(res.status).toBe(200);
      expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
        status: 'cancelada',
        motivo_cancelamento: motivoEsperado,
      });
    },
  );

  it('não envia e-mail de confirmação em pagamento estornado', async () => {
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'refunded',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'comprador@teste.com',
      nome: 'Test User',
      status: 'refunded',
    });

    await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(confirmacaoService.enviarSePrimeira).not.toHaveBeenCalled();
  });
```

`notifPagamento` é a notificação de pagamento já usada nos testes existentes desse bloco; reutilizar a mesma constante.

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npx vitest run tests/webhook.test.ts`
Expected: FAIL — hoje `refunded` cai em `fim.ignorar` e nada é gravado.

- [ ] **Step 3: Tratar estorno e sincronizar na renovação**

Em `src/services/webhook.service.ts`, acrescentar acima de `processarPagamento`:

```typescript
// Estorno e chargeback devolvem o dinheiro do período: o acesso acaba na hora.
// A data_vencimento não é alterada — o bloqueio vem do motivo, o que preserva
// o registro do período contratado para auditoria.
const STATUS_DE_DEVOLUCAO: Record<string, MotivoCancelamento> = {
  refunded: 'estorno',
  charged_back: 'chargeback',
};
```

Dentro de `processarPagamento`, substituir a guarda atual de status:

```typescript
  const pagamento = await buscarPagamento(auth.payment_id);

  const devolucao = STATUS_DE_DEVOLUCAO[pagamento.status];
  if (devolucao && auth.preapproval_id) {
    await assinaturasRepo.atualizarCicloDeVida(auth.preapproval_id, {
      status: 'cancelada',
      motivo_cancelamento: devolucao,
    });
    logger.warn(
      { preapproval: auth.preapproval_id, motivo: devolucao },
      'Assinatura encerrada por devolução de pagamento',
    );
    return fim.sucesso();
  }

  if (pagamento.status !== 'approved') {
    return fim.ignorar(`pagamento não aprovado: ${pagamento.status}`);
  }
```

E, logo antes do `return fim.sucesso()` final de `processarPagamento`, acrescentar a sincronização da renovação:

```typescript
  // Renovação: o MP pode não emitir o evento de preapproval a cada cobrança,
  // então o pagamento aprovado também estende o vencimento.
  if (auth.preapproval_id) {
    await sincronizarAssinatura(auth.preapproval_id, FINALIZADOR_NEUTRO);
  }
```

E, junto de `STATUS_DE_DEVOLUCAO`, acrescentar:

```typescript
// A sincronização disparada de dentro do evento de pagamento não registra nada
// em webhooks_recebidos: quem registra é o `fim` do próprio evento. Gravar duas
// vezes o mesmo id quebraria a idempotência.
// A anotação de tipo é necessária: sem ela o TypeScript infere Promise<string>
// em vez dos literais que Finalizador exige.
const FINALIZADOR_NEUTRO: Finalizador = {
  ignorar: async () => 'ignorado',
  sucesso: async () => 'sucesso',
};
```

> **Efeito colateral desejável:** se o evento de pagamento chegar antes do de assinatura — o que já aconteceu em produção sandbox — `sincronizarAssinatura` não encontra a assinatura e a cria a partir daqui. `criarSeNaoExiste` é idempotente pelo id do documento, então o evento de preapproval que chegar depois não duplica nada.

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npx vitest run tests/webhook.test.ts`
Expected: PASS

- [ ] **Step 5: Typecheck e suíte completa**

Run: `npx tsc --noEmit && npx vitest run`
Expected: tudo passando.

- [ ] **Step 6: Commit**

```bash
git add src/services/webhook.service.ts tests/webhook.test.ts
git commit -m "Trata renovação, estorno e chargeback no evento de pagamento

Pagamento aprovado sincroniza a assinatura, cobrindo a renovação mesmo se o
MP não emitir o evento de preapproval na cobrança mensal.

Estorno e chargeback encerram o acesso na hora, gravando o motivo. A data de
vencimento não é manipulada: o bloqueio vem do motivo, o que deixa a regra
explícita e preserva o período contratado para auditoria."
```

---

### Task 5: Motivo no painel e documentação

**Files:**
- Modify: `src/services/consulta.service.ts:10-30` (resultado) e o trecho que monta a resposta
- Modify: `painel-admin/script.js` (linha que renderiza a consulta)
- Modify: `CLAUDE.md` (§4, §5.2, §6, §15)
- Test: `tests/consulta.service.test.ts`

**Interfaces:**
- Consumes: `motivo_cancelamento` em `AssinaturaDetalhe` (Task 3).
- Produces: campo `motivo_cancelamento?: string` na resposta de `GET /api/clientes/buscar`.

- [ ] **Step 1: Escrever o teste que falha**

Em `tests/consulta.service.test.ts`, acrescentar:

```typescript
  it('mostra por que a assinatura foi cancelada', async () => {
    vi.mocked(carteirinhasRepo.buscarPorNumero).mockResolvedValue({
      id: 'cart-1',
      id_assinatura: 'pa-1',
      qr_code: 'q',
      codigo_numerico: '12345678',
      numero_carteirinha: 'CDI-2026-0001',
      ativa: true,
    });
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'lover',
      id_cliente: 'cli-1',
      status: 'cancelada',
      acessos_disponiveis: 3,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
      motivo_cancelamento: 'estorno',
    });
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cli-1',
      nome: 'Fulano',
      email: 'fulano@teste.com',
    });
    vi.mocked(acessosRepo.listarPorCarteirinha).mockResolvedValue([]);

    const r = await consultarCarteirinha('CDI-2026-0001');

    expect(r.status_assinatura).toBe('cancelada');
    expect(r.motivo_cancelamento).toBe('estorno');
  });
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npx vitest run tests/consulta.service.test.ts`
Expected: FAIL — `motivo_cancelamento` indefinido.

- [ ] **Step 3: Expor o campo na consulta**

Em `src/services/consulta.service.ts`, acrescentar à interface do resultado, logo após `status_assinatura`:

```typescript
  motivo_cancelamento?: string;
```

E, no objeto de retorno, junto de `status_assinatura`:

```typescript
    ...(assin?.motivo_cancelamento ? { motivo_cancelamento: assin.motivo_cancelamento } : {}),
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npx vitest run tests/consulta.service.test.ts`
Expected: PASS

- [ ] **Step 5: Mostrar no painel**

Em `painel-admin/script.js`, na função que monta o resultado da consulta, logo após a linha que exibe o status da assinatura, acrescentar:

```javascript
    ${d.motivo_cancelamento ? linha('Motivo do cancelamento', escaparHtml(d.motivo_cancelamento)) : ''}
```

- [ ] **Step 6: Atualizar o CLAUDE.md**

Em `CLAUDE.md`:

1. Na tabela de `assinaturas` (§4), trocar a linha de `status` e acrescentar o motivo:

```markdown
| `status` | enum | `ativa` \| `cancelada` \| `pausada` \| `vencida` \| `pendente` |
| `motivo_cancelamento` | string? | `estorno` \| `chargeback` \| `cliente` |
```

2. Em §5.2, no item 4 da lista de verificação, trocar a linha da assinatura por:

```markdown
   - assinatura com status `ativa` ou `cancelada` (cancelar interrompe a renovação, não o mês pago), sem estorno, e dentro da validade;
```

3. Acrescentar uma subseção após 5.3:

```markdown
### 5.4 Ciclo de vida da assinatura
O Mercado Pago é a fonte da verdade sobre até quando o cliente está pago. A cada evento o backend busca o preapproval e grava `status` e `data_vencimento` (vinda do `next_payment_date`). Estados: `authorized`→`ativa`, `cancelled`→`cancelada`, `paused`→`pausada`, `pending`→`pendente`; desconhecido vira `pendente`, que bloqueia.

Cancelamento mantém o acesso até o fim do período pago. Inadimplência bloqueia quando o MP pausa a assinatura. Estorno e chargeback encerram o acesso na hora, com o motivo gravado. Detalhes em `docs/superpowers/specs/2026-09-15-ciclo-de-vida-assinatura-design.md`.
```

4. Em §15, marcar a pendência 4 como resolvida:

```markdown
4. ~~Cancelamento: o cliente perde o acesso na hora ou ao fim do período pago?~~ — **resolvido:** mantém o acesso até o fim do período pago; estorno e chargeback encerram na hora.
```

- [ ] **Step 7: Typecheck e suíte completa**

Run: `npx tsc --noEmit && npx vitest run && node --check painel-admin/script.js`
Expected: tudo passando, JS sem erro de sintaxe.

- [ ] **Step 8: Commit**

```bash
git add src/services/consulta.service.ts painel-admin/script.js tests/consulta.service.test.ts ../CLAUDE.md
git commit -m "Painel mostra o motivo do cancelamento

A consulta por carteirinha é a tela usada para responder 'por que não estou
entrando?' — sem o motivo, cancelamento por estorno e por pedido do cliente
ficam indistinguíveis.

Atualiza o CLAUDE.md com os estados novos e resolve a pendência §15 #4."
```

---

## Verificação final

Depois da Task 5, com o servidor reiniciado (o `.env` e o código só são lidos no arranque):

- [ ] Forçar a sincronização das assinaturas de teste e conferir que `data_vencimento` passa a vir do MP, não mais o `+1 mês` calculado na criação.
- [ ] Conferir no painel que uma carteirinha de assinatura ativa continua autorizando entrada.
- [ ] Confirmar no dashboard que `assinantes_ativos` conta apenas `status === 'ativa'` — mudança de significado registrada no spec.
