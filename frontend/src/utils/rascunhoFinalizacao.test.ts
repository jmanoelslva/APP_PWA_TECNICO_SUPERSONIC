import { afterEach, describe, expect, it } from 'vitest'
import { lerRascunhoFinalizacao, limparRascunhosFinalizacao, salvarRascunhoFinalizacao } from './rascunhoFinalizacao'

afterEach(() => localStorage.clear())

describe('rascunho da finalização', () => {
  it('guarda por OS e devolve depois', () => {
    salvarRascunhoFinalizacao(10, 'Trocado conector')
    expect(lerRascunhoFinalizacao(10)).toBe('Trocado conector')
    expect(lerRascunhoFinalizacao(11)).toBe('')
  })

  it('texto vazio apaga o rascunho', () => {
    salvarRascunhoFinalizacao(10, 'algo')
    salvarRascunhoFinalizacao(10, '   ')
    expect(lerRascunhoFinalizacao(10)).toBe('')
  })

  it('sair apaga todos os rascunhos e mais nada', () => {
    salvarRascunhoFinalizacao(10, 'a')
    salvarRascunhoFinalizacao(11, 'b')
    localStorage.setItem('outra-chave', 'x')
    limparRascunhosFinalizacao()
    expect([lerRascunhoFinalizacao(10), lerRascunhoFinalizacao(11), localStorage.getItem('outra-chave')]).toEqual(['', '', 'x'])
  })
})
