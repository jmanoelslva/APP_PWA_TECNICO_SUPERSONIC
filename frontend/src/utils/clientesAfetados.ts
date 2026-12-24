// CTOs e clientes depois de um rompimento.

import type { CpeDto, DpDto, ItemProjetoDto } from '../api/client'
import { ctosDepoisDoPonto } from './cabosRede'
import { fibrasDoCabo } from './fibrasCabo'
import { camadaDe, normalizarNome, ramalDe, type Coordenada } from './projetoRede'

export interface CtosAfetadas {
  ctos: DpDto[]
  // Backbone: o projeto não diz o lado; entram todas as CTOs com fibra no cabo.
  backbone: boolean
}

export function ctosAfetadas(cabo: ItemProjetoDto, ponto: Coordenada, itens: ItemProjetoDto[], dps: DpDto[]): CtosAfetadas {
  if (camadaDe(cabo) !== 'backbone') {
    const ctos = ctosDepoisDoPonto(cabo, ponto, itens).flatMap((nome) => dps.filter((d) => normalizarNome(d.name) === normalizarNome(nome)).slice(0, 1))
    return { ctos, backbone: false }
  }
  const achadas = new Map<number, DpDto>()
  for (const { destino } of fibrasDoCabo(cabo, itens, dps).fibras) {
    if (destino?.tipo === 'cto') achadas.set(destino.dp.pk, destino.dp)
    if (destino?.tipo !== 'item') continue
    const ramal = ramalDe(destino.item.nome)
    for (const dp of dps) if (ramal && ramalDe(dp.name) === ramal) achadas.set(dp.pk, dp)
  }
  const ctos = [...achadas.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))
  return { ctos, backbone: true }
}

/** Conexões em uso na CTO: contrato vivo e conexão habilitada. */
export const conexoesEmUso = (cpes: CpeDto[]) =>
  cpes.filter((c) => c.status === 1 && [1, 2, 3, 4].includes(c.contract_status ?? 0)).sort((a, b) => (a.dp_port ?? 99) - (b.dp_port ?? 99))

export const estaOnline = (cpe: CpeDto) => (cpe.sessions ?? 0) > 0

/** Lista para o escritório, só com quem está sem conexão. */
export function mensagemAfetados(cabo: string, grupos: { cto: string; clientes: CpeDto[] }[]): string {
  const linhas = grupos.flatMap(({ cto, clientes }) => {
    const fora = clientes.filter((c) => !estaOnline(c))
    return fora.length ? ['', `${cto}: ${fora.length} offline`, ...fora.map((c) => `- ${c.client_complete_name ?? c.username ?? 'Sem nome'}`)] : []
  })
  return ['Clientes afetados', `Rompimento em ${cabo}`, ...linhas].join('\n')
}
