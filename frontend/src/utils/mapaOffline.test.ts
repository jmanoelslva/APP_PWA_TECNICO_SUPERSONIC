import { describe, expect, it } from 'vitest'
import type { CpeDto, DpDto } from '../api/client'
import { coordenadaDoCpe, montarMapaOffline, raioBolha } from './mapaOffline'

const dp = (pk: number, lat: number | null, lng: number | null): DpDto =>
  ({ pk, name: `CTO-${pk}`, lat, lng, cor: null, limite: 16, ativos: 8, setor: null }) as DpDto
const cpe = (pk: number, extra: Partial<CpeDto> & Record<string, unknown> = {}): CpeDto => ({ pk, ...extra }) as CpeDto

describe('mapaOffline', () => {
  it('coordenada: endereço primeiro, depois GPS do equipamento; zero e vazio não valem', () => {
    expect(coordenadaDoCpe(cpe(1, { address_latitude: '-9.6', address_longitude: '-35.7' }))).toEqual({ lat: -9.6, lng: -35.7 })
    expect(coordenadaDoCpe(cpe(2, { address_latitude: '0', address_longitude: '0', cpe_latitude: '-9.5', cpe_longitude: '-35.6' }))).toEqual({
      lat: -9.5,
      lng: -35.6,
    })
    expect(coordenadaDoCpe(cpe(3, { address_latitude: '', address_longitude: '' }))).toBeNull()
  })

  it('agrupa por CTO com coordenada e põe cliente com coordenada, com ou sem CTO', () => {
    const dps = new Map([
      [10, dp(10, -9.6, -35.7)],
      [11, dp(11, null, null)],
    ])
    const r = montarMapaOffline(
      [
        cpe(1, { dp_pk: 10, address_latitude: '-9.61', address_longitude: '-35.71' }),
        cpe(2, { dp_pk: 10 }),
        cpe(3, { address_latitude: '-9.62', address_longitude: '-35.72' }),
        cpe(4, { dp_pk: 11 }),
        cpe(5),
      ],
      dps,
    )
    expect(r.ctos).toHaveLength(1)
    expect(r.ctos[0].cpes.map((c) => c.pk)).toEqual([1, 2])
    expect(r.clientes.map((c) => c.cpe.pk)).toEqual([1, 3])
    expect(r.foraDoMapa).toBe(2)
  })

  it('bolha cresce com a quantidade, com teto', () => {
    expect(raioBolha(1)).toBeLessThan(raioBolha(9))
    expect(raioBolha(1)).toBe(11)
    expect(raioBolha(400)).toBe(15)
  })
})
