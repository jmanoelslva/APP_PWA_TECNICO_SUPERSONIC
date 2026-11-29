import { describe, expect, it } from 'vitest'
import { corMaisProxima, textoSobre } from './coresFibra'

describe('textoSobre', () => {
  it('preto nas fibras claras, branco nas escuras', () => {
    expect(['#FFFF00', '#FFFFFF', '#00FF00', '#00FFFF'].map(textoSobre)).toEqual(Array(4).fill('#000000'))
    expect(['#0000FF', '#000000', '#AA5500', '#AA00FF'].map(textoSobre)).toEqual(Array(4).fill('#ffffff'))
  })
})

describe('corMaisProxima', () => {
  // Tons escolhidos à mão no painel (tons reais do painel).
  it.each([
    ['#55FF00', 'Verde'],
    ['#00FF00', 'Verde'],
    ['#0055FF', 'Azul'],
    ['#AA55FF', 'Violeta'],
    ['#ff0000', 'Vermelho'],
    ['#FF00FF', 'Rosa'],
    ['#FFFFFF', 'Branco'],
    ['#AA5500', 'Marrom'],
    ['#000000', 'Preto'],
  ])('%s → %s', (hex, nome) => {
    expect(corMaisProxima(hex)?.nome).toBe(nome)
  })
  it('sem cor ou inválida', () => {
    expect(corMaisProxima(null)).toBeNull()
    expect(corMaisProxima('azul')).toBeNull()
  })
})
