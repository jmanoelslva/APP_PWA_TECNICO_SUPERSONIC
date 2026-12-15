// Início: queda em massa numa PON (várias ONUs da mesma porta caíram juntas).

import type { CpeDto, MotivoOfflineDto } from '../api/client'
import { motivoOffline } from './motivoOffline'
import { instanteDaQueda } from './offline'

// Só quem caiu há pouco pode estar num evento (a regra da PON usa 30 min).
export const JANELA_RECENTES_MS = 60 * 60_000

export interface EventoPon {
  chave: string
  olt: string | null
  porta: number | string | null
  total: number | null
  online: number | null
  caidas15min: number
  clientes: number
  ctos: string[]
}

/** PPPoE offline que caíram dentro da janela (os únicos que o Início consulta). */
export function offlineRecentes(cpes: CpeDto[], agora: number = Date.now()): CpeDto[] {
  return cpes.filter((c) => {
    const caiu = instanteDaQueda(c)
    return !!c.username && caiu != null && agora - caiu <= JANELA_RECENTES_MS
  })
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
      chave, olt: pon.olt ?? null, porta: pon.porta ?? null, total: pon.total ?? null, online: pon.online ?? null,
      caidas15min: 0, clientes: 0, ctos: [],
    }
    grupo.caidas15min = Math.max(grupo.caidas15min, pon.caidas15min ?? 0)
    grupo.clientes += 1
    if (cpe.dp_name && !grupo.ctos.includes(cpe.dp_name)) grupo.ctos.push(cpe.dp_name)
    grupos.set(chave, grupo)
  }
  return [...grupos.values()].sort((a, b) => b.caidas15min - a.caidas15min)
}
