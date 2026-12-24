import { describe, expect, it } from 'vitest'
import { diagnosticar, onuSemLink } from './diagnostico'

const base = { contratoStatus: 1, cpeStatus: 1 }

describe('diagnosticar', () => {
  it('contrato bloqueado vem antes de tudo', () => {
    expect(diagnosticar({ ...base, contratoStatus: 4, sessaoOnline: true }).atalho).toBe('financeiro')
  })
  it('conexão desabilitada', () => {
    expect(diagnosticar({ ...base, cpeStatus: 0, sessaoOnline: false }).titulo).toMatch(/desabilitada/)
  })
  it('sem resposta da sessão ainda: verificando', () => {
    expect(diagnosticar({ ...base, sessaoOnline: null }).gravidade).toBe('verificando')
  })
  it('online e sinal bom: ok, olhar o Wi-Fi', () => {
    const d = diagnosticar({ ...base, sessaoOnline: true, onu: { state: 'Online', rx: -19 } })
    expect(d.gravidade).toBe('ok')
    expect(d.atalho).toBe('roteador')
  })
  it('online mas caindo por perda de link', () => {
    const d = diagnosticar({
      ...base,
      sessaoOnline: true,
      onu: { rx: -20 },
      quedas: { total: 5, perdaDeLink: 3, nivel: 'atencao' },
    })
    expect(d.titulo).toBe('Online, com 5 quedas em 7 dias, 3 por perda de link')
  })
  it('sem PPPoE e ONU em LOS: fibra/energia', () => {
    const d = diagnosticar({ ...base, sessaoOnline: false, onu: { state: 'LOS', rx: null } })
    expect(d.titulo).toMatch(/ONU sem link/)
    expect(d.atalho).toBe('cto')
  })
  it('ONU sem link e várias da PON caindo juntas: queda geral, avisar o escritório', () => {
    const pon = { porta: 3, total: 14, online: 5, caidas15min: 9 }
    const d = diagnosticar({ ...base, sessaoOnline: false, onu: { state: 'Offline', rx: null }, pon })
    expect(d.titulo).toMatch(/Queda geral na PON/)
    expect(d.passo).toMatch(/^9 ONUs da mesma PON caíram nos últimos 15 minutos \(5 de 14 online\)/)
    expect(d.atalho).toBe('escritorio')
    expect(d.pon).toEqual(pon)
  })
  it('só esta ONU caiu (PON normal ou sem Coletor): diagnóstico de sempre', () => {
    const onu = { state: 'Offline', rx: null }
    const normal = { total: 14, online: 13, caidas15min: 1 }
    expect(diagnosticar({ ...base, sessaoOnline: false, onu, pon: normal }).titulo).toMatch(/ONU sem link/)
    expect(diagnosticar({ ...base, sessaoOnline: false, onu, pon: null }).titulo).toMatch(/ONU sem link/)
  })
  it('sem PPPoE, ONU com sinal bom: roteador/PPPoE', () => {
    const d = diagnosticar({ ...base, sessaoOnline: false, onu: { state: 'Working', rx: -20 } })
    expect(d.titulo).toBe('ONU com sinal, mas sem PPPoE')
  })
  it('ONU Down com dying gasp: sem energia', () => {
    const d = diagnosticar({ ...base, sessaoOnline: false, onu: { state: 'Down', ultimaQuedaMotivo: 'Dying gasp' } })
    expect(d.titulo).toBe('ONU sem energia (DGI)')
  })
  it('ONU Offline com OMCC problem: falha de gerência', () => {
    const d = diagnosticar({ ...base, sessaoOnline: false, onu: { state: 'Offline', ultimaQuedaMotivo: 'OMCC problem' } })
    expect(d.titulo).toBe('ONU com falha de gerência (OMCC)')
  })
  it('sem PPPoE e sem ONU vinculada', () => {
    expect(diagnosticar({ ...base, sessaoOnline: false, onu: null }).titulo).toMatch(/sem ONU vinculada/)
  })
  it('consulta que falhou não vira "sem ONU", "sinal bom" nem espera sem fim', () => {
    expect(diagnosticar({ ...base, sessaoOnline: false, onu: null, falhaOnu: true }).titulo).toMatch(/ONU não consultada/)
    expect(diagnosticar({ ...base, sessaoOnline: true, onu: null, falhaOnu: true }).titulo).toMatch(/sinal não consultado/)
    expect(diagnosticar({ ...base, sessaoOnline: null, falhaSessao: true }).gravidade).toBe('atencao')
  })
})

describe('onuSemLink', () => {
  it.each(['LOS', 'Offline', 'DyingGasp', 'Power Off', 'link down'])('%s = sem link', (s) => {
    expect(onuSemLink(s)).toBe(true)
  })
  it.each(['Online', 'Working', 'Up', null])('%s = com link', (s) => {
    expect(onuSemLink(s)).toBe(false)
  })
})
