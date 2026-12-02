import { describe, expect, it } from 'vitest'
import { areaTeclado } from './teclado'

describe('areaTeclado', () => {
  it('sem teclado: tudo zero', () => {
    expect(areaTeclado(844, 844, 0)).toEqual({ teclado: 0, topo: 0 })
  })
  it('barra do navegador não conta como teclado', () => {
    expect(areaTeclado(844, 790, 0)).toEqual({ teclado: 0, topo: 0 })
  })
  it('teclado aberto: altura coberta embaixo', () => {
    expect(areaTeclado(844, 564, 0)).toEqual({ teclado: 280, topo: 0 })
  })
  it('página rolada para mostrar o campo: desconta o topo', () => {
    expect(areaTeclado(844, 564, 40)).toEqual({ teclado: 240, topo: 40 })
  })
})
