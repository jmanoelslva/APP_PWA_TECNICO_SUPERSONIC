import { describe, expect, it } from 'vitest'
import { JANELA_RECARGA_IMEDIATA_MS, deveRecarregarJa } from './atualizacaoApp'

describe('deveRecarregarJa', () => {
  it('recarrega já logo após abrir ou voltar ao app', () => {
    expect(deveRecarregarJa(5_000, 0, false)).toBe(true)
  })
  it('depois da janela espera a troca de tela', () => {
    expect(deveRecarregarJa(JANELA_RECARGA_IMEDIATA_MS, 0, false)).toBe(false)
  })
  it('nunca com campo em uso', () => {
    expect(deveRecarregarJa(1_000, 0, true)).toBe(false)
  })
})
