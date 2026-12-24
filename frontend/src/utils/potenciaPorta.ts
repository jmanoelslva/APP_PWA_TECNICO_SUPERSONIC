// Potência medida em cada porta da CTO contra a esperada.

import type { MedidaPorta } from '../api/campo'
import type { CaminhoLido } from './caminhoOptico'
import { calcularPotencia } from './potenciaOptica'

// Até a porta: DIO (2) e adaptador da CTO; emendas do POP à CTO.
const CONECTORES = 3
const EMENDAS = 2
export const ABAIXO_DB = 3

/** Esperado na porta da CTO; null se faltar a PON, um splitter ou a distância. */
export function esperadoNaPorta(c: CaminhoLido | null): number | null {
  if (!c || c.potenciaOlt == null || !c.splitter1 || !c.splitter2 || c.distanciaKm == null) return null
  return calcularPotencia({
    potenciaOlt: c.potenciaOlt,
    splitters: [c.splitter1, c.splitter2],
    distanciaKm: c.distanciaKm,
    conectores: CONECTORES,
    emendas: EMENDAS,
  }).esperado
}

/** Portas 3 dB ou mais abaixo do esperado ou da mediana das outras portas; vale a maior diferença. */
export function portasRuins(medidas: MedidaPorta[], esperado: number | null): { porta: number; db: number; de: 'esperado' | 'outras' }[] {
  return medidas.flatMap((m) => {
    const outras = medidas.filter((o) => o !== m).map((o) => o.dbm).sort((a, b) => a - b)
    const doEsperado = esperado == null ? 0 : esperado - m.dbm
    const dasOutras = outras.length >= 2 ? outras[Math.floor(outras.length / 2)] - m.dbm : 0
    const db = Math.max(doEsperado, dasOutras)
    return db >= ABAIXO_DB ? [{ porta: m.porta, db, de: doEsperado >= dasOutras ? 'esperado' : 'outras' }] : []
  })
}

/** "-18,7", "−18.7" ou "18,7": potência em CTO é sempre negativa. */
export function lerDbm(texto: string): number | null {
  const limpo = texto.trim().replace(',', '.').replace('−', '-')
  const valor = Number(limpo)
  if (!limpo || !Number.isFinite(valor)) return null
  const dbm = -Math.abs(valor)
  return dbm >= -50 ? Math.round(dbm * 10) / 10 : null
}
