import { expect, it } from 'vitest'
import { linhaCto } from './linhasBusca'
import { ordenarPorDistancia } from './osPerto'

it('mais perto primeiro; sem coordenada ou 0 fica à parte', () => {
  const os = (op_pk: number, address_latitude?: string | null, address_longitude?: string | null) => ({ op_pk, address_latitude, address_longitude })
  const r = ordenarPorDistancia([os(1, '-10.30', '-36.50'), os(2), os(3, '-10.21', '-36.50'), os(4, '0', '0'), os(5, null, null)], { lat: -10.2, lng: -36.5 })
  expect(r.perto.map((p) => p.os.op_pk)).toEqual([3, 1])
  expect(Math.round(r.perto[0].distanciaM / 100)).toBe(11)
  expect(r.semLocal.map((o) => o.op_pk)).toEqual([2, 4, 5])
})

it('portas livres da CTO; sem limite não inventa', () => {
  const dp = (ativos: number | null, limite: number | null) => ({ pk: 1, name: 'A', ativos, limite }) as never
  expect(linhaCto(dp(5, 8))).toMatchObject({ livres: 3, detalhe: '5/8 portas' })
  expect(linhaCto(dp(8, 8)).livres).toBe(0)
  expect(linhaCto(dp(2, null)).livres).toBeUndefined()
})
