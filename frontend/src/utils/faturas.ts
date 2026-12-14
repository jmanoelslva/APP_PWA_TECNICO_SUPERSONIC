import type { FaturaDto } from '../api/client'

export type StatusFatura = 'paga' | 'atrasada' | 'aberta'
export type FiltroFatura = 'todas' | StatusFatura

export const FILTROS_FATURA: { chave: FiltroFatura; rotulo: string }[] = [
  { chave: 'todas', rotulo: 'Todas' },
  { chave: 'atrasada', rotulo: 'Atrasadas' },
  { chave: 'aberta', rotulo: 'A vencer' },
  { chave: 'paga', rotulo: 'Pagas' },
]

export function statusFatura(fatura: FaturaDto): StatusFatura {
  if (fatura.invoice_date_credit) return 'paga'
  if (fatura.invoice_late) return 'atrasada'
  return 'aberta'
}

const PESO: Record<StatusFatura, number> = { atrasada: 0, aberta: 1, paga: 2 }

/** Atrasadas (mais antiga primeiro), a vencer (mais próxima primeiro), pagas (mais recente primeiro). */
export function ordenarFaturas(faturas: FaturaDto[]): FaturaDto[] {
  return [...faturas].sort((a, b) => {
    const sa = statusFatura(a)
    const sb = statusFatura(b)
    if (sa !== sb) return PESO[sa] - PESO[sb]
    const da = a.invoice_date_due ?? ''
    const db = b.invoice_date_due ?? ''
    return sa === 'paga' ? db.localeCompare(da) : da.localeCompare(db)
  })
}

export function resumoFaturas(faturas: FaturaDto[]) {
  const quantidade: Record<FiltroFatura, number> = { todas: faturas.length, atrasada: 0, aberta: 0, paga: 0 }
  let totalAtrasado = 0
  for (const f of faturas) {
    const s = statusFatura(f)
    quantidade[s] += 1
    if (s === 'atrasada') totalAtrasado += Number(f.invoice_amount_document ?? 0)
  }
  return { quantidade, totalAtrasado }
}
