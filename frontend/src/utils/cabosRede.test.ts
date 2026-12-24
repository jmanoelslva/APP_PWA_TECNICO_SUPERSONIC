import { describe, expect, it } from 'vitest'
import type { CpeDto, DpDto, ItemProjetoDto, MotivoOfflineDto } from '../api/client'
import { comprimento, localizarRompimento, pontosDoCabo, trechoEmComum } from './cabosRede'
import { diferencasCtos } from './projetoRede'
import { quedasDeFibra, usuariosParaConferir } from './quedaFibra'

// 0,001 grau de latitude ≈ 111,2 m.
const item = (nome: string, pasta: string, ...coords: [number, number][]): ItemProjetoDto => ({
  tipo: coords.length > 1 ? 'linha' : 'ponto', nome, pasta, cor: null, coords,
})
const splitter = item('X-SPL-H01', 'SPLITTER_1_NIVEL', [0, 0])
// Desenhado ao contrário: do fim do ramal para o splitter.
const tronco = item('X-H01-12FO-500M', 'DERIVACAO', [0.004, 0], [0, 0])
const lateral = item('X-H01-06FO-200M', 'DERIVACAO', [0.002, 0], [0.002, 0.002])
const ctos = [
  item('X-CTO-1.1', 'CTO', [0.001, 0]),
  item('X-CTO-1.2', 'CTO', [0.003, 0]),
  item('X-CTO-1.3', 'CTO', [0.004, 0]),
  item('X-CTO-1.4', 'CTO', [0.002, 0.002]),
]
const itens = [splitter, tronco, lateral, ...ctos]
const limites = (partes: [number, number][][]) => partes.map((p) => p.map((c) => c.map((v) => Number(v.toFixed(4)))))

describe('rompimento pelo OTDR', () => {
  const pontos = pontosDoCabo(tronco, itens)

  it('lista as caixas do cabo na ordem do traçado', () => {
    expect(pontos.map((p) => p.nome)).toEqual(['X-CTO-1.3', 'X-CTO-1.2', 'X-CTO-1.1', 'X-SPL-H01'])
  })

  it('mede para os dois lados e desconta a sobra do cabo', () => {
    // Cabo de 500 m para 444,8 m de desenho: 125 m de fibra = 111,2 m no mapa.
    const sobe = localizarRompimento(tronco, pontos, pontos[2], false, 125)
    const desce = localizarRompimento(tronco, pontos, pontos[1], true, 125)
    expect(sobe.excede === undefined && sobe.ponto.lat).toBeCloseTo(0.002, 5)
    expect(desce.excede === undefined && desce.ponto.lat).toBeCloseTo(0.002, 5)
  })

  it('avisa quando passa do fim do cabo', () => {
    expect(localizarRompimento(tronco, pontos, pontos[0], true, 600)).toEqual({ excede: 100 })
  })
})

describe('trecho em comum', () => {
  it('fica entre a última CTO com sinal e a primeira sem', () => {
    expect(limites(trechoEmComum('X-H1', ['X-CTO-1.2', 'X-CTO-1.3'], ['X-CTO-1.1', 'X-CTO-1.4'], itens))).toEqual([[[0.003, 0], [0.002, 0]]])
  })

  it('CTO sem ligação no desenho não anula o trecho das outras', () => {
    const longe = [...itens, item('X-CTO-1.5', 'CTO', [0.05, 0.05])]
    expect(trechoEmComum('X-H1', ['X-CTO-1.2', 'X-CTO-1.3', 'X-CTO-1.5'], ['X-CTO-1.1'], longe)).toHaveLength(1)
  })

  it('ramal inteiro: do splitter até a primeira CTO', () => {
    expect(limites(trechoEmComum('X-H1', ctos.map((c) => c.nome), [], itens))).toEqual([[[0.001, 0], [0, 0]]])
  })

  it('CTO com sinal depois das caídas: não é o cabo', () => {
    expect(trechoEmComum('X-H1', ['X-CTO-1.1', 'X-CTO-1.2'], ['X-CTO-1.3'], itens)).toEqual([])
    expect(comprimento(tronco.coords)).toBeGreaterThan(440)
  })
})

describe('quedas por fibra', () => {
  const agora = new Date(2026, 11, 23, 12, 0).getTime()
  const dps = ctos.map((c, i) => ({ pk: i + 1, name: c.nome, lat: c.coords[0][0], lng: c.coords[0][1], ativos: 2, limite: 8, cor: '#ffffff' }) as DpDto)
  const cpe = (dp: number, n: number, hora = '2026-12-23 11:40:00') => ({ username: `u${dp}${n}`, dp_pk: dp, date_acct: hora }) as CpeDto
  const motivo = (username: string, causa: string): [string, MotivoOfflineDto] => [username, { username, onu: { state: 'offline', last_down_reason: causa }, coletor: null }]
  const caidos = [cpe(2, 1), cpe(2, 2), cpe(3, 1), cpe(3, 2), cpe(1, 1)]

  it('duas CTOs juntas sem sinal viram uma queda com trecho', () => {
    expect(usuariosParaConferir(caidos, dps, agora)).toEqual(['u21', 'u22', 'u31', 'u32'])
    const [queda, ...resto] = quedasDeFibra(caidos, dps, new Map(caidos.map((c) => motivo(c.username!, 'LOS'))), itens, agora)
    expect(resto).toEqual([])
    expect(queda).toMatchObject({ ramal: 'X-H1', ctos: ['X-CTO-1.2', 'X-CTO-1.3'], clientes: 4, ramalInteiro: false })
    expect(queda.trechos).toHaveLength(1)
  })

  it('falta de energia e quedas em horas diferentes não contam', () => {
    expect(quedasDeFibra(caidos, dps, new Map(caidos.map((c) => motivo(c.username!, 'dying-gasp'))), itens, agora)).toEqual([])
    const separadas = [cpe(2, 1), cpe(2, 2), cpe(3, 1, '2026-12-23 08:00:00'), cpe(3, 2, '2026-12-23 08:00:00')]
    expect(quedasDeFibra(separadas, dps, new Map(separadas.map((c) => motivo(c.username!, 'LOS'))), itens, agora)).toEqual([])
  })

  it('conferência: posição, portas e cor', () => {
    const projeto = { ...ctos[0], descricao: 'SPL 1:16' }
    expect(diferencasCtos([projeto], [{ ...dps[0], limite: 16 }])).toEqual([])
    expect(diferencasCtos([projeto], [{ ...dps[0], lat: 0.0011, cor: '#00ff00' }])[0].textos).toEqual([
      'Posição: 11 m de diferença', 'Portas: 16 no projeto, 8 no Controllr', 'Fibra: Branco no projeto, Verde no Controllr',
    ])
  })
})
