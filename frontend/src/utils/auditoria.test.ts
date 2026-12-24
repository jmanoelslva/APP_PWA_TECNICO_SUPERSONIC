import { describe, expect, it } from 'vitest'
import type { EventoAuditoria } from '../api/client'
import { agruparPorChamado, agruparPorDia, detalhes, formatarDuracao, mudancas, rotuloTentativa, segundosEntre, textoDistancia, tituloDia } from './auditoria'

const AGORA = new Date(2026, 9, 5, 9, 30) // segunda, 05/10/2026

function ev(quando: string): EventoAuditoria {
  return { quando, tecnico: 'joao', ip: '200.1.1.1', acao: 'onu.reiniciar', alvo: {} }
}

// Rótulo e valor; o filtro do toque tem teste próprio.
const semFiltro = (itens: { rotulo: string; valor: string }[]) => itens.map(({ rotulo, valor }) => ({ rotulo, valor }))

describe('mudancas', () => {
  it('nome da ONU: antes → depois', () => {
    expect(mudancas({ nome_anterior: 'CASA', onu_name: 'MARIA' })).toEqual([{ rotulo: 'Nome', antes: 'CASA', depois: 'MARIA' }])
  })

  it('Wi-Fi: tipo pelo nome, só quando mudou, e senha sem valor', () => {
    expect(mudancas({ wifi_tipo_anterior: 0, wifi_tipo: 2, senha_wifi_alterada: true })).toEqual([
      { rotulo: 'Criptografia', antes: 'Nenhum', depois: 'WPA' },
      { rotulo: 'Senha do Wi-Fi', depois: 'alterada', nota: 'o valor não é gravado' },
    ])
    expect(mudancas({ wifi_tipo_anterior: 2, wifi_tipo: 2, senha_wifi_alterada: false })).toEqual([
      { rotulo: 'Senha do Wi-Fi', depois: 'mantida', nota: undefined },
    ])
  })

  it('Wi-Fi: senha anterior → nova quando gravada', () => {
    expect(mudancas({ wifi_tipo_anterior: 2, wifi_tipo: 2, senha_wifi_alterada: true, senha_wifi_anterior: 'velha1', wifi_senha: 'nova12345' })).toEqual([
      { rotulo: 'Senha do Wi-Fi', antes: 'velha1', depois: 'nova12345' },
    ])
  })

  it('acesso ao roteador: login e porta; registro antigo só com o valor novo', () => {
    expect(mudancas({ login_anterior: 'admin', cpe_access_login: 'admin2', porta_anterior: 80, cpe_access_port: 80 })).toEqual([
      { rotulo: 'Login', antes: 'admin', depois: 'admin2' },
    ])
    expect(mudancas({ cpe_access_login: 'admin', cpe_access_port: 8080 })).toEqual([
      { rotulo: 'Login', antes: undefined, depois: 'admin' },
      { rotulo: 'Porta', antes: undefined, depois: '8080' },
    ])
  })

  it('senha de acesso: valor anterior → novo; registro antigo só "alterada"', () => {
    expect(
      mudancas({ senha_acesso_alterada: true, senha_acesso_anterior: 'antiga9', cpe_access_password: 'nova123' }),
    ).toEqual([{ rotulo: 'Senha de acesso', antes: 'antiga9', depois: 'nova123' }])
    expect(mudancas({ senha_acesso_alterada: false, senha_acesso_anterior: 'x', cpe_access_password: 'x' })).toEqual([])
    expect(mudancas({ senha_acesso_alterada: true })).toEqual([
      { rotulo: 'Senha de acesso', depois: 'alterada', nota: 'o valor não é gravado' },
    ])
  })
})

describe('associação de ONU', () => {
  const alvo = {
    onu_pk: 77, olt_pk: 1, olt_nome: 'OLT-CENTRO', porta: 2, onu_id: 3, serial: 'ZTEG1', cpe_pk: 20,
    cliente: 'Maria da Silva', pppoe: 'maria.silva', cliente_anterior: 'José Souza', pppoe_anterior: 'jose.souza',
  }

  it('cliente e PPPoE viram antes → depois, não detalhe', () => {
    expect(mudancas(alvo, 'onu.associar_cliente')).toEqual([
      { rotulo: 'Cliente', antes: 'José Souza', depois: 'Maria da Silva' },
      { rotulo: 'PPPoE', antes: 'jose.souza', depois: 'maria.silva' },
    ])
    expect(detalhes(alvo, 'onu.associar_cliente').map((d) => d.rotulo)).toEqual(['OLT', 'ONU', 'Serial'])
  })

  it('ONU nova, sem cliente antes: só o novo', () => {
    expect(mudancas({ cliente: 'Maria', pppoe: 'maria' }, 'onu.associar_cliente')).toEqual([
      { rotulo: 'Cliente', antes: undefined, depois: 'Maria' },
      { rotulo: 'PPPoE', antes: undefined, depois: 'maria' },
    ])
  })
})

describe('detalhes', () => {
  it('ONU: OLT, PON e número, serial', () => {
    expect(semFiltro(detalhes({ onu_pk: 55, olt_pk: 3, olt_nome: 'OLT-FLX', porta: 2, onu_id: 12, serial: 'ZTEG1' }))).toEqual([
      { rotulo: 'OLT', valor: 'OLT-FLX' },
      { rotulo: 'ONU', valor: 'PON 2 · nº 12' },
      { rotulo: 'Serial', valor: 'ZTEG1' },
    ])
  })

  it('conexão: cliente e PPPoE; registro antigo cai para o número interno', () => {
    expect(semFiltro(detalhes({ cpe_pk: 9, cliente: 'Maria', pppoe: 'maria.silva' }))).toEqual([
      { rotulo: 'Cliente', valor: 'Maria' },
      { rotulo: 'PPPoE', valor: 'maria.silva' },
    ])
    expect(detalhes({ cpe_pk: 9 })).toEqual([{ rotulo: 'Conexão', valor: '9', link: '/conexao?cpe_pk=9' }])
  })

  it('toque abre cliente, OS, ONU e conexão; CTO e cliente sem número só filtram', () => {
    const links = Object.fromEntries(
      detalhes({ ticket_pk: 7, client_pk: 5, cliente: 'Maria', cpe_pk: 9, pppoe: 'maria', serial: 'ZTE 1', cto: 'CTO-1' }).map((d) => [d.rotulo, d.link]),
    )
    expect(links).toEqual({ CTO: undefined, Serial: '/onu?serial=ZTE%201', Chamado: '/os/7', Cliente: '/clientes/5', PPPoE: '/conexao?cpe_pk=9' })
    expect(detalhes({ cliente: 'Maria', pppoe: 'maria' }).map((d) => d.link)).toEqual([undefined, '/conexao?username=maria'])
  })
})

describe('firmware', () => {
  it('ação em pasta mostra "Pasta"; em arquivo, "Arquivo"', () => {
    for (const acao of ['firmware.pasta', 'firmware.pasta_renomear', 'firmware.pasta_excluir']) {
      expect(detalhes({ arquivo: 'ZTE' }, acao)).toEqual([{ rotulo: 'Pasta', valor: 'ZTE' }])
    }
    expect(detalhes({ arquivo: 'ZTE/f.bin' }, 'firmware.excluir')).toEqual([{ rotulo: 'Arquivo', valor: 'ZTE/f.bin' }])
  })
})

describe('dias', () => {
  it('títulos de hoje, ontem e outros dias', () => {
    expect(tituloDia('2026-10-05', AGORA)).toBe('Hoje · segunda, 05/10')
    expect(tituloDia('2026-10-04', AGORA)).toBe('Ontem · domingo, 04/10')
    expect(tituloDia('2026-10-02', AGORA)).toBe('Sexta, 02/10/2026')
  })

  it('agrupa mantendo a ordem do mais novo para o mais antigo', () => {
    const grupos = agruparPorDia([ev('2026-10-05 14:00:00'), ev('2026-10-05 09:00:00'), ev('2026-10-03 10:00:00')], AGORA)
    expect(grupos.map((g) => [g.dia, g.eventos.length])).toEqual([
      ['2026-10-05', 2],
      ['2026-10-03', 1],
    ])
  })
})

describe('endereço, telefone e OS', () => {
  it('lista de alterações pronta do backend vira antes → depois', () => {
    const alvo = {
      cliente: 'Maria', endereco: 'Rua B, 12 - Centro',
      alteracoes: [{ rotulo: 'Logradouro', antes: 'Rua A', depois: 'Rua B' }, { rotulo: 'Localização', depois: '-5, -42' }],
    }
    expect(mudancas(alvo, 'endereco.editar')).toEqual([
      { rotulo: 'Logradouro', antes: 'Rua A', depois: 'Rua B' },
      { rotulo: 'Localização', antes: undefined, depois: '-5, -42' },
    ])
    expect(semFiltro(detalhes(alvo, 'endereco.editar'))).toEqual([
      { rotulo: 'Endereço', valor: 'Rua B, 12 - Centro' },
      { rotulo: 'Cliente', valor: 'Maria' },
    ])
  })

  it('telefone e OS nos detalhes; lista malformada é ignorada', () => {
    expect(detalhes({ telefone: 'Casa: 8632220000' })).toEqual([{ rotulo: 'Telefone', valor: 'Casa: 8632220000' }])
    expect(semFiltro(detalhes({ ticket_pk: 300, op_os_pk: 31, motivo: 'Cliente desistiu' }))).toEqual([
      { rotulo: 'Chamado', valor: '#300' },
      { rotulo: 'Motivo', valor: 'Cliente desistiu' },
    ])
    expect(mudancas({ alteracoes: 'x' })).toEqual([])
    expect(mudancas({ alteracoes: [null, { rotulo: 'X' }] })).toEqual([])
  })
})

describe('template da ONU', () => {
  it('antes → depois', () => {
    expect(mudancas({ template: 'ZTE-C610-02', template_anterior: 'ZTE-C610-01' }, 'onu.template')).toEqual([
      { rotulo: 'Template', antes: 'ZTE-C610-01', depois: 'ZTE-C610-02' },
    ])
  })
})

describe('ONU registrada na OLT pelo app', () => {
  const alvo = { olt_pk: 1, olt_nome: 'OLT_C610-01', slot: 3, porta: 5, serial: 'ZTEG1', onu_name: 'ONU_ZTEG1', modelo: 'ZTE-F601' }

  it('mostra OLT, PON, serial e modelo; o nome é a mudança', () => {
    expect(semFiltro(detalhes(alvo, 'onu.provisionar'))).toEqual([
      { rotulo: 'OLT', valor: 'OLT_C610-01' },
      { rotulo: 'ONU', valor: 'PON 3/5' },
      { rotulo: 'Serial', valor: 'ZTEG1' },
      { rotulo: 'Modelo', valor: 'ZTE-F601' },
    ])
    expect(mudancas(alvo, 'onu.provisionar')).toEqual([{ rotulo: 'Nome', antes: undefined, depois: 'ONU_ZTEG1' }])
  })
})

describe('rodada de detalhes da auditoria', () => {
  it('toque filtra por chamado, cliente, serial e PPPoE', () => {
    const filtros = detalhes({ ticket_pk: 8283, cliente: 'João', serial: 'VSOL1', pppoe: 'joao' }).flatMap((d) => (d.filtro ? [d.filtro] : []))
    expect(filtros).toEqual([
      { campo: 'serial', valor: 'VSOL1' },
      { campo: 'ticket_pk', valor: '8283' },
      { campo: 'cliente', valor: 'João' },
      { campo: 'pppoe', valor: 'joao' },
    ])
  })

  it('finalização: serviço, tempos, conexão e pendências; sinal com vírgula', () => {
    const alvo = { servico: 'Instalação Fibra', sinal_onu: -21.5, conexao_online: false, deslocamento_s: 1200, duracao_s: 4320, pendencias: ['Sinal: sem leitura'] }
    const itens = detalhes(alvo, 'os.finalizar')
    const valor = (r: string) => itens.find((d) => d.rotulo === r)
    expect(valor('Serviço')?.valor).toBe('Instalação Fibra')
    expect(valor('Sinal na ONU')?.valor).toBe('−21,5 dBm')
    expect(valor('Conexão ao finalizar')).toMatchObject({ valor: 'Offline', alerta: true })
    expect(valor('Deslocamento')?.valor).toBe('20 min')
    expect(valor('Duração do serviço')?.valor).toBe('1 h 12 min')
    expect(valor('Pendências ao finalizar')?.valor).toBe('Sinal: sem leitura')
  })

  it('ação recusada mostra o que foi tentado', () => {
    expect(rotuloTentativa('os/8283/finalizar')).toBe('Finalizar OS')
    expect(rotuloTentativa('desconhecida/x')).toBe('desconhecida/x')
    expect(detalhes({ rota: 'onu/5/remover', erro: 'ONU offline', ticket_pk: undefined }, 'falha').slice(0, 2)).toEqual([
      { rotulo: 'Tentou', valor: 'Remover ONU' },
      { rotulo: 'Resposta', valor: 'ONU offline', alerta: true },
    ])
  })

  it('distância e duração', () => {
    expect(textoDistancia(40)).toBe('a 40 m do cliente')
    expect(textoDistancia(3240)).toBe('a 3,2 km do cliente')
    expect(formatarDuracao(40)).toBe('40 s')
    expect(formatarDuracao(7200)).toBe('2 h')
  })

  it('agrupa as etapas do mesmo chamado na posição da mais recente, em ordem de hora', () => {
    const ev = (quando: string, acao: string, ticket?: number) => ({ quando, tecnico: 'j', ip: '1', acao, alvo: ticket ? { ticket_pk: ticket } : {} })
    const itens = agruparPorChamado([
      ev('2026-12-16 17:03:00', 'os.finalizar', 1),
      ev('2026-12-16 17:02:00', 'endereco.editar'),
      ev('2026-12-16 17:00:00', 'os.iniciar', 1),
      ev('2026-12-16 16:50:00', 'os.iniciar', 2),
    ])
    expect(itens.map((i) => i.tipo)).toEqual(['chamado', 'evento', 'evento'])
    const primeiro = itens[0]
    expect(primeiro.tipo === 'chamado' && primeiro.eventos.map((e) => e.acao)).toEqual(['os.iniciar', 'os.finalizar'])
    expect(segundosEntre('2026-12-16 17:00:00', '2026-12-16 17:45:30')).toBe(2730)
  })
})
