import { afterEach, describe, expect, it, vi } from 'vitest'
import { carimbarFoto, linhasCarimbo, posicaoDaFoto } from './carimbo'

const quando = new Date(2026, 11, 4, 9, 7, 5)

function gps(getCurrentPosition: unknown) {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: getCurrentPosition ? { getCurrentPosition } : undefined })
}

afterEach(() => {
  vi.useRealTimers()
  gps(undefined)
})

describe('carimbo da foto', () => {
  it('data, hora com segundos e posição com precisão', () => {
    expect(linhasCarimbo(quando, { lat: -10.9123456, lng: -37.0654321, precisao: 12.4 })).toEqual([
      '04/12/2026 09:07:05',
      '-10.912346, -37.065432 (±12 m)',
    ])
  })

  it('número da OS antes da data', () => {
    expect(linhasCarimbo(quando, null, '20261204000013')[0]).toBe('OS 20261204000013 · 04/12/2026 09:07:05')
  })

  it('sem GPS diz que a localização está indisponível', () => {
    expect(linhasCarimbo(quando, null)[1]).toBe('Localização indisponível')
  })

  it('posição: leitura, recusa, sem suporte e pedido sem resposta', async () => {
    gps((ok: PositionCallback) => ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 }, timestamp: 1 } as GeolocationPosition))
    expect(await posicaoDaFoto()).toEqual({ lat: 1, lng: 2, precisao: 3 })
    gps((_: unknown, erro: (e: unknown) => void) => erro({ code: 1 }))
    expect(await posicaoDaFoto()).toBeNull()
    gps(undefined)
    expect(await posicaoDaFoto()).toBeNull()
    vi.useFakeTimers()
    gps(() => {})
    const espera = posicaoDaFoto()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await espera).toBeNull()
  })

  it('arquivo que o aparelho não desenha volta null', async () => {
    expect(await carimbarFoto(new File(['x'], 'a.heic', { type: 'image/heic' }), ['x'])).toBeNull()
  })
})
