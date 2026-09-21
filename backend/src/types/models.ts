// Tipos do domínio — espelham o Modelo de Dados do §4 do CLAUDE.md.
// `clientes` é a fonte da verdade; as demais coleções referenciam por id.

export type PlanoId = 'member' | 'fan' | 'lover' | 'drive';
export type AssinaturaStatus = 'ativa' | 'cancelada' | 'vencida' | 'pausada' | 'pendente';
export type AcessoStatus = 'autorizado' | 'bloqueado';
export type WebhookResultado = 'sucesso' | 'erro' | 'ignorado';

// No domínio usamos Date; a conversão de/para Firestore Timestamp acontece
// na camada de serviços quando o Firestore for integrado.
export type Timestamp = Date;

export type MotivoCancelamento = 'estorno' | 'chargeback' | 'cliente';

export interface Plano {
  id: PlanoId;
  nome: string;
  acessos_mes: number;
  /** Quantas pessoas um acesso cobre. `1` na maioria; `4` no DRIVE, que é por veículo (§3). */
  pessoas_por_acesso: number;
  preco_centavos: number;
  /** Desconto na lanchonete, em pontos percentuais. `0` quando o plano não dá desconto. */
  desconto_lanchonete_pct: number;
  /** Texto do anúncio, exibido na carteirinha e no e-mail. Não afeta o saldo. */
  beneficios: string[];
  ativo: boolean;
}

export interface Cliente {
  id: string;
  /** ID do usuário no Mercado Pago; identidade do cliente no fluxo por plano. */
  mp_payer_id?: number;
  email: string;
  nome: string;
  telefone?: string;
  assinatura_ativa: boolean;
  total_acessos_utilizados: number;
  data_primeiro_acesso?: Timestamp;
  data_ultimo_acesso?: Timestamp;
  consentimento_email: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface Assinatura {
  id: string;
  id_cliente: string;
  plano: PlanoId;
  acessos_disponiveis: number;
  acessos_originais: number;
  /** Copiado do plano na contratação, para não afetar assinaturas vigentes (§4). */
  pessoas_por_acesso: number;
  data_inicio: Timestamp;
  data_vencimento: Timestamp;
  /** Usado pelo reset lazy (§5.3). */
  data_proximo_reset: Timestamp;
  status: AssinaturaStatus;
  /** Por que a assinatura foi cancelada — auditoria e regra de acesso (estorno bloqueia). */
  motivo_cancelamento?: MotivoCancelamento;
  preapproval_id: string;
  /** Trava para o e-mail de confirmação ser enviado uma única vez (§6). */
  email_confirmacao_enviado?: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface Carteirinha {
  id: string;
  id_assinatura: string;
  /** UUID v4, nunca sequencial (§4/§12). */
  qr_code: string;
  /** 8 dígitos, fallback quando o QR falha. */
  codigo_numerico: string;
  pdf_url: string;
  numero_carteirinha: string;
  data_geracao: Timestamp;
  ativa: boolean;
  /** Última entrada com esta carteirinha — usado para alertar acesso duplicado no dia (§5.2). */
  data_ultimo_acesso?: Timestamp;
}

export interface Acesso {
  id: string;
  id_carteirinha: string;
  id_assinatura: string;
  id_cliente: string;
  data_hora: Timestamp;
  /** Frequência (denormalizado do data_hora, fuso America/Sao_Paulo) para relatórios. */
  data?: string; // AAAA-MM-DD
  dia_semana?: number; // 0=domingo ... 6=sábado
  hora?: number; // 0-23
  /** Quantas pessoas entraram; hoje sempre `1`, lido de pessoas_por_acesso (§3). */
  pessoas: number;
  acessos_restantes_apos: number;
  status: AcessoStatus;
  motivo_bloqueio?: string;
  /** Segunda entrada no mesmo dia — bloqueia, salvo liberação do operador (§5.2). */
  duplicado_hoje: boolean;
  /** E-mail do operador que liberou a segunda entrada do dia, quando houve. */
  duplicado_liberado_por?: string;
  /** E-mail de quem validou, para auditoria. */
  operador: string;
  /** Registrado sem leitura de QR. */
  manual: boolean;
  created_at: Timestamp;
}

export interface WebhookRecebido {
  /** ID do evento no Mercado Pago — chave de idempotência (§4). */
  id: string;
  tipo: string;
  payload: Record<string, unknown>;
  processado_em: Timestamp;
  resultado: WebhookResultado;
  erro?: string;
}
