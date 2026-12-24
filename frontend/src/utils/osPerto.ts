import type { OrdemServicoDto } from '../api/client'
import { distanciaMetros } from '../pages/conexao/localizacao'

export interface OsPerto {
  os: OrdemServicoDto
  distanciaM: number
}

/** Separa as OS com coordenada, da mais perto à mais longe (linha reta), das sem coordenada (vazia ou 0). */
export function ordenarPorDistancia(
  ordens: OrdemServicoDto[],
  posicao: { lat: number; lng: number },
): { perto: OsPerto[]; semLocal: OrdemServicoDto[] } {
  const perto: OsPerto[] = []
  const semLocal: OrdemServicoDto[] = []
  for (const os of ordens) {
    const lat = Number(os.address_latitude)
    const lng = Number(os.address_longitude)
    if (lat && lng) perto.push({ os, distanciaM: distanciaMetros(posicao.lat, posicao.lng, lat, lng) })
    else semLocal.push(os)
  }
  return { perto: perto.sort((a, b) => a.distanciaM - b.distanciaM), semLocal }
}
