// Edição de cabo do projeto: nome no padrão e pontos do traçado.

import type { ItemProjetoDto } from '../api/client'
import { pontosDoCabo } from './cabosRede'
import { normalizarNome } from './projetoRede'

export type Tracado = [number, number][]

const RAMAL = /^([A-Z]{2,6})-(BKB|H\d{1,2})$/

export interface PartesDoNome {
  ramal: string
  fibras: string
  metros: string
}

/** Partes do nome; fora do padrão, só o que der para ler. */
export function partesDoNome(nome: string): PartesDoNome {
  return {
    ramal: /^([A-Z]{2,6}-(?:BKB|H\d{2}))-/i.exec(nome)?.[1].toUpperCase() ?? '',
    fibras: String(Number(/(\d+)FO/i.exec(nome)?.[1] ?? '') || ''),
    metros: String(Number(/(\d+)M(?:-|$)/i.exec(nome)?.[1] ?? '') || ''),
  }
}

/** Nome no padrão, com letra só se já houver outro cabo igual; null = falta parte ou está fora do padrão. */
export function montarNomeCabo(partes: PartesDoNome, atual: string, itens: ItemProjetoDto[]): string | null {
  const m = RAMAL.exec(partes.ramal.trim().toUpperCase())
  const fibras = Number(partes.fibras)
  const metros = Number(partes.metros)
  if (!m || !Number.isInteger(fibras) || fibras < 1 || fibras > 99 || !Number.isInteger(metros) || metros < 1 || metros > 99999) return null
  const ponta = m[2] === 'BKB' ? 'BKB' : `H${m[2].slice(1).padStart(2, '0')}`
  const base = `${m[1]}-${ponta}-${String(fibras).padStart(2, '0')}FO-${metros}M`
  if (atual.toUpperCase().replace(/-[A-Z]$/, '') === base) return atual
  const usados = new Set(itens.map((i) => normalizarNome(i.nome)))
  return ['', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => (l ? `${base}-${l}` : base)).find((n) => !usados.has(normalizarNome(n))) ?? null
}

/** Troca a linha "6FO" da descrição pelo novo número de fibras. */
export function descricaoComFibras(descricao: string, fibras: string): string {
  return Number(fibras) > 0 ? descricao.replace(/^\s*\d+\s*FO\s*$/im, `${Number(fibras)}FO`) : descricao
}

/** Caixas que estavam no cabo e ficam fora com o traçado novo. */
export function caixasQueSaem(cabo: ItemProjetoDto, coords: Tracado, itens: ItemProjetoDto[]): string[] {
  const nomes = (c: Tracado) => pontosDoCabo({ ...cabo, coords: c }, itens).filter((p) => !p.semCaixa).map((p) => p.nome)
  const ficam = new Set(nomes(coords))
  return [...new Set(nomes(cabo.coords))].filter((n) => !ficam.has(n))
}
