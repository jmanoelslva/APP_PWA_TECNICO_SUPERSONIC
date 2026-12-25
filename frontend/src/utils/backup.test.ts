import { describe, expect, it } from 'vitest'
import { diasSemBackup, erroNovaSenha, itensDoResumo } from './backup'

describe('backup', () => {
  it('conta dias inteiros desde o último envio', () => {
    const agora = new Date('2026-12-25T09:00:00')
    expect(diasSemBackup('2026-12-25 05:00:00', agora)).toBe(0)
    expect(diasSemBackup('2026-12-23 05:00:00', agora)).toBe(2)
    expect(diasSemBackup(undefined, agora)).toBeNull()
  })

  it('valida a senha nova na ordem dos campos', () => {
    expect(erroNovaSenha('curta', 'curta', 'x', 10)).toContain('10')
    expect(erroNovaSenha('0123456789', '012345678', 'x', 10)).toContain('iguais')
    expect(erroNovaSenha('0123456789', '0123456789', '', 10)).toContain('Controllr')
    expect(erroNovaSenha('0123456789', '0123456789', 'x', 10)).toBeNull()
  })

  it('mostra o que há no arquivo', () => {
    const itens = itensDoResumo({ criado_em: '2026-12-25 05:00:00', versao: '1.51.0', tecnicos: 4, fotos: 12, projeto: true, meses_auditoria: 1 })
    expect(itens.map((i) => i.valor)).toEqual(['25/12/2026 05:00', '1.51.0', '4', '12', 'Incluído', '1 mês'])
  })
})
