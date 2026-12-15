import { describe, expect, it } from 'vitest'
import { situacaoAgora } from './situacaoAgora'

describe('situacaoAgora', () => {
  it('contrato bloqueado vem antes da ONU', () => {
    expect(situacaoAgora({ contratoStatus: 4, online: false })?.tipo).toBe('bloqueado')
    expect(situacaoAgora({ contratoStatus: '4', online: true })?.tipo).toBe('bloqueado')
  })
  it('sessão pendente não mostra nada', () => {
    expect(situacaoAgora({ contratoStatus: 1, online: null })).toBeNull()
  })
  it('online: normal ou sinal crítico', () => {
    expect(situacaoAgora({ contratoStatus: 1, online: true, rx: -19 })?.tipo).toBe('conectado')
    expect(situacaoAgora({ contratoStatus: 1, online: true, rx: -29.5 })?.tipo).toBe('sinal_ruim')
  })
  it('offline usa o motivo da ONU', () => {
    const motivo = { username: 'a', onu: { state: 'Offline' }, coletor: { online: false, causa: 'dying-gasp' } }
    expect(situacaoAgora({ contratoStatus: 1, online: false, motivo })?.tipo).toBe('energia')
    expect(situacaoAgora({ contratoStatus: 1, online: false })).toBeNull()
  })
})
