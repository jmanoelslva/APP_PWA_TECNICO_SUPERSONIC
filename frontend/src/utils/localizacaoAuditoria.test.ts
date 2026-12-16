import { afterEach, describe, expect, it, vi } from 'vitest'
import { cabecalhoLocalizacao, cabecalhoLocalizacaoAcao, ehAcaoDeCampo, registrarLeituraLocal } from './localizacaoAuditoria'

const leitura = { lat: -9.6658, lng: -35.7353, precisao: 12.4, em: 1_000_000 }

function posicao(em: number): GeolocationPosition {
  return { coords: { latitude: -9.6658, longitude: -35.7353, accuracy: 8 }, timestamp: em } as GeolocationPosition
}

describe('cabecalhoLocalizacao', () => {
  it('monta lat;lng;precisão;idade', () => {
    expect(cabecalhoLocalizacao(1_030_000, leitura)).toBe('-9.665800;-35.735300;12;30')
  })
  it('sem leitura não envia', () => {
    expect(cabecalhoLocalizacao(1_000_000, null)).toBeNull()
  })
  it('leitura com mais de 30 min não vai', () => {
    expect(cabecalhoLocalizacao(1_000_000 + 31 * 60_000, leitura)).toBeNull()
  })
})

describe('ehAcaoDeCampo', () => {
  it('rotas de campo', () => {
    expect(ehAcaoDeCampo('os/12/iniciar')).toBe(true)
    expect(ehAcaoDeCampo('cpe/5')).toBe(true)
    expect(ehAcaoDeCampo('enderecos/3')).toBe(true)
  })
  it('consultas e demais rotas não esperam', () => {
    expect(ehAcaoDeCampo('cpe/offline/motivos')).toBe(false)
    expect(ehAcaoDeCampo('auth/login')).toBe(false)
    expect(ehAcaoDeCampo('suporte/tickets/1/mensagem')).toBe(false)
  })
})

describe('cabecalhoLocalizacaoAcao', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('ação de campo sem leitura recente espera o GPS', async () => {
    registrarLeituraLocal(posicao(Date.now() - 40 * 60_000))
    vi.stubGlobal('navigator', {
      geolocation: { getCurrentPosition: (ok: PositionCallback) => setTimeout(() => ok(posicao(Date.now())), 20) },
    })
    expect(await cabecalhoLocalizacaoAcao('os/12/iniciar', 1_000)).toMatch(/^-9\.665800;-35\.735300;8;\d+$/)
  })
})

describe('permissão ainda não dada', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('ação de campo abre o pedido do navegador e envia o local', async () => {
    vi.resetModules()
    const pedido = vi.fn((ok: PositionCallback) => setTimeout(() => ok(posicao(Date.now())), 20))
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: pedido } })
    const mod = await import('./localizacaoAuditoria')
    expect(await mod.cabecalhoLocalizacaoAcao('os/12/iniciar', 1_000)).toMatch(/^-9\.665800;-35\.735300;8;\d+$/)
    expect(pedido).toHaveBeenCalled()
  })

  it('pedido recusado vira motivo "negada"', async () => {
    vi.resetModules()
    const recusa = (_ok: PositionCallback, erro?: PositionErrorCallback | null) =>
      setTimeout(() => erro?.({ code: 1 } as GeolocationPositionError), 10)
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: recusa } })
    const mod = await import('./localizacaoAuditoria')
    expect(await mod.cabecalhoLocalizacaoAcao('os/12/iniciar', 1_000)).toBeNull()
    expect(mod.motivoSemLocal()).toBe('negada')
  })
})
