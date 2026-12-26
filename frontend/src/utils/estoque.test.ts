import { describe, expect, it, vi } from 'vitest'
import { atualizarEstoque, copiaDoEstoque, guardarEstoque, lerQuantidade, quantidadesInformadas, textoSaldo, situacaoSaldo } from './estoque'
import { mudarQuantidade } from './registroOs'

describe('estoque do técnico', () => {
  it('lê quantidade com vírgula e ponto de milhar', () => {
    expect(['1.000', '1.234,5', '0,5', '2.5', '', 'x', '-3'].map(lerQuantidade)).toEqual([1000, 1234.5, 0.5, 2.5, 0, 0, 0])
    expect(quantidadesInformadas({ 45: '10', 46: '', 47: '0' })).toEqual([{ product_pk: 45, quantidade: 10 }])
  })

  it('mostra o que resta e o que falta', () => {
    expect(textoSaldo(5, 0, '')).toBe('Saldo 5')
    expect(textoSaldo(1000, 80, 'm')).toBe('Restam 920 m')
    expect(textoSaldo(1, 3, '')).toBe('Sem saldo: faltam 2')
  })

  it('a cópia é só do dono', () => {
    guardarEstoque('Rafael', [{ product_pk: 45, nome: 'Conector', unidade: '', saldo: 3 }])
    expect(copiaDoEstoque('rafael')?.itens).toHaveLength(1)
    expect(copiaDoEstoque('bruno')).toBeNull()
  })

  it('sem rede e sem cópia, não diz que falta depósito', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    expect(await atualizarEstoque('carla')).toBeUndefined()
    expect(await atualizarEstoque('rafael', true)).toHaveLength(1)
    vi.unstubAllGlobals()
  })

  it('o material leva o produto do estoque', () => {
    expect(mudarQuantidade([], 'Conector', '', 1, 45)).toEqual([{ nome: 'Conector', quantidade: 1, unidade: '', product_pk: 45 }])
  })
})

describe('situação do saldo', () => {
  it('zerado é sem saldo, não acabando', () => {
    expect(situacaoSaldo({ saldo: 0, acabando: true })).toBe('Sem saldo')
    expect(situacaoSaldo({ saldo: 2, acabando: true })).toBe('Acabando')
    expect(situacaoSaldo({ saldo: -1, acabando: true })).toBe('Usado sem saldo')
    expect(situacaoSaldo({ saldo: 5 })).toBeUndefined()
  })
})
