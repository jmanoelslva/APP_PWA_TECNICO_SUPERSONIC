import { describe, expect, it } from 'vitest'
import type { EstadoPermissoes, TecnicoPermissao } from '../api/client'
import { agruparAcoes, filtrarTecnicos, liberadas, quandoCurto } from './permissoes'

const tudo = { coletor: false, auditoria: false, onu_remover: true, onu_associar: true, onu_reiniciar: true, cto_cadastrar: true, cto_editar: true, cto_excluir: false, fin_ver: true, fin_liberar: true, os_desfazer: true, chamado_excluir: false, tela_offline: true, tela_mapa: true, tela_rede: false, tela_sinal: true, cabo_editar: false, ceo_editar: false, ficha_editar: true, preventiva_agendar: false, estoque_gerir: false, firmwares: true, firmware_enviar: false, firmware_excluir: false }
const tec = (usuario: string, nome: string | null, perfil: string | null): TecnicoPermissao => ({
  usuario, nome, perfil, admin: perfil === null, nunca_entrou: false, excecoes: {}, acoes: tudo,
})
const estado: EstadoPermissoes = {
  acoes: [
    { chave: 'coletor', nome: 'Coletor de OLTs', grupo: 'Acesso' },
    { chave: 'auditoria', nome: 'Auditoria', grupo: 'Acesso' },
    { chave: 'onu_remover', nome: 'Remover ONU', grupo: 'ONU' },
  ],
  perfis: [{ id: 'completo', nome: 'Completo', acoes: tudo, padrao: true }],
  usuarios: [tec('chefe', 'Chefe', null), tec('joao', 'João Campo', 'completo'), tec('maria', null, 'outro')],
  historico: [],
}

describe('permissoes', () => {
  it('agrupa ações na ordem do servidor', () => {
    expect(agruparAcoes(estado)).toEqual([
      { grupo: 'Acesso', acoes: ['coletor', 'auditoria'] },
      { grupo: 'ONU', acoes: ['onu_remover'] },
    ])
  })

  it('conta liberadas e filtra por busca e perfil', () => {
    expect(liberadas(estado.perfis[0])).toBe(13)
    expect(filtrarTecnicos(estado, 'joão', 'todos').map((t) => t.usuario)).toEqual(['joao'])
    expect(filtrarTecnicos(estado, '', 'completo').map((t) => t.usuario)).toEqual(['joao'])
    expect(filtrarTecnicos(estado, 'mar', 'todos').map((t) => t.usuario)).toEqual(['maria'])
  })

  it('data curta', () => {
    const hoje = new Date(2026, 10, 29, 20, 0)
    expect(quandoCurto('2026-11-29 17:42:10', hoje)).toEqual({ dia: 'Hoje', hora: '17:42' })
    expect(quandoCurto('2026-11-28 09:05:00', hoje)).toEqual({ dia: 'Ontem', hora: '09:05' })
    expect(quandoCurto('2026-11-02 08:00:00', hoje)).toEqual({ dia: '02/11', hora: '08:00' })
  })
})
