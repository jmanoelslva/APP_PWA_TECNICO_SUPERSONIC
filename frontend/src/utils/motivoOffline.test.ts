import { describe, expect, it } from 'vitest'
import { motivoOffline } from './motivoOffline'

const onuOff = { state: 'Offline', rx: -20 }
const coletorOff = { online: false, pon: { caidas15min: 0 } }

describe('motivoOffline', () => {
  it('sem resposta ou erro: sem motivo', () => {
    expect(motivoOffline(undefined)).toBeNull()
    expect(motivoOffline({ username: 'a', erro: true })).toBeNull()
  })
  it('sem ONU vinculada', () => {
    expect(motivoOffline({ username: 'a', onu: null })?.tipo).toBe('sem_onu')
  })
  it('dying gasp do Coletor ou do Controllr = energia', () => {
    expect(motivoOffline({ username: 'a', onu: onuOff, coletor: { ...coletorOff, causa: 'dying-gasp' } })?.tipo).toBe('energia')
    expect(motivoOffline({ username: 'a', onu: { state: 'Down', last_down_reason: 'Dying gasp' } })?.tipo).toBe('energia')
  })
  it('LOS = sinal; OMCC = omcc; sem causa = outro', () => {
    expect(motivoOffline({ username: 'a', onu: onuOff, coletor: { ...coletorOff, causa: 'LOS' } })?.tipo).toBe('sinal')
    expect(motivoOffline({ username: 'a', onu: { state: 'Down', last_down_reason: 'OMCC problem' } })?.tipo).toBe('omcc')
    expect(motivoOffline({ username: 'a', onu: onuOff, coletor: coletorOff })?.tipo).toBe('outro')
  })
  it('Coletor vale sobre o Controllr: Online no Controllr e offline no Coletor', () => {
    const m = motivoOffline({ username: 'a', onu: { state: 'Online' }, coletor: { ...coletorOff, causa: 'dying-gasp', em: '2026-12-09 09:24:20' } })
    expect(m?.tipo).toBe('energia')
    expect(m?.desde).toBe('2026-12-09 09:24:20')
  })
  it('ONU online sem PPPoE; sinal crítico muda o texto', () => {
    expect(motivoOffline({ username: 'a', onu: { state: 'Online', rx: -19 }, coletor: { online: true } })?.titulo).toBe('ONU online, sem PPPoE')
    expect(motivoOffline({ username: 'a', onu: { state: 'Online', rx: -28 } })?.titulo).toBe('ONU online, sinal crítico')
  })
  it('várias quedas na PON = queda geral só se esta ONU caiu há pouco', () => {
    const agora = new Date(2026, 11, 15, 10, 0).getTime()
    const d = (em: string) => ({ username: 'a', onu: onuOff, coletor: { online: false, causa: 'dying-gasp', em, pon: { caidas15min: 5 } } })
    expect(motivoOffline(d('2026-12-15 09:50:00'), agora)?.tipo).toBe('pon')
    expect(motivoOffline(d('2026-12-01 09:50:00'), agora)?.tipo).toBe('energia')
  })
})
