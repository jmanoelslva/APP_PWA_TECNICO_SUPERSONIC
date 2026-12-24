import type { OrdemServicoDto } from '../api/client'

const ROTULO_ETAPA = { agendada: 'Agendada', respondida: 'Respondida', iniciada: 'Em andamento', finalizada: 'Finalizada' } as const

export type EtapaOs = keyof typeof ROTULO_ETAPA

/** Selo da OS (texto e classe de cor), igual na lista, na OS e no histórico do cliente. */
export function seloOs(os: OrdemServicoDto, etapa: EtapaOs = os.etapa ?? 'agendada'): { texto: string; classe: string } {
  if (os.op_date_cancel) return { texto: 'Cancelada', classe: 'badge-cancelada' }
  if (os.op_date_close) return { texto: 'Fechada', classe: 'badge-fechado' }
  return { texto: ROTULO_ETAPA[etapa], classe: `badge-${etapa}` }
}
