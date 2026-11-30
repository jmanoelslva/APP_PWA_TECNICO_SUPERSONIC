import { describe, expect, it } from 'vitest'
import {
  caminhoSvg,
  estatisticas,
  formatarDb,
  instanteOlt,
  motivoQueda,
  paraPontos,
  quedaBrusca,
  textoVolta,
  type Ponto,
} from './historicoSinal'

const MIN = 60_000
const serie = (valores: number[], passo = 12 * MIN): Ponto[] => valores.map((v, i) => ({ t: i * passo, v }))

describe('historicoSinal', () => {
  it('converte e ordena, descartando inválidos', () => {
    const p = paraPontos([
      ['2026-11-28T10:00:00Z', -20],
      ['2026-11-28T09:00:00Z', -21],
      ['lixo', -1],
    ])
    expect(p.map((x) => x.v)).toEqual([-21, -20])
  })

  it('estatísticas: média, pior e melhor', () => {
    expect(estatisticas(serie([-20, -22, -18]))).toEqual({ media: -20, pior: -22, melhor: -18 })
    expect(estatisticas([])).toBeNull()
  })

  it('acha o degrau que ficou', () => {
    const q = quedaBrusca(serie([...Array(20).fill(-19.8), ...Array(20).fill(-26.2)]))
    expect(q?.diferenca).toBeCloseTo(6.4)
    expect(q?.quando).toBe(20 * 12 * MIN)
  })

  it('ignora queda que voltou e oscilação pequena', () => {
    expect(quedaBrusca(serie([...Array(15).fill(-20), ...Array(8).fill(-27), ...Array(15).fill(-20)]))).toBeNull()
    expect(quedaBrusca(serie(Array.from({ length: 40 }, (_, i) => -20 + (i % 2) * 1.5)))).toBeNull()
  })

  it('melhora não é queda', () => {
    expect(quedaBrusca(serie([...Array(20).fill(-26), ...Array(20).fill(-19)]))).toBeNull()
  })

  it('buraco grande quebra a linha', () => {
    const p = [...serie([-20, -20, -20]), { t: 5 * 60 * MIN, v: -20 }]
    const d = caminhoSvg(p, 0, 5 * 60 * MIN, 300, 100, -30, -14)
    expect(d.match(/M/g)?.length).toBe(2)
  })

  it('motivo pelos códigos, sem repetir "ONU caiu"', () => {
    expect(motivoQueda(['dgi', 'losi'], 'ONU caiu: falta de energia (dying gasp)').tipo).toBe('energia')
    expect(motivoQueda(['losi'], 'ONU caiu: sem sinal (LOS) — fibra/conector').titulo).toBe('Sem sinal óptico (LOS)')
    expect(motivoQueda(['omcc'], 'ONU caiu: perda de OMCC')).toMatchObject({ tipo: 'outro', titulo: 'Falha de gerência (OMCC)' })
    expect(motivoQueda(undefined, null).titulo).toBe('Queda')
  })

  it('formata dB e volta', () => {
    expect(formatarDb(-19.64)).toBe('−19,6')
    expect(textoVolta(720, true)).toBe('Voltou em 12 min')
    expect(textoVolta(7500, true)).toBe('Voltou em 2 h 05 min')
    expect(textoVolta(null, false)).toBe('Ainda não voltou')
  })
})

describe('instanteOlt', () => {
  it('horário da OLT sem fuso vale como hora local', () => {
    expect(instanteOlt('2026-11-26 06:11:38')).toBe(new Date(2026, 10, 26, 6, 11, 38).getTime())
    expect(instanteOlt('2026/11/26 06:11')).toBe(new Date(2026, 10, 26, 6, 11, 0).getTime())
  })
  it('ISO com fuso respeita o fuso', () => {
    expect(instanteOlt('2026-11-26T09:11:38Z')).toBe(Date.UTC(2026, 10, 26, 9, 11, 38))
  })
  it('texto que não é data vira null', () => {
    expect(instanteOlt('N/A')).toBeNull()
    expect(instanteOlt(null)).toBeNull()
  })
})

describe('motivoQueda OMCC', () => {
  it('OMCC problem vira falha de gerência', () => {
    expect(motivoQueda([], 'OMCC problem').titulo).toBe('Falha de gerência (OMCC)')
  })
})

describe('traduzirCausa', () => {
  it('Unknown vira Desconhecido', () => {
    expect(motivoQueda([], 'Unknown').titulo).toBe('Desconhecido')
    expect(motivoQueda([], 'ONU caiu: unknown').titulo).toBe('Desconhecido')
  })
})
