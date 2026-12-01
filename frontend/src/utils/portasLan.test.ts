import { describe, expect, it } from 'vitest'
import { portaLimitada } from './portasLan'

const porta = (p: Partial<Parameters<typeof portaLimitada>[0]>) =>
  ({ porta: 1, tipo: 'GE', velocidade_mbps: 1000, duplex: 'full', link: 'up', ...p })

describe('portaLimitada', () => {
  it('Gigabit abaixo de 1000 ou half duplex fica em atenção', () => {
    expect(portaLimitada(porta({}))).toBe(false)
    expect(portaLimitada(porta({ velocidade_mbps: 100 }))).toBe(true)
    expect(portaLimitada(porta({ duplex: 'half' }))).toBe(true)
  })
  it('porta 100 Mbps, sem tipo ou sem link não acusa', () => {
    expect(portaLimitada(porta({ tipo: 'FE', velocidade_mbps: 100 }))).toBe(false)
    expect(portaLimitada(porta({ tipo: null, velocidade_mbps: 100 }))).toBe(false)
    expect(portaLimitada(porta({ link: 'down', velocidade_mbps: null }))).toBe(false)
  })
})
