import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DpDto, ItemProjetoDto } from '../api/client'
import { apagarCopiaRede, copiaDasCtos, copiaDoProjeto, guardarCtos, guardarProjeto } from './copiaRede'
import { fibrasDoCabo } from './fibrasCabo'

const cabo = (descricao: string, nome = 'SPE-H02-12FO-1500M'): ItemProjetoDto => ({ tipo: 'linha', nome, pasta: 'DERIVACAO', cor: null, coords: [[0, 0], [0, 1]], descricao })
const splitter: ItemProjetoDto = { tipo: 'ponto', nome: 'SPE-SPL-H03', pasta: 'SPLITTER_1_NIVEL', cor: null, coords: [[0, 0]] }
const dps = ['SPE-CTO-2.1', 'SPE-CTO-2.10', 'VSJ-CTO-2.1'].map((name, pk) => ({ pk, name }) as DpDto)

describe('fibras do cabo', () => {
  it('liga cada fibra à CTO ou ao splitter da mesma localidade', () => {
    const { fibras, resto } = fibrasDoCabo(cabo('12FO\n\n01 VERDE - CT2.1\n02 AMARELO - CT2.10\n06 ROXO - H3_NOVO\n09 PRETO - CT9.9\n10 CINZA\nref: poste 4'), [splitter], dps)
    expect(fibras.map((f) => [f.numero, f.nome, f.destino?.tipo === 'cto' ? f.destino.dp.name : (f.destino?.item.nome ?? f.texto)])).toEqual([
      [1, 'Verde', 'SPE-CTO-2.1'], [2, 'Amarelo', 'SPE-CTO-2.10'], [6, 'Roxo', 'SPE-SPL-H03'], [9, 'Preto', 'CT9.9'], [10, 'Cinza', ''],
    ])
    expect(resto).toBe('ref: poste 4')
  })

  it('cor sem número usa a ordem da norma', () => {
    expect(fibrasDoCabo(cabo('VERMELHO - CT4.7'), [], dps).fibras).toMatchObject([{ numero: 5, nome: 'Vermelho', texto: 'CT4.7', destino: null }])
  })
})

describe('cópia da rede no aparelho', () => {
  beforeEach(() => {
    vi.useRealTimers()
    apagarCopiaRede()
  })

  it('volta igual, vence em 7 dias e some ao apagar', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23) })
    guardarProjeto({ success: true, results: [splitter] })
    guardarCtos(dps)
    expect(copiaDoProjeto()?.dados.results).toEqual([splitter])
    expect(copiaDasCtos()?.dados).toHaveLength(3)
    vi.setSystemTime(new Date(2026, 11, 31))
    expect(copiaDoProjeto()).toBeNull()
    apagarCopiaRede()
    expect(copiaDasCtos()).toBeNull()
  })
})
