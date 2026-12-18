import { describe, expect, it } from 'vitest'
import { montarNome, partesDoNome } from './nomeCto'

describe('partesDoNome', () => {
  it('lê sigla, hub e número do padrão', () => {
    expect(partesDoNome('SPE-CTO1.3')).toEqual({ sigla: 'SPE', hub: 1, numero: 3 })
    expect(partesDoNome('spe-cto12.10')).toEqual({ sigla: 'SPE', hub: 12, numero: 10 })
  })

  it('fora do padrão devolve null', () => {
    expect(partesDoNome('CTO PRAÇA')).toBeNull()
    expect(partesDoNome('SPE-CTO1x3')).toBeNull()
    expect(partesDoNome(undefined)).toBeNull()
  })

  it('monta o nome no formato', () => {
    expect(montarNome('{sigla}-CTO-{hub}.{numero}', 'VSJ', 2, 7)).toBe('VSJ-CTO-2.7')
  })
})
