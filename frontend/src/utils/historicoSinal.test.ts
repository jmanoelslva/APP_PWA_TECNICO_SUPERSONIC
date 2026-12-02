import { describe, expect, it } from 'vitest'
import {
  agruparMarcas,
  caminhoSvg,
  duracaoCurta,
  estatisticas,
  formatarDb,
  instanteOlt,
  motivoQueda,
  paraPontos,
  quedaBrusca,
  textoVolta,
  unificarQuedas,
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
    expect(textoVolta(7500, true)).toBe('Voltou em 2 h 5 min')
    expect(textoVolta(54, true)).toBe('Voltou em 54 s')
    expect(textoVolta(null, false)).toBe('Offline agora')
    expect(duracaoCurta(127_000)).toBe('1 d 11 h')
  })

  it('unifica quedas do Coletor e da OLT sem repetir', () => {
    const inicio = new Date(2026, 8, 28).getTime()
    const olt = [
      { entrou: '2026-09-29 11:07:57', saiu: '2026-09-29 13:34:12', causa: 'LOS' },
      { entrou: '2026-09-29 10:27:18', saiu: '2026-09-29 11:07:03', causa: 'dying-gasp' },
      { entrou: '2026-09-27 22:31:24', saiu: '2026-09-29 10:26:28', causa: 'dying-gasp' },
    ]
    // Coletor viu a queda das 11:07 (20 s depois) com a volta.
    const coletor = [{
      caiu_em: new Date(2026, 8, 29, 11, 7, 23).toISOString(), hora_estimada: false, motivo: 'ONU caiu: falta de energia',
      codigos: ['dgi'], voltou_em: new Date(2026, 8, 29, 11, 8, 0).toISOString(), duracao_s: 37,
    }]
    const l = unificarQuedas(coletor, olt, { em: '2026-09-29 13:34:12', causa: 'LOS' }, inicio)
    expect(l).toHaveLength(3)
    expect(l[0]).toMatchObject({ volta: 'Offline agora', offline: true, antes: 'Estava online havia 2 h 26 min' })
    expect(l[0].motivo.tipo).toBe('sinal')
    expect(l[1]).toMatchObject({ volta: 'Voltou em 37 s', antes: 'Estava online havia 39 min 45 s' })
    expect(l[2]).toMatchObject({ volta: 'Voltou em 50 s', noPeriodo: true })
    expect(unificarQuedas([], olt, null, new Date(2026, 8, 29, 12).getTime())[2].noPeriodo).toBe(false)
    // Coletor sem volta registrada: só a mais recente fica "Offline agora".
    const semVolta = [1, 2].map((h) => ({
      caiu_em: new Date(2026, 8, 30, h).toISOString(), hora_estimada: false, motivo: 'OMCC', voltou_em: null, duracao_s: null,
    }))
    const [nova, velha] = unificarQuedas(semVolta, [], null, inicio)
    expect([nova.volta, velha.volta, velha.offline]).toEqual(['Offline agora', 'Volta não registrada', false])
    expect(unificarQuedas(semVolta, [], null, inicio, true)[0].volta).toBe('Volta não registrada')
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

describe('agruparMarcas', () => {
  it('junta marcas encavaladas num selo com o intervalo', () => {
    const g = agruparMarcas([{ n: 9, x: 236 }, { n: 8, x: 248 }, { n: 7, x: 252 }, { n: 5, x: 276 }, { n: 2, x: 296 }, { n: 1, x: 300 }])
    expect(g.map((x) => x.rotulo)).toEqual(['7–9', '5', '1–2'])
    expect(g[0].xs).toEqual([236, 248, 252])
  })
})
