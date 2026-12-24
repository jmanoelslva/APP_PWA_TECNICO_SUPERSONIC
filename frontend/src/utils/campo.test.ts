import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RegistroOs, Vizinho } from '../api/campo'
import { ApiError, type CpeDto, type ItemProjetoDto, type OrdemServicoDto } from '../api/client'
import * as cliente from '../api/client'
import { ctosDepoisDoPonto } from './cabosRede'
import { duracaoCurta, mesExtenso } from './campoTexto'
import { conexoesEmUso, mensagemAfetados } from './clientesAfetados'
import { apagarCopiaOs, copiaDasOs } from './copiaOs'
import type { ItemFechamento } from './fechamentoOs'
import { definirDonoEtapas, enfileirarEtapa, etapasNaFila, processarEtapas } from './filaEtapas'
import { esperadoNaPorta, lerDbm, portasRuins } from './potenciaPorta'
import { avisoReincidente, CAUSAS, faltaNoRoteiro, montarRoteiro, mudarQuantidade, pedeCausa, REGISTRO_VAZIO, semFotosExcluidas, SOLUCOES, textoFinalizacao, tipoServico, usaMaterial } from './registroOs'
import { equipamentosDoContrato, mesmoItem, peloCodigo } from './recolhidos'
import { linkRotaDoDia, melhorOrdem, mover, paradasDoDia, trechosDaRota } from './rotaDia'
import { lerVizinhos } from './vizinhos'

const item = (nome: string, pasta: string, ...coords: [number, number][]): ItemProjetoDto => ({
  tipo: coords.length > 1 ? 'linha' : 'ponto', nome, pasta, cor: null, coords,
})

describe('CTOs depois do rompimento', () => {
  // Desenhado do fim para o splitter: o lado vem do caminho da fibra, não do desenho.
  const tronco = item('X-H01-12FO-500M', 'DERIVACAO', [0.004, 0], [0, 0])
  const lateral = item('X-H01-06FO-200M', 'DERIVACAO', [0.002, 0], [0.002, 0.002])
  const itens = [
    item('X-SPL-H01', 'SPLITTER_1_NIVEL', [0, 0]), tronco, lateral,
    item('X-CTO-1.1', 'CTO', [0.001, 0]), item('X-CTO-1.2', 'CTO', [0.003, 0]),
    item('X-CTO-1.3', 'CTO', [0.004, 0]), item('X-CTO-1.4', 'CTO', [0.002, 0.002]),
  ]
  it('corta só o que vem depois do ponto', () => {
    expect(ctosDepoisDoPonto(tronco, { lat: 0.0025, lng: 0 }, itens)).toEqual(['X-CTO-1.2', 'X-CTO-1.3'])
    expect(ctosDepoisDoPonto(tronco, { lat: 0.0005, lng: 0 }, itens)).toHaveLength(4)
    expect(ctosDepoisDoPonto(lateral, { lat: 0.002, lng: 0.001 }, itens)).toEqual(['X-CTO-1.4'])
  })
  it('conta só conexão em uso e lista quem está offline', () => {
    const c = (pk: number, extra: Partial<CpeDto>) => ({ pk, status: 1, contract_status: 1, client_complete_name: `C${pk}`, ...extra }) as CpeDto
    const usadas = conexoesEmUso([c(1, { dp_port: 2 }), c(2, { status: 0 }), c(3, { contract_status: 0 }), c(4, { dp_port: 1, sessions: 1 })])
    expect(usadas.map((x) => x.pk)).toEqual([4, 1])
    expect(mensagemAfetados('CABO', [{ cto: 'X-CTO-1.2', clientes: usadas }])).toBe('Clientes afetados\nRompimento em CABO\n\nX-CTO-1.2: 1 offline\n- C1')
  })
})

describe('vizinhos', () => {
  const v = (cpe_pk: number, online: boolean, porta: number | null = null): Vizinho => ({ cpe_pk, online, porta, cliente: null, rx: null })
  it('separa defeito do cliente e da CTO', () => {
    expect(lerVizinhos([v(1, false, 4), v(2, true)], 1)?.texto).toBe('A CTO está normal. Verificar o drop e a porta 4.')
    expect(lerVizinhos([v(1, false), v(2, false)], 1)).toMatchObject({ soEste: false, titulo: 'Todos os clientes da CTO estão offline' })
    expect(lerVizinhos([v(1, false), v(2, false), v(3, true)], 1)?.titulo).toBe('2 de 3 clientes da CTO estão offline')
    expect(lerVizinhos([v(1, true), v(2, false)], 1)).toBeNull()
    expect(lerVizinhos([v(1, false)], 1)).toBeNull()
  })
})

describe('registro da OS', () => {
  it('reconhece o serviço', () => {
    expect(['Instalação', 'Instalação Rádio', 'Troca de equipamento', 'Desinstalação', 'Viabilidade', 'Sem conexão', null].map(tipoServico))
      .toEqual(['instalacao', 'radio', 'troca', 'retirada', 'viabilidade', 'suporte', 'suporte'])
    expect(pedeCausa('Instalação')).toBe(false)
    expect(pedeCausa('Lentidão')).toBe(true)
    expect(CAUSAS.every((c) => SOLUCOES[c].length > 0)).toBe(true)
  })

  const conferidos = (cto: ItemFechamento['situacao'], onu: ItemFechamento['situacao']): ItemFechamento[] => [
    { chave: 'cto', rotulo: '', situacao: cto, detalhe: 'x' },
    { chave: 'onu', rotulo: '', situacao: onu, detalhe: 'x' },
    { chave: 'endereco', rotulo: '', situacao: 'ok', detalhe: 'x' },
  ]
  const feitos = Object.fromEntries(['foto_cto', 'foto_onu', 'wifi', 'foto_velocidade'].map((k) => [k, { em: '2026-12-24 10:22:00' }]))
  it('instalação só finaliza com o roteiro completo; consulta que falhou não impede', () => {
    expect(faltaNoRoteiro(montarRoteiro('Instalação', {}, conferidos('ok', 'ok'), -20)).map((i) => i.chave)).toEqual(['foto_cto', 'foto_onu', 'wifi', 'foto_velocidade'])
    expect(faltaNoRoteiro(montarRoteiro('Instalação', feitos, conferidos('pendente', 'falha'), null)).map((i) => i.chave)).toEqual(['cto'])
    expect(faltaNoRoteiro(montarRoteiro('Instalação', feitos, conferidos('ok', 'ok'), null))).toEqual([])
    expect(faltaNoRoteiro(montarRoteiro('Desinstalação', {}, [], null))).toEqual([])
    expect(montarRoteiro('Sem conexão', {}, [], null)).toBeNull()
  })

  it('foto excluída do chamado sai do roteiro', () => {
    const anexo = (pk: number, nome = `${pk}.jpg`, quando = '2026-12-24 10:30:00') => ({ pk, nome, quando, login: 'ana', excluivel: true })
    const passos = { antigo: { em: '2026-12-24 10:00:00' }, foto_onu: { em: '2026-12-24 10:22:00', anexo: 7 }, foto_cto: { em: '2026-12-24 10:22:00' } }
    const ficam = (anexos: ReturnType<typeof anexo>[], aguardando = 0) => Object.keys(semFotosExcluidas(passos, anexos, aguardando))
    expect(ficam([anexo(7), anexo(8)])).toEqual(['antigo', 'foto_onu', 'foto_cto'])
    expect(ficam([anexo(8)])).toEqual(['antigo', 'foto_cto'])
    expect(ficam([anexo(7)])).toEqual(['antigo', 'foto_onu'])
    expect(ficam([anexo(8, 'a.pdf'), anexo(9, 'b.jpg', '2026-12-01 10:00:00')])).toEqual(['antigo'])
    expect(ficam([], 1)).toEqual(['antigo', 'foto_cto'])
  })

  it('material só em suporte, instalação e troca', () => {
    expect(['Sem conexão', 'Instalação', 'Troca de equipamento', 'Desinstalação Equipamento', 'Recolhimento', 'Viabilidade'].map(usaMaterial))
      .toEqual([true, true, true, false, false, false])
  })

  it('equipamentos recolhidos: do contrato, pelo código e no texto', () => {
    const lista = equipamentosDoContrato([
      { equipment_name: 'Huawei AX3000', equipment_mac: 'C4:D7:38:DE:EA:CB', contract_item_rent: true },
      { contract_item_description: 'ONU' },
    ])
    expect(lista.map((e) => e.detalhe)).toEqual(['MAC C4:D7:38:DE:EA:CB · Comodato', ''])
    expect(peloCodigo(lista, 'c4d738deeacb')?.item.nome).toBe('Huawei AX3000')
    expect(peloCodigo(lista, '-')).toBeUndefined()
    expect(mesmoItem(lista[0].item, lista[1].item)).toBe(false)
    const registro = { ...REGISTRO_VAZIO, material: lista.map((e) => e.item) }
    expect(textoFinalizacao('Retirado.', registro, false, true)).toBe('Retirado.\nRecolhido: Huawei AX3000 (C4:D7:38:DE:EA:CB), ONU.')
    expect(textoFinalizacao('Ok', REGISTRO_VAZIO, false, true)).toBe('Ok')
  })

  it('monta o texto com causa, solução e material', () => {
    let material = mudarQuantidade([], 'Cabo drop', 'm', 10)
    material = mudarQuantidade(material, 'Cabo drop', 'm', 10)
    material = mudarQuantidade(material, 'ONU', '', 1)
    const registro: RegistroOs = { ...REGISTRO_VAZIO, causa: 'Conector', solucao: 'Conector refeito', material }
    expect(textoFinalizacao(' Refeito na CTO. ', registro, true)).toBe('Causa: Conector. Solução: Conector refeito.\nRefeito na CTO.\nMaterial: 20 m Cabo drop, 1 ONU.')
    expect(textoFinalizacao('Ok', { ...registro, material: [] }, false)).toBe('Ok')
    expect(mudarQuantidade(material, 'ONU', '', -1)).toHaveLength(1)
  })

  it('avisa o reincidente com o que verificar', () => {
    const o = (causa: string | null) => ({ op_pk: 1, ticket_pk: 1, servico: null, quando: '', tecnico: null, causa, solucao: null, texto: null, sinal_onu: null })
    expect(avisoReincidente([o('Conector'), o('Conector')], 2)).toEqual({ titulo: '3ª OS em 60 dias', texto: 'Causa das anteriores: Conector. Verificar o drop inteiro.' })
    expect(avisoReincidente([o('Conector'), o(null)], 2)?.texto).toBe('Verificar as OS anteriores antes de repetir a solução.')
    expect(avisoReincidente([o('ONU')], 0)).toBeNull()
  })
})

describe('rota do dia', () => {
  const os = (pk: number, sched: string, lat?: string) => ({ op_pk: pk, op_date_sched: sched, address_latitude: lat, address_longitude: lat && '-36' }) as unknown as OrdemServicoDto
  it('mantém a ordem dos horários e encaixa as outras no menor desvio', () => {
    const { paradas, semLocal } = paradasDoDia([
      os(1, '2026-12-24 14:00:00', '-9.10'), os(2, '2026-12-24 08:00:00', '-9.50'), os(3, '2026-12-24 00:00:00', '-9.30'), os(4, '2026-12-24 00:00:00'),
    ])
    expect(semLocal.map((o) => o.op_pk)).toEqual([4])
    const origem = { lat: -9.6, lng: -36 }
    const ordem = melhorOrdem(paradas, origem)
    expect(ordem.map((p) => p.os.op_pk)).toEqual([2, 3, 1])
    expect(ordem.map((p) => p.hora)).toEqual(['08:00', null, '14:00'])
    expect(trechosDaRota(ordem, null)[0]).toBeNull()
    expect(trechosDaRota(ordem, origem)[0]).toBeGreaterThan(10_000)
    expect(linkRotaDoDia(ordem)).toContain('destination=-9.1%2C-36&waypoints=-9.5%2C-36%7C-9.3%2C-36')
  })
  it('sem horário nenhum, começa pela mais perto', () => {
    const { paradas } = paradasDoDia([os(1, '2026-12-24 00:00:00', '-9.1'), os(2, '2026-12-24 00:00:00', '-9.4')])
    expect(melhorOrdem(paradas, { lat: -9.5, lng: -36 }).map((p) => p.os.op_pk)).toEqual([2, 1])
    expect(linkRotaDoDia([])).toBeNull()
    expect(mover([1, 2, 3], 2, 0)).toEqual([3, 1, 2])
    expect(mover([1, 2], 0, -1)).toEqual([1, 2])
  })
})

describe('potência por porta', () => {
  const m = (porta: number, dbm: number) => ({ porta, dbm, tecnico: '', em: '' })
  it('lê a medida digitada', () => {
    expect(['−18,7', '18.72', '', 'abc', '-80'].map(lerDbm)).toEqual([-18.7, -18.7, null, null, null])
  })
  it('compara com o esperado ou com as outras portas', () => {
    expect(portasRuins([m(1, -18.5), m(7, -24.3)], -18.6)).toEqual([{ porta: 7, db: expect.closeTo(5.7), de: 'esperado' }])
    expect(portasRuins([m(1, -18.5), m(2, -18.6), m(7, -24.3)], -21.6)).toEqual([{ porta: 7, db: expect.closeTo(5.8), de: 'outras' }])
    expect(portasRuins([m(1, -18), m(2, -18.5), m(3, -25)], null).map((p) => p.porta)).toEqual([3])
    expect(portasRuins([m(1, -18), m(2, -25)], null)).toEqual([])
    expect(esperadoNaPorta({ potenciaOlt: 5, splitter1: '1:8', splitter2: null, distanciaKm: 2, lido: null })).toBeNull()
    expect(esperadoNaPorta({ potenciaOlt: 5, splitter1: '1:8', splitter2: '1:16', distanciaKm: 2, lido: null })).toBeLessThan(-15)
  })
})

it('escreve durações e meses', () => {
  expect([20, 2700, 7800, 200_000].map(duracaoCurta)).toEqual(['1 min', '45 min', '2h10', '2 dias'])
  expect(mesExtenso('2025-11-03', new Date(2026, 0, 5))).toBe('Novembro de 2025')
})

describe('OS sem internet', () => {
  const memoria = new Map<string, string>()
  beforeEach(() => {
    memoria.clear()
    vi.stubGlobal('localStorage', { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => memoria.set(k, v), removeItem: (k: string) => memoria.delete(k) })
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('navigator', { onLine: false })
  })
  afterEach(() => {
    definirDonoEtapas(null)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('cópia vence em 2 dias e some ao sair', () => {
    const copia = JSON.stringify({ em: 1000, dono: 'ana', ordens: [], detalhes: {} })
    memoria.set('supersonic-os-copia', copia)
    expect(copiaDasOs(2000)?.dono).toBe('ana')
    apagarCopiaOs()
    expect(copiaDasOs(2000)).toBeNull()
    memoria.set('supersonic-os-copia', copia)
    expect(copiaDasOs(1000 + 3 * 86_400_000)).toBeNull()
  })

  const etapa = (nome: 'iniciar' | 'finalizar', osPk = 10) => enfileirarEtapa({ dono: 'Ana', ticketPk: 1, osPk, etapa: nome, cliente: 'X', parametros: { opDesc: nome } })
  function servidor(os: Partial<OrdemServicoDto>, eventos: object[] = []) {
    vi.spyOn(cliente, 'listarOrdensServico').mockResolvedValue({ results: [{ op_pk: 10, ...os }] } as never)
    vi.spyOn(cliente, 'listarMensagensTicket').mockResolvedValue({ results: eventos } as never)
  }

  it('só mostra as do dono e repetir a etapa substitui a anterior', () => {
    etapa('iniciar')
    etapa('iniciar')
    expect(etapasNaFila('ana')).toHaveLength(1)
    expect(etapasNaFila('beto')).toHaveLength(0)
  })

  it('não repete etapa já feita nem escreve em OS fechada', async () => {
    etapa('iniciar')
    definirDonoEtapas('ana')
    servidor({}, [{ op_pk: 5, op_os_pk: 10, op_type: 4, op_date_start: '2026-12-24 08:00:00' }])
    await processarEtapas()
    expect(etapasNaFila('ana')).toHaveLength(0)
    etapa('finalizar')
    servidor({ op_date_close: '2026-12-24 09:00:00' })
    await processarEtapas()
    expect(etapasNaFila('ana')).toHaveLength(0)
  })

  it('sem servidor a etapa continua na fila; recusa fica visível', async () => {
    etapa('iniciar')
    definirDonoEtapas('ana')
    vi.spyOn(cliente, 'listarOrdensServico').mockRejectedValue(new TypeError('rede'))
    vi.spyOn(cliente, 'listarMensagensTicket').mockRejectedValue(new TypeError('rede'))
    await processarEtapas()
    expect(etapasNaFila('ana')[0].recusa).toBeUndefined()
    vi.spyOn(cliente, 'listarOrdensServico').mockRejectedValue(new ApiError('Sem permissão', 403))
    await processarEtapas()
    expect(etapasNaFila('ana')[0].recusa).toBe('Sem permissão')
  })
})
