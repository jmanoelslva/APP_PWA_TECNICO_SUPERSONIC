import { describe, expect, it } from 'vitest'
import { definirLimiteCriticoOnu, estadoOnu, formatarDbm, limiteCriticoOnu, medidaOuTraco, nivelSinalOnu } from './formatacao'

describe('ONU nas telas', () => {
  it('sinal num formato só', () => {
    expect([formatarDbm(-19.67), formatarDbm(-24.2), formatarDbm(1.55), formatarDbm(null)]).toEqual(['−19,7', '−24,2', '1,6', '—'])
  })

  it('estado em português', () => {
    expect([estadoOnu('Down'), estadoOnu('up'), estadoOnu('LOS'), estadoOnu(null)]).toEqual(['Offline', 'Online', 'LOS', '—'])
  })

  it('zero da OLT vira traço', () => {
    expect([medidaOuTraco(0, 'km'), medidaOuTraco(0.931, 'km'), medidaOuTraco(null, '°C')]).toEqual(['—', '0,931 km', '—'])
  })
})

describe('limite crítico do servidor', () => {
  it('crítico só abaixo do limite; valor inválido é ignorado', () => {
    definirLimiteCriticoOnu(-25)
    expect([nivelSinalOnu(-22), nivelSinalOnu(-25), nivelSinalOnu(-25.1)]).toEqual(['boa', 'alerta', 'critica'])
    definirLimiteCriticoOnu(-27)
    expect(nivelSinalOnu(-26)).toBe('alerta')
    definirLimiteCriticoOnu(0)
    expect(limiteCriticoOnu()).toBe(-27)
    definirLimiteCriticoOnu(-25)
  })
})
