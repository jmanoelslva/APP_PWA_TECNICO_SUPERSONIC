import { describe, expect, it } from 'vitest'
import type { CpeDto, MotivoOfflineDto } from '../api/client'
import { eventosPon, offlineRecentes } from './eventosPon'

const agora = new Date('2026-12-15T10:00:00').getTime()
const cpe = (u: string, acct: string, dp?: string) => ({ username: u, date_acct: acct, dp_name: dp }) as CpeDto
const pon = (u: string, porta: number, caidas: number, em: string): MotivoOfflineDto => ({
  username: u, onu: { state: 'Offline' },
  coletor: { online: false, causa: 'LOS', em, pon: { olt: 'OLT-1', porta, total: 64, online: 40, caidas15min: caidas } },
})

describe('eventosPon', () => {
  it('só consulta quem caiu na última hora', () => {
    const r = offlineRecentes([cpe('a', '2026-12-15 09:40:00'), cpe('b', '2026-12-15 07:00:00')], agora)
    expect(r.map((c) => c.username)).toEqual(['a'])
  })
  it('agrupa por porta e ignora queda isolada', () => {
    const cpes = [cpe('a', '', 'CTO-1'), cpe('b', '', 'CTO-2'), cpe('c', '', 'CTO-1'), cpe('d', '')]
    const m = new Map([
      ['a', pon('a', 3, 12, '2026-12-15 09:50:00')],
      ['b', pon('b', 3, 14, '2026-12-15 09:51:00')],
      ['c', pon('c', 3, 14, '2026-12-15 09:52:00')],
      ['d', pon('d', 5, 1, '2026-12-15 09:52:00')],
    ])
    const ev = eventosPon(cpes, m, agora)
    expect(ev).toHaveLength(1)
    expect(ev[0]).toMatchObject({ porta: 3, olt: 'OLT-1', caidas15min: 14, clientes: 3, ctos: ['CTO-1', 'CTO-2'] })
  })
})
