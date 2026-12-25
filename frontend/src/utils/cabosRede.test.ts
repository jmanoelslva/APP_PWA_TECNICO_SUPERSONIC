import { describe, expect, it } from 'vitest'
import type { CpeDto, DpDto, ItemProjetoDto, MotivoOfflineDto } from '../api/client'
import { caminhoInverso, cabosSeguintes, caixasDoCaminho, comprimento, lerMetros, localizarRompimento, metragemDivergente, pontosDoCabo, trechoEmComum, type Rompimento, type TrechoOtdr } from './cabosRede'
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

  const de = (i: number, paraOFim: boolean): TrechoOtdr => ({ cabo: tronco, de: pontos[i].posicao, paraOFim })
  const local = (r: Rompimento) => {
    if (r.excede !== undefined) throw new Error('passou do fim')
    return r
  }

  it('mede para os dois lados e desconta a sobra do cabo', () => {
    // Cabo de 500 m para 444,8 m de desenho: 125 m de fibra = 111,2 m no mapa.
    expect(local(localizarRompimento([de(2, false)], itens, 125)).ponto.lat).toBeCloseTo(0.002, 5)
    expect(local(localizarRompimento([de(1, true)], itens, 125)).ponto.lat).toBeCloseTo(0.002, 5)
  })

  it('faixa: da sobra toda antes do evento até nenhuma', () => {
    // 250 m com 55 m de sobra: 195 a 250 m no desenho, mais 10 m de cada lado.
    const r = local(localizarRompimento([de(3, false)], itens, 250))
    expect(r.faixaM).toBeCloseTo(75.2, 0)
    expect(r.entre).toEqual(['X-CTO-1.1', 'X-CTO-1.2'])
    expect(comprimento(r.faixa[0])).toBeCloseTo(r.faixaM, 0)
  })

  it('avisa quando passa do fim do cabo', () => {
    expect(localizarRompimento([de(0, true)], itens, 600)).toEqual({ excede: 100, cabe: false })
  })

  it('passa do fim mas cabe na reserva: pode marcar no fim', () => {
    // Da CTO-1.2 (333,6 m até o splitter, 41 m de reserva esperada e 55 m no cabo todo).
    expect(localizarRompimento([de(1, true)], itens, 385)).toEqual({ excede: 10, cabe: true })
    const r = local(localizarRompimento([de(1, true)], itens, 385, null, 0, true))
    expect(r.ponto.lat).toBeCloseTo(0, 5)
    expect(r.maximo).toBeCloseTo(333.6, 0)
    expect(localizarRompimento([de(1, true)], itens, 500, null, 0, true)).toMatchObject({ cabe: false })
  })

  it('continua no cabo seguinte', () => {
    const antes = item('X-H01-06FO-111M', 'DERIVACAO', [0.002, -0.001], [0.002, 0])
    const todos = [...itens, antes]
    const caminho: TrechoOtdr[] = [{ cabo: antes, de: 0, paraOFim: true }]
    const opcoes = cabosSeguintes(caminho, todos)
    // A lateral começa na ponta; o tronco passa por ela e dá os dois lados.
    expect(opcoes.map((o) => [o.trecho.cabo.nome, o.destino])).toEqual([
      ['X-H01-06FO-200M', 'X-CTO-1.4'], ['X-H01-12FO-500M', 'X-SPL-H01'], ['X-H01-12FO-500M', 'X-CTO-1.3'],
    ])
    const r = local(localizarRompimento([...caminho, opcoes[0].trecho], todos, 222))
    expect(r.cabo).toBe('X-H01-06FO-200M')
    expect(r.ponto.lng).toBeCloseTo(0.001, 4)
  })

  it('caminho inverso volta pela caixa e para na origem, também em dois cabos', () => {
    const antes = item('X-H01-06FO-111M', 'DERIVACAO', [0.002, -0.001], [0.002, 0])
    const todos = [...itens, antes]
    const caminho: TrechoOtdr[] = [{ cabo: antes, de: 50, paraOFim: true, nomeDe: 'Local da medição' }, { cabo: lateral, de: 0, paraOFim: true }]
    const cto = caixasDoCaminho(caminho, todos).find((c) => c.nome === 'X-CTO-1.4')!
    const inverso = caminhoInverso(caminho, cto.distancia)
    expect(inverso.map((t) => t.cabo.nome)).toEqual(['X-H01-06FO-200M', 'X-H01-06FO-111M'])
    const caixas = caixasDoCaminho(inverso, todos)
    expect(caixas[0]).toEqual({ nome: 'X-CTO-1.4', distancia: 0 })
    expect(caixas[caixas.length - 1].nome).toBe('Local da medição')
    expect(caixas[caixas.length - 1].distancia).toBeCloseTo(cto.distancia, 0)
    const r = local(localizarRompimento(inverso, todos, 250))
    expect(r.cabo).toBe('X-H01-06FO-111M')
    expect(r.ponto.lng).toBeCloseTo(-0.00025, 4)
  })

  it('caixa conhecida estreita a faixa, antes e depois dela', () => {
    const caminho = [de(3, false)]
    const cto = caixasDoCaminho(caminho, itens).find((c) => c.nome === 'X-CTO-1.2')!
    expect(cto.distancia).toBeCloseTo(333.6, 0)
    // Toda a sobra (55 m) está antes da CTO: depois dela o local é exato.
    const depois = local(localizarRompimento(caminho, itens, 444.4, { distancia: cto.distancia, metros: 388.8 }))
    expect(depois.ponto.lat).toBeCloseTo(0.0035, 5)
    expect(depois.faixaM).toBeCloseTo(20, 0)
    // Sem sobra até a CTO: antes dela também.
    const antes = local(localizarRompimento(caminho, itens, 222.4, { distancia: cto.distancia, metros: cto.distancia }))
    expect(antes.ponto.lat).toBeCloseTo(0.002, 5)
    expect(antes.faixaM).toBeCloseTo(20, 0)
  })

  it('metragem do nome: aceita a reserva e avisa o que está distante', () => {
    expect(metragemDivergente(tronco)).toBeNull()
    expect(metragemDivergente(item('X-H01-06FO-300M', 'DERIVACAO', [0, 0], [0.004, 0]))?.nome).toBe(300)
    expect(metragemDivergente(item('X-H01-06FO-900M-A', 'DERIVACAO', [0, 0], [0.004, 0]))?.nome).toBe(900)
  })

  it('lê metros com milhar e decimal', () => {
    expect(['350', '350,5', '1.234', '1.234,5', '12.5', '', 'x', '-3'].map(lerMetros)).toEqual([350, 350.5, 1234, 1234.5, 12.5, null, null, null])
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
