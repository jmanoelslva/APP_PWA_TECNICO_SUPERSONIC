import { describe, expect, it } from 'vitest'
import type { EstadoEnvio } from '../api/client'
import { erroNovaSenha, itensDoResumo, nomeDestino, proximoEnvio, resumoEnvio, situacaoDestino } from './backup'

const envio = (destinos: EstadoEnvio['destinos']): EstadoEnvio => ({
  ajustes: { servidor: { hora: 5 }, mega: { hora: 22, manter: 7 } },
  contas: { mega: 'a@b.c' },
  pedido: false,
  andamento: false,
  bytes: 1,
  destinos,
})

describe('backup', () => {
  const agora = new Date('2026-12-25T09:00:00')

  it('diz quando será o próximo envio', () => {
    expect(proximoEnvio(envio({ servidor: { agendado: '2026-12-25' } }), 'servidor', agora)).toBe('Amanhã, às 05:40')
    expect(proximoEnvio(envio({ servidor: { agendado: '2026-12-25', erro: 'x', tentativas: 1 } }), 'servidor', agora)).toBe('Em até 1 hora')
    expect(proximoEnvio(envio({}), 'mega', agora)).toBe('Hoje, às 22:40')
  })

  it('aponta falha e atraso por destino', () => {
    expect(nomeDestino('mega-2')).toBe('MEGA 2')
    expect(situacaoDestino(envio({ mega: { quando: '2026-12-24 22:40:00', copias: 3 } }), 'mega', agora)).toEqual({ texto: 'Último: 24/12/2026 22:40, 3 cópias', alerta: false })
    expect(situacaoDestino(envio({ mega: { quando: '2026-12-23 22:40:00' } }), 'mega', agora).alerta).toBe(true)
    expect(resumoEnvio(envio({ mega: { erro: 'Sem conexão.' } }), agora)).toEqual({ texto: '1 destino precisa de atenção.', alerta: true })
    expect(resumoEnvio({ ...envio({}), contas: {} }, agora).texto).toContain('Só neste servidor')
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
