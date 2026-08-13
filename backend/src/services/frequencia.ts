const TZ = 'America/Sao_Paulo';

export interface CamposFrequencia {
  data: string; // AAAA-MM-DD
  dia_semana: number; // 0=domingo ... 6=sábado
  hora: number; // 0-23
}

// Campos derivados de frequência, no fuso do cinema (§ acessos).
export function camposFrequencia(d: Date): CamposFrequencia {
  const data = d.toLocaleDateString('en-CA', { timeZone: TZ }); // AAAA-MM-DD
  const [y, m, dia] = data.split('-').map(Number);
  const dia_semana = new Date(y!, m! - 1, dia!).getDay();

  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hour: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hora = Number(partes.find((p) => p.type === 'hour')?.value ?? '0') % 24;

  return { data, dia_semana, hora };
}

export interface AcessoFrequencia {
  data_hora: Date;
  status: string;
  duplicado_hoje?: boolean;
}

export interface ResumoFrequencia {
  total: number;
  autorizados: number;
  bloqueados: number;
  primeiro_acesso: Date | null;
  ultimo_acesso: Date | null;
  ultimos: AcessoFrequencia[];
}

// Resumo de frequência a partir dos acessos de uma carteirinha.
export function resumirFrequencia(acessos: AcessoFrequencia[], limite = 10): ResumoFrequencia {
  const ordenados = [...acessos].sort((a, b) => a.data_hora.getTime() - b.data_hora.getTime());
  const autorizados = ordenados.filter((a) => a.status === 'autorizado').length;

  return {
    total: ordenados.length,
    autorizados,
    bloqueados: ordenados.length - autorizados,
    primeiro_acesso: ordenados[0]?.data_hora ?? null,
    ultimo_acesso: ordenados[ordenados.length - 1]?.data_hora ?? null,
    ultimos: ordenados.slice(-limite).reverse(),
  };
}
