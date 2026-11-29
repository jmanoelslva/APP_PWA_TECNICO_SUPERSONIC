// Mapa dos clientes offline: coordenada de cada cliente e CTOs ligadas a eles (regras puras).

import type { CpeDto, DpDto } from '../api/client'

export interface PontoMapa {
  lat: number
  lng: number
}

export interface ClienteNoMapa extends PontoMapa {
  cpe: CpeDto
}

export interface CtoNoMapa extends PontoMapa {
  dp: DpDto
  cpes: CpeDto[]
}

export interface MapaOffline {
  ctos: CtoNoMapa[]
  clientes: ClienteNoMapa[]
  // Sem coordenada no endereço nem CTO com coordenada: fora do mapa.
  foraDoMapa: number
}

function coordenada(lat: unknown, lng: unknown): PontoMapa | null {
  const a = Number(lat)
  const b = Number(lng)
  if (lat == null || lng == null || lat === '' || lng === '') return null
  if (!Number.isFinite(a) || !Number.isFinite(b) || (a === 0 && b === 0)) return null
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return null
  return { lat: a, lng: b }
}

/** Endereço marcado; sem ele, o GPS gravado no equipamento. */
export function coordenadaDoCpe(cpe: CpeDto): PontoMapa | null {
  const extra = cpe as CpeDto & { cpe_latitude?: unknown; cpe_longitude?: unknown }
  return coordenada(cpe.address_latitude, cpe.address_longitude) ?? coordenada(extra.cpe_latitude, extra.cpe_longitude)
}

export function montarMapaOffline(cpes: CpeDto[], dpsPorPk: Map<number, DpDto>): MapaOffline {
  const porCto = new Map<number, CtoNoMapa>()
  const clientes: ClienteNoMapa[] = []
  let foraDoMapa = 0
  for (const cpe of cpes) {
    const dp = cpe.dp_pk != null ? dpsPorPk.get(cpe.dp_pk) : undefined
    const local = dp ? coordenada(dp.lat, dp.lng) : null
    if (dp && local) {
      const cto = porCto.get(dp.pk) ?? { dp, ...local, cpes: [] }
      cto.cpes.push(cpe)
      porCto.set(dp.pk, cto)
    }
    const ponto = coordenadaDoCpe(cpe)
    if (ponto) clientes.push({ cpe, ...ponto })
    if (!ponto && !local) foraDoMapa++
  }
  const ctos = [...porCto.values()].sort((a, b) => b.cpes.length - a.cpes.length)
  return { ctos, clientes, foraDoMapa }
}

/** Raio da bolha da CTO (px) pelo número de offline. */
export function raioBolha(quantidade: number): number {
  return Math.min(15, 9 + Math.round(Math.sqrt(Math.max(1, quantidade)) * 2))
}
