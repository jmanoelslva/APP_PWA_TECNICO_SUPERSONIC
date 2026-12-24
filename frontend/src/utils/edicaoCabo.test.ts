import { describe, expect, it } from 'vitest'
import type { ItemProjetoDto } from '../api/client'
import { caixasQueSaem, descricaoComFibras, montarNomeCabo, partesDoNome } from './edicaoCabo'

const linha = (nome: string): ItemProjetoDto => ({ nome, pasta: 'DERIVACAO', cor: null, tipo: 'linha', coords: [[-9.6, -36], [-9.601, -36]] })

describe('edicaoCabo', () => {
  it('lê e monta o nome no padrão', () => {
    expect(partesDoNome('BDI-H01-06FO-250M-A')).toEqual({ ramal: 'BDI-H01', fibras: '6', metros: '250' })
    expect(partesDoNome('LDA_VLP_6FO_3000M')).toEqual({ ramal: '', fibras: '6', metros: '3000' })
    expect(montarNomeCabo({ ramal: 'bdi-h1', fibras: '12', metros: '300' }, 'BDI-H01-06FO-250M', [])).toBe('BDI-H01-12FO-300M')
    expect(montarNomeCabo({ ramal: 'BDI', fibras: '12', metros: '300' }, '', [])).toBeNull()
    expect(montarNomeCabo({ ramal: 'BDI-BKB', fibras: '12', metros: '' }, '', [])).toBeNull()
  })
  it('nome igual ganha letra e o próprio nome fica', () => {
    const itens = [linha('BDI-H01-06FO-250M'), linha('BDI-H01-06FO-250M-A')]
    const partes = { ramal: 'BDI-H01', fibras: '6', metros: '250' }
    expect(montarNomeCabo(partes, 'BDI-H01-06FO-100M', itens)).toBe('BDI-H01-06FO-250M-B')
    expect(montarNomeCabo(partes, 'BDI-H01-06FO-250M-A', itens)).toBe('BDI-H01-06FO-250M-A')
  })
  it('atualiza só a linha de fibras da descrição', () => {
    expect(descricaoComFibras('ref: 6FO antigo\n06FO\n01 VERDE', '12')).toBe('ref: 6FO antigo\n12FO\n01 VERDE')
  })
  it('avisa a CTO que sai do traçado', () => {
    const cto: ItemProjetoDto = { nome: 'BDI-CTO-1.1', pasta: 'CTO', cor: null, tipo: 'ponto', coords: [[-9.601, -36]] }
    const cabo = linha('BDI-H01-06FO-100M')
    expect(caixasQueSaem(cabo, [[-9.6, -36], [-9.6005, -36]], [cto])).toEqual(['BDI-CTO-1.1'])
    expect(caixasQueSaem(cabo, cabo.coords, [cto])).toEqual([])
  })
})
