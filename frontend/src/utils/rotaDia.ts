// Ordem das paradas do dia: OS com horário na sequência dele, as demais onde o desvio é menor (linha reta).

import type { OrdemServicoDto } from '../api/client'
import { distanciaMetros } from '../pages/conexao/localizacao'
import type { Coordenada } from './projetoRede'

export interface Parada extends Coordenada {
  os: OrdemServicoDto
  // "08:00"; null = sem horário.
  hora: string | null
}

// Limite de paradas do link do Google Maps no celular.
const PARADAS_NO_MAPS = 9

/** 00:00 no Controllr é "sem horário". */
export function horaMarcada(os: OrdemServicoDto): string | null {
  const hora = os.op_date_sched?.slice(11, 16)
  return hora && hora !== '00:00' ? hora : null
}

export function paradasDoDia(ordens: OrdemServicoDto[]): { paradas: Parada[]; semLocal: OrdemServicoDto[] } {
  const paradas: Parada[] = []
  const semLocal: OrdemServicoDto[] = []
  for (const os of ordens) {
    const lat = Number(os.address_latitude)
    const lng = Number(os.address_longitude)
    if (lat && lng) paradas.push({ os, lat, lng, hora: horaMarcada(os) })
    else semLocal.push(os)
  }
  return { paradas, semLocal }
}

const metros = (a: Coordenada, b: Coordenada) => distanciaMetros(a.lat, a.lng, b.lat, b.lng)

export function melhorOrdem(paradas: Parada[], origem: Coordenada | null): Parada[] {
  const agendada = (p: Parada) => p.os.op_date_sched ?? ''
  const ordem = paradas.filter((p) => p.hora).sort((a, b) => agendada(a).localeCompare(agendada(b)))
  const soltas = paradas.filter((p) => !p.hora)
  while (soltas.length > 0) {
    let melhor = { solta: 0, posicao: 0, custo: Infinity }
    soltas.forEach((s, solta) => {
      for (let posicao = 0; posicao <= ordem.length; posicao++) {
        const antes = posicao === 0 ? origem : ordem[posicao - 1]
        const depois = ordem[posicao]
        const custo = (antes ? metros(antes, s) : 0) + (depois ? metros(s, depois) : 0) - (antes && depois ? metros(antes, depois) : 0)
        if (custo < melhor.custo) melhor = { solta, posicao, custo }
      }
    })
    ordem.splice(melhor.posicao, 0, ...soltas.splice(melhor.solta, 1))
  }
  return ordem
}

/** Metros de cada trecho; o primeiro é desde a origem (null sem GPS). */
export function trechosDaRota(ordem: Parada[], origem: Coordenada | null): (number | null)[] {
  return ordem.map((p, i) => (i > 0 ? metros(ordem[i - 1], p) : origem ? metros(origem, p) : null))
}

export function mover<T>(lista: T[], de: number, para: number): T[] {
  if (para < 0 || para >= lista.length) return lista
  const nova = [...lista]
  nova.splice(para, 0, ...nova.splice(de, 1))
  return nova
}

/** Google Maps com as paradas na ordem; a origem é a localização do aparelho. */
export function linkRotaDoDia(ordem: Coordenada[]): string | null {
  const pontos = ordem.slice(0, PARADAS_NO_MAPS).map((p) => `${p.lat},${p.lng}`)
  const destino = pontos.pop()
  if (!destino) return null
  const meio = pontos.length ? `&waypoints=${encodeURIComponent(pontos.join('|'))}` : ''
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino)}${meio}`
}
