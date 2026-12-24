// Clientes offline: queda em massa numa PON (várias ONUs da mesma porta caíram juntas).

import type { CpeDto, MotivoOfflineDto } from '../api/client'
import { motivoOffline } from './motivoOffline'

export interface EventoPon {
  chave: string
  olt: string | null
  porta: number | string | null
  caidas15min: number
  clientes: number
}

/** Agrupa por OLT + porta os clientes cujo motivo é queda na PON; mais quedas primeiro. */
export function eventosPon(cpes: CpeDto[], motivos: Map<string, MotivoOfflineDto>, agora: number = Date.now()): EventoPon[] {
  const grupos = new Map<string, EventoPon>()
  for (const cpe of cpes) {
    const dto = cpe.username ? motivos.get(cpe.username) : undefined
    if (motivoOffline(dto, agora)?.tipo !== 'pon') continue
    const pon = dto!.coletor!.pon!
    const chave = `${pon.olt ?? ''}|${pon.porta ?? ''}`
    const grupo = grupos.get(chave) ?? {
      chave, olt: pon.olt ?? null, porta: pon.porta ?? null,
      caidas15min: 0, clientes: 0,
    }
    grupo.caidas15min = Math.max(grupo.caidas15min, pon.caidas15min ?? 0)
    grupo.clientes += 1
    grupos.set(chave, grupo)
  }
  return [...grupos.values()].sort((a, b) => b.caidas15min - a.caidas15min)
}
