import { describe, expect, it } from 'vitest'
import { semDesativados, statusDoCliente, tempoDesde } from './statusCliente'
import { lerRecentes, registrarRecente } from './buscaUnica'

describe('semDesativados', () => {
  it('tira o contrato desativado e as conexões dele; cancelado e bloqueado ficam', () => {
    const r = semDesativados(
      [
        { contract_pk: 1, contract_status: 1 },
        { contract_pk: 2, contract_status: 0 },
        { contract_pk: 3, contract_status: '5' },
        { contract_pk: 4, contract_status: 4 },
      ],
      [{ contract_pk: 1 }, { contract_pk: 2 }, { contract_pk: 3 }, { contract_pk: null }],
    )
    expect(r.contratos.map((c) => c.contract_pk)).toEqual([1, 3, 4])
    expect(r.cpes.map((c) => c.contract_pk)).toEqual([1, 3, null])
  })
})

describe('statusDoCliente', () => {
  it('bloqueado vence online', () => {
    expect(statusDoCliente({ contratos: [{ contract_status: 4 }], sessoes: [true] })).toBe('bloqueado')
  })
  it('online se qualquer conexão tiver sessão', () => {
    expect(statusDoCliente({ contratos: [{ contract_status: 1 }], sessoes: [false, true] })).toBe('online')
  })
  it('offline só quando todas responderam sem sessão', () => {
    expect(statusDoCliente({ contratos: [], sessoes: [false, false] })).toBe('offline')
    expect(statusDoCliente({ contratos: [], sessoes: [false, null] })).toBe('verificando')
  })
  it('sem conexão cadastrada', () => {
    expect(statusDoCliente({ contratos: [], sessoes: [] })).toBe('sem-cpe')
    expect(statusDoCliente({ contratos: [], sessoes: [], carregando: true })).toBe('verificando')
  })
})

describe('tempoDesde', () => {
  const agora = 1_000_000_000
  it('formata as faixas', () => {
    expect(tempoDesde(agora - 5_000, agora)).toBe('agora')
    expect(tempoDesde(agora - 40_000, agora)).toBe('há 40s')
    expect(tempoDesde(agora - 125_000, agora)).toBe('há 2 min')
    expect(tempoDesde(agora - 2 * 3600_000, agora)).toBe('há 2 h')
  })
})

describe('recentes', () => {
  it('mais recente primeiro, sem repetir', () => {
    localStorage.clear()
    registrarRecente({ pk: 1, nome: 'A' })
    registrarRecente({ pk: 2, nome: 'B' })
    registrarRecente({ pk: 1, nome: 'A' })
    expect(lerRecentes().map((c) => c.pk)).toEqual([1, 2])
  })
})
