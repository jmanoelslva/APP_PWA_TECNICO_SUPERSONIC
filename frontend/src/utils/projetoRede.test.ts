import { describe, expect, it } from 'vitest'
import type { DpDto, ItemProjetoDto } from '../api/client'
import { buscarNoProjeto, nomeCombina, camadaDe, compararCtos, ctosLongeDoCabo, ctosRenomeadas, nomeCeoValido, ramalDe, resumoDoItem, sugerirNomeCeo } from './projetoRede'

const item = (nome: string, pasta: string, tipo: ItemProjetoDto['tipo'] = 'ponto'): ItemProjetoDto => ({
  tipo, nome, pasta, cor: null, coords: [[-9.6, -36.6]],
})
const dp = (name: string) => ({ pk: 1, name }) as DpDto

describe('projetoRede', () => {
  it('ramal: CTO, cabo e splitter do mesmo H coincidem', () => {
    expect(ramalDe('SPE-CTO-1.4')).toBe('SPE-H1')
    expect(ramalDe('SPE-H01-12FO-1200M-A')).toBe('SPE-H1')
    expect(ramalDe('SPE-SPL-H01')).toBe('SPE-H1')
    expect(ramalDe('SPE-CTO-11.4')).toBe('SPE-H11')
    expect(ramalDe('SPE-BKB-12FO-1250M')).toBeNull()
    expect(ramalDe(null)).toBeNull()
  })

  it('camada pela pasta e resumo pelo nome', () => {
    expect(camadaDe(item('SPE-CEO-05', 'CEO'))).toBe('emendas')
    expect(camadaDe(item('X', 'PASTA_NOVA'))).toBe('outros')
    expect(resumoDoItem(item('SPE-H01-06FO-1200M-A', 'DERIVACAO', 'linha'))).toBe('Cabo de derivação · 6 fibras · 1200 m')
    expect(resumoDoItem(item('SPE-RSV-01', 'RESERVAS'))).toBe('Reserva de cabo')
  })

  it('divergências pelo nome, sem alarme quando o Controllr não respondeu', () => {
    const itens = [item('SPE-CTO-1.1', 'CTO'), item('SPE-CTO-1.2', 'CTO')]
    const r = compararCtos(itens, [dp('spe cto 1.1'), dp('SPE-CTO-1.3')])
    expect(r.soNoProjeto.map((i) => i.nome)).toEqual(['SPE-CTO-1.2'])
    expect(r.soNoControllr.map((d) => d.name)).toEqual(['SPE-CTO-1.3'])
    expect(compararCtos(itens, []).soNoProjeto).toEqual([])
    expect(compararCtos([], [dp('SPE-CTO-1.1')]).soNoControllr).toEqual([])
  })

  it('busca ignora pontuação e não repete as CTOs', () => {
    const itens = [item('SPE-CEO-05', 'CEO'), item('SPE-CTO-1.1', 'CTO')]
    expect(buscarNoProjeto(itens, 'spe ceo 5')).toEqual([])
    expect(buscarNoProjeto(itens, 'ceo05')).toHaveLength(1)
    expect(buscarNoProjeto(itens, 'spe')).toHaveLength(1)
    expect(buscarNoProjeto(itens, 'b')).toEqual([])
  })
})

it('busca de CTO aceita o nome sem o meio', () => {
  expect(nomeCombina('SPE-CTO-3.7', 'spe 3.7')).toBe(true)
  expect(nomeCombina('SPE-CTO-3.7', 'specto3.7')).toBe(true)
  expect(nomeCombina('SPE-CTO-13.7', 'spe 3.7')).toBe(false)
  expect(nomeCombina('AMP-CTO-3.7', 'spe 3.7')).toBe(false)
})

describe('conferência e CEO', () => {
  const ponto = (nome: string, pasta: string, lat: number): ItemProjetoDto => ({ tipo: 'ponto', nome, pasta, cor: null, coords: [[lat, -36.6]] })
  const cto = (name: string, lat: number): DpDto => ({ pk: lat, name, lat, lng: -36.6 }) as DpDto

  it('nome trocado: mesmo lugar e sem outra candidata', () => {
    const itens = [ponto('X-CTO-1.1', 'CTO', -9.6), ponto('X-CTO-2.1', 'CTO', -9.7), ponto('X-CTO-3.1', 'CTO', -9.8)]
    // -9.70005 e -9.69995 ficam perto da mesma CTO: duvidoso, não sugere.
    const dps = [cto('X-CTO-1.2', -9.60005), cto('X-CTO-2.2', -9.70005), cto('X-CTO-2.3', -9.69995), cto('X-CTO-9.9', -9.9)]
    expect(ctosRenomeadas(compararCtos(itens, dps)).map((r) => [r.item.nome, r.dp.name])).toEqual([['X-CTO-1.1', 'X-CTO-1.2']])
  })

  it('longe do cabo: mede até o trecho, não até o vértice', () => {
    const cabo: ItemProjetoDto = { tipo: 'linha', nome: 'X-H01-06FO-900M', pasta: 'DERIVACAO', cor: null, coords: [[-9.6, -36.61], [-9.6, -36.59]] }
    const longe = ctosLongeDoCabo([cabo], [cto('X-CTO-1.1', -9.6001), cto('X-CTO-1.2', -9.601)])
    expect(longe.map((l) => [l.dp.name, Math.round(l.metros)])).toEqual([['X-CTO-1.2', 111]])
  })

  it('CEO nova: próximo número da localidade mais perto', () => {
    const itens = [ponto('SPE-CEO-09', 'CEO', -9.6), ponto('SPE-CEO-17', 'CEO', -9.61), ponto('VSJ-CEO-30', 'CEO', -9.9), ponto('CEO', 'CAIXA_DE_EMENDA', -9.6)]
    expect(sugerirNomeCeo(itens, { lat: -9.601, lng: -36.6 })).toBe('SPE-CEO-18')
    expect([nomeCeoValido(' spe-ceo-18 '), nomeCeoValido('CEO_18')]).toEqual(['SPE-CEO-18', null])
  })
})

it('CTO sem hífen antes do número (SPE-CTO1.1)', () => {
  expect(ramalDe('SPE-CTO1.4')).toBe(ramalDe('SPE-H01-12FO-1200M'))
  expect(ramalDe('SPE-CTO11.4')).toBe('SPE-H11')
  expect(nomeCombina('SPE-CTO3.7', 'spe 3.7')).toBe(true)
  expect(nomeCombina('SPE-CTO13.7', 'spe 3.7')).toBe(false)
})
