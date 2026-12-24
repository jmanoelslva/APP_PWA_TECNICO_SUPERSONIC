// Fibras do cabo pela descrição do projeto: "01 VERDE - CT2.1".

import type { DpDto, ItemProjetoDto } from '../api/client'
import { CORES_FIBRA } from './coresFibra'
import { camadaDe, normalizarNome } from './projetoRede'

// Nomes do projeto na ordem da norma (Roxo = Violeta, Acqua = Aqua).
const NOMES = ['VERDE', 'AMARELO', 'BRANCO', 'AZUL', 'VERMELHO', 'ROXO', 'MARROM', 'ROSA', 'PRETO', 'CINZA', 'LARANJA', 'ACQUA']
const LINHA = new RegExp(`^(\\d{1,3})?\\s*-?\\s*(${NOMES.join('|')})(?:\\s*-\\s*(.+))?$`, 'i')

export type DestinoFibra = { tipo: 'cto'; dp: DpDto } | { tipo: 'item'; item: ItemProjetoDto }

export interface FibraDoCabo {
  numero: number
  nome: string
  hex: string
  texto: string
  destino: DestinoFibra | null
}

/** CTO ou splitter da mesma localidade citado no texto; sem correspondência exata, nenhum. */
function destinoDaFibra(cabo: ItemProjetoDto, texto: string, itens: ItemProjetoDto[], dps: DpDto[]): DestinoFibra | null {
  const sigla = /^([A-Z]+)-/i.exec(cabo.nome)?.[1]
  if (!sigla) return null
  const cto = /(?:^|[^A-Z])CT?(\d+)\.(\d+)/i.exec(texto)
  if (cto) {
    const dp = dps.find((d) => normalizarNome(d.name) === normalizarNome(`${sigla}CTO${cto[1]}${cto[2]}`) && d.name.endsWith(`${cto[1]}.${cto[2]}`))
    return dp ? { tipo: 'cto', dp } : null
  }
  const h = /^H(\d+)/i.exec(texto)
  const alvo = h && new RegExp(`^${sigla}-SPL-H0*${Number(h[1])}$`, 'i')
  const item = alvo && itens.find((i) => camadaDe(i) === 'splitters' && alvo.test(i.nome))
  return item ? { tipo: 'item', item } : null
}

/** Fibras na ordem da descrição e o que sobrou do texto. */
export function fibrasDoCabo(cabo: ItemProjetoDto, itens: ItemProjetoDto[], dps: DpDto[]): { fibras: FibraDoCabo[]; resto: string } {
  const fibras: FibraDoCabo[] = []
  const resto: string[] = []
  for (const linha of (cabo.descricao ?? '').split('\n').map((l) => l.trim())) {
    const m = LINHA.exec(linha)
    if (!m) {
      // "12FO" já está no resumo do cabo.
      if (linha && !/^\d+\s*FO$/i.test(linha)) resto.push(linha)
      continue
    }
    const cor = NOMES.indexOf(m[2].toUpperCase())
    const texto = (m[3] ?? '').trim()
    fibras.push({
      numero: m[1] ? Number(m[1]) : cor + 1,
      nome: NOMES[cor][0] + NOMES[cor].slice(1).toLowerCase(),
      hex: CORES_FIBRA[cor].hex,
      texto,
      destino: texto ? destinoDaFibra(cabo, texto, itens, dps) : null,
    })
  }
  return { fibras, resto: resto.join('\n') }
}
