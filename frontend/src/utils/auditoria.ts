import type { CampoFiltroAuditoria, EventoAuditoria } from '../api/client'
import { formatarDataHora, formatarDbm, OPCOES_CRIPTOGRAFIA_WIFI } from './formatacao'
import { formatarTamanho } from './firmwares'

/** Como cada evento aparece: o que mudou separado de onde. */

export type Alvo = Record<string, unknown>

export interface Mudanca {
  rotulo: string
  antes?: string
  depois: string
  // Texto miúdo ao lado (ex: senha, que nunca é gravada).
  nota?: string
}

export interface Detalhe {
  rotulo: string
  valor: string
  // Tocar no valor filtra a auditoria por ele.
  filtro?: { campo: CampoFiltroAuditoria; valor: string }
  // Tela do item (cliente, OS, ONU, conexão); tem prioridade sobre o filtro.
  link?: string
  // Valor que pede atenção (offline, pendências).
  alerta?: boolean
}

/** "45 min", "1 h 12 min", "40 s". */
export function formatarDuracao(segundos: number): string {
  if (segundos < 60) return `${Math.round(segundos)} s`
  const minutos = Math.round(segundos / 60)
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

/** "a 40 m do cliente", "a 3,2 km do cliente". */
export function textoDistancia(metros: number): string {
  if (metros < 1000) return `a ${Math.round(metros)} m do cliente`
  return `a ${(metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km do cliente`
}

// Acima disso o local aparece em destaque (audit.LONGE_DO_CLIENTE_M no backend).
export const LONGE_DO_CLIENTE_M = 500

// Ação recusada: rota → o que o técnico tentou.
const TENTATIVAS: [RegExp, string][] = [
  [/^mapa\/projeto$/, 'Atualizar o projeto da rede'],
  [/^mapa\/projeto\/controllr$/, 'Atualizar as CTOs do projeto'],
  [/^mapa\/projeto\/desfazer$/, 'Desfazer alteração do projeto'],
  [/^mapa\/ceo\/criar$/, 'Cadastrar CEO'],
  [/^mapa\/ceo\/editar$/, 'Editar CEO'],
  [/^mapa\/ceo\/excluir$/, 'Excluir CEO'],
  [/^os\/\d+\/responder$/, 'Responder OS'],
  [/^os\/\d+\/iniciar$/, 'Iniciar OS'],
  [/^os\/\d+\/finalizar$/, 'Finalizar OS'],
  [/^os\/\d+\/desfazer-resposta$/, 'Desfazer resposta da OS'],
  [/^os\/\d+\/desfazer-inicio$/, 'Desfazer início da OS'],
  [/^os\/\d+\/desfazer-finalizacao$/, 'Desfazer finalização da OS'],
  [/^onu\/\d+\/reiniciar$/, 'Reiniciar ONU'],
  [/^onu\/\d+\/remover$/, 'Remover ONU'],
  [/^onu\/\d+\/renomear$/, 'Renomear ONU'],
  [/^onu\/\d+\/associar-cliente$/, 'Associar ONU a cliente'],
  [/^onu\/provisionar$/, 'Registrar ONU na OLT'],
  [/^onu\/template$/, 'Trocar template da ONU'],
  [/^cpe\/\d+\/wifi$/, 'Alterar Wi-Fi'],
  [/^cpe\/\d+\/detalhes$/, 'Alterar dados da conexão'],
  [/^dp\/criar$/, 'Cadastrar CTO'],
  [/^dp\/\d+\/editar$/, 'Editar CTO'],
  [/^dp\/\d+\/excluir$/, 'Excluir CTO'],
  [/^enderecos\//, 'Editar endereço'],
  [/^telefones$/, 'Adicionar telefone'],
  [/^telefones\//, 'Editar telefone'],
  [/^financeiro\//, 'Liberar fatura'],
  [/^permissoes\//, 'Alterar permissões'],
  [/^backup\/importar$/, 'Importar backup'],
  [/^backup\/senha$/, 'Alterar senha de backup'],
  [/^backup\/gerar$/, 'Baixar backup'],
  [/^backup\/envio\/agora$/, 'Fazer backup'],
  [/^backup\/envio\/ajustes$/, 'Alterar backup diário'],
  [/^backup\/envio\/desconectar$/, 'Desconectar destino do backup'],
  [/^backup\/envio\//, 'Conectar destino do backup'],
  [/^backup\//, 'Conferir backup'],
  [/^campo\/rompimentos\/\d+\/concluir$/, 'Concluir reparo'],
  [/^campo\/rompimentos$/, 'Registrar rompimento'],
  [/^campo\/rompimentos\//, 'Alterar rompimento'],
  [/^campo\/fotos$/, 'Enviar foto da rede'],
  [/^campo\/fotos\//, 'Excluir foto da rede'],
  [/^campo\/ficha/, 'Editar ficha da CTO ou CEO'],
  [/^campo\/cto\/\d+\/portas$/, 'Gravar potência da porta'],
  [/^campo\/preventivas/, 'Alterar preventiva'],
  [/^campo\/apoio$/, 'Pedir apoio'],
  [/^estoque\/baixas$/, 'Lançar baixas do estoque'],
  [/^mapa\/cabo\//, 'Editar cabo de fibra'],
  [/^mapa\/ceo\//, 'Alterar CEO'],
  [/^mapa\/projeto/, 'Alterar projeto da rede'],
  [/^estoque\/pedidos/, 'Pedido de material'],
  [/^estoque\//, 'Alterar estoque'],
  [/^campo\/os\/\d+\/registro$/, 'Gravar registro da OS'],
]

export function rotuloTentativa(rota: unknown): string {
  const texto = String(rota ?? '')
  return TENTATIVAS.find(([padrao]) => padrao.test(texto))?.[1] ?? texto
}

const tem = (v: unknown) => v != null && v !== ''
const texto = (v: unknown) => String(v)

function rotuloCriptografia(v: unknown): string {
  return OPCOES_CRIPTOGRAFIA_WIFI.find((o) => o.valor === Number(v))?.rotulo ?? String(v)
}

/** Antes → depois só quando os dois existem e diferem. */
function mudou(rotulo: string, antes: unknown, depois: unknown, formatar = texto): Mudanca | null {
  if (!tem(depois)) return null
  if (tem(antes) && formatar(antes) === formatar(depois)) return null
  return { rotulo, antes: tem(antes) ? formatar(antes) : undefined, depois: formatar(depois) }
}

function senha(rotulo: string, alterada: unknown): Mudanca | null {
  if (typeof alterada !== 'boolean') return null
  return { rotulo, depois: alterada ? 'alterada' : 'mantida', nota: alterada ? 'o valor não é gravado' : undefined }
}

// Na associação de ONU, cliente e PPPoE são a mudança.
const ASSOCIACAO = 'onu.associar_cliente'

// Nas etapas da OS o texto é a descrição do atendimento; em cancelar/reabrir e desfazer, o motivo.
const ETAPAS_OS = new Set(['os.responder', 'os.iniciar', 'os.finalizar'])

// Lista pronta montada pelo backend.
function lista(alvo: Alvo): Mudanca[] {
  if (!Array.isArray(alvo.alteracoes)) return []
  return alvo.alteracoes
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object' && tem((a as Alvo).depois))
    .map((a) => ({ rotulo: texto(a.rotulo), antes: tem(a.antes) ? texto(a.antes) : undefined, depois: texto(a.depois) }))
}

export function mudancas(alvo: Alvo, acao?: string): Mudanca[] {
  const associacao = acao === ASSOCIACAO
  return [
    ...lista(alvo),
    associacao ? mudou('Cliente', alvo.cliente_anterior, alvo.cliente) : null,
    associacao ? mudou('PPPoE', alvo.pppoe_anterior, alvo.pppoe) : null,
    mudou('Nome', alvo.nome_anterior, alvo.onu_name),
    mudou('Template', alvo.template_anterior, alvo.template),
    mudou('Criptografia', alvo.wifi_tipo_anterior, alvo.wifi_tipo, rotuloCriptografia),
    // Desde 06/11 a senha do Wi-Fi é gravada; registros antigos só têm "alterada".
    tem(alvo.wifi_senha)
      ? mudou('Senha do Wi-Fi', alvo.senha_wifi_anterior, alvo.wifi_senha)
      : senha('Senha do Wi-Fi', alvo.senha_wifi_alterada),
    mudou('Login', alvo.login_anterior, alvo.cpe_access_login),
    mudou('Porta', alvo.porta_anterior, alvo.cpe_access_port),
    // Desde 06/11 a senha de acesso é gravada; registros antigos só têm "alterada".
    tem(alvo.cpe_access_password)
      ? mudou('Senha de acesso', alvo.senha_acesso_anterior, alvo.cpe_access_password)
      : senha('Senha de acesso', alvo.senha_acesso_alterada),
  ].filter((m): m is Mudanca => m !== null)
}

export function detalhes(alvo: Alvo, acao?: string): Detalhe[] {
  const associacao = acao === ASSOCIACAO
  const itens: Detalhe[] = []
  // OLT sempre que for ação em ONU: pelo nome; sem ele, o número interno.
  if (tem(alvo.onu_pk) || tem(alvo.onu_id) || tem(alvo.olt_pk)) {
    itens.push({ rotulo: 'OLT', valor: tem(alvo.olt_nome) ? texto(alvo.olt_nome) : tem(alvo.olt_pk) ? texto(alvo.olt_pk) : '—' })
  }
  if (tem(alvo.onu_id)) {
    itens.push({ rotulo: 'ONU', valor: tem(alvo.porta) ? `PON ${alvo.porta} · nº ${alvo.onu_id}` : `nº ${alvo.onu_id}` })
  } else if (tem(alvo.onu_pk)) {
    itens.push({ rotulo: 'ONU', valor: texto(alvo.onu_pk) })
  } else if (tem(alvo.slot) && tem(alvo.porta)) {
    // ONU registrada pelo app: ainda sem número na PON.
    itens.push({ rotulo: 'ONU', valor: `PON ${alvo.slot}/${alvo.porta}` })
  }
  if (tem(alvo.arquivo)) itens.push({ rotulo: acao?.startsWith('firmware.pasta') ? 'Pasta' : 'Arquivo', valor: texto(alvo.arquivo) })
  if (tem(alvo.anterior)) itens.push({ rotulo: 'Antes', valor: texto(alvo.anterior) })
  if (typeof alvo.tamanho === 'number') itens.push({ rotulo: 'Tamanho', valor: formatarTamanho(alvo.tamanho) })
  if (tem(alvo.permissao_de)) itens.push({ rotulo: 'Técnico', valor: texto(alvo.permissao_de) })
  if (tem(alvo.descricao)) itens.push({ rotulo: 'Alteração', valor: texto(alvo.descricao) })
  if (acao === 'falha') {
    itens.push({ rotulo: 'Tentou', valor: rotuloTentativa(alvo.rota) })
    if (tem(alvo.erro)) itens.push({ rotulo: 'Resposta', valor: texto(alvo.erro), alerta: true })
  }
  if (tem(alvo.cabo)) itens.push({ rotulo: 'Cabo', valor: texto(alvo.cabo) })
  if (tem(alvo.cto)) itens.push({ rotulo: 'CTO', valor: texto(alvo.cto), filtro: { campo: 'cto', valor: texto(alvo.cto) } })
  if (tem(alvo.serial)) itens.push({ rotulo: 'Serial', valor: texto(alvo.serial), filtro: { campo: 'serial', valor: texto(alvo.serial) }, link: `/onu?serial=${encodeURIComponent(texto(alvo.serial))}` })
  if (tem(alvo.modelo)) itens.push({ rotulo: 'Modelo', valor: texto(alvo.modelo) })
  if (associacao) return itens
  if (tem(alvo.endereco)) itens.push({ rotulo: 'Endereço', valor: texto(alvo.endereco) })
  if (tem(alvo.telefone)) itens.push({ rotulo: 'Telefone', valor: texto(alvo.telefone) })
  if (tem(alvo.ticket_pk)) {
    itens.push({ rotulo: 'Chamado', valor: `#${alvo.ticket_pk}`, filtro: { campo: 'ticket_pk', valor: texto(alvo.ticket_pk) }, link: `/os/${encodeURIComponent(texto(alvo.ticket_pk))}${alvo.op_os_pk ? `?os=${encodeURIComponent(texto(alvo.op_os_pk))}` : ''}` })
  }
  if (tem(alvo.servico)) itens.push({ rotulo: 'Serviço', valor: texto(alvo.servico) })
  if (tem(alvo.causa)) itens.push({ rotulo: 'Causa', valor: texto(alvo.causa) })
  if (tem(alvo.solucao)) itens.push({ rotulo: 'Solução', valor: texto(alvo.solucao) })
  if (tem(alvo.material)) itens.push({ rotulo: 'Material', valor: texto(alvo.material) })
  if (tem(alvo.recolhido)) itens.push({ rotulo: 'Recolhido', valor: texto(alvo.recolhido) })
  if (tem(alvo.feito_em)) itens.push({ rotulo: 'Feito sem internet', valor: formatarDataHora(texto(alvo.feito_em)) })
  if (tem(alvo.motivo)) itens.push({ rotulo: ETAPAS_OS.has(acao ?? '') ? 'Descrição' : 'Motivo', valor: texto(alvo.motivo) })
  // Sinal lido pelo servidor no início e no fim da OS.
  if (tem(alvo.sinal_onu)) itens.push({ rotulo: 'Sinal na ONU', valor: `${formatarDbm(Number(alvo.sinal_onu))} dBm` })
  if (tem(alvo.sinal_olt)) itens.push({ rotulo: 'Sinal na OLT', valor: `${formatarDbm(Number(alvo.sinal_olt))} dBm` })
  if (typeof alvo.conexao_online === 'boolean') {
    itens.push({ rotulo: 'Conexão ao finalizar', valor: alvo.conexao_online ? 'Online' : 'Offline', alerta: !alvo.conexao_online })
  }
  if (typeof alvo.deslocamento_s === 'number') itens.push({ rotulo: 'Deslocamento', valor: formatarDuracao(alvo.deslocamento_s) })
  if (typeof alvo.duracao_s === 'number') itens.push({ rotulo: 'Duração do serviço', valor: formatarDuracao(alvo.duracao_s) })
  if (Array.isArray(alvo.pendencias) && alvo.pendencias.length > 0) {
    itens.push({ rotulo: 'Pendências ao finalizar', valor: alvo.pendencias.map(texto).join(' · '), alerta: true })
  }
  if (tem(alvo.fatura)) itens.push({ rotulo: 'Fatura', valor: `#${alvo.fatura}` })
  if (tem(alvo.liberacao)) itens.push({ rotulo: 'Liberação', valor: texto(alvo.liberacao) })
  if (tem(alvo.observacao)) itens.push({ rotulo: 'Observação', valor: texto(alvo.observacao) })
  if (tem(alvo.cliente)) itens.push({ rotulo: 'Cliente', valor: texto(alvo.cliente), filtro: { campo: 'cliente', valor: texto(alvo.cliente) }, link: tem(alvo.client_pk) ? `/clientes/${encodeURIComponent(texto(alvo.client_pk))}` : undefined })
  if (tem(alvo.pppoe)) itens.push({ rotulo: 'PPPoE', valor: texto(alvo.pppoe), filtro: { campo: 'pppoe', valor: texto(alvo.pppoe) }, link: tem(alvo.cpe_pk) ? `/conexao?cpe_pk=${encodeURIComponent(texto(alvo.cpe_pk))}` : `/conexao?username=${encodeURIComponent(texto(alvo.pppoe))}` })
  // Registros antigos de Wi-Fi/roteador só têm o número interno da conexão.
  if (tem(alvo.cpe_pk) && !tem(alvo.cliente) && !tem(alvo.pppoe)) itens.push({ rotulo: 'Conexão', valor: texto(alvo.cpe_pk), link: `/conexao?cpe_pk=${encodeURIComponent(texto(alvo.cpe_pk))}` })
  return itens
}

// ------------------------------------------------------------- dias

export interface DiaAuditoria<T = EventoAuditoria> {
  dia: string // AAAA-MM-DD
  titulo: string
  eventos: T[]
}

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

function diaLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function tituloDia(dia: string, agora = new Date()): string {
  const [a, m, d] = dia.split('-').map(Number)
  if (!a || !m || !d) return dia
  const semana = DIAS_SEMANA[new Date(a, m - 1, d).getDay()]
  const ontem = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1)
  const curto = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
  if (dia === diaLocal(agora)) return `Hoje · ${semana}, ${curto}`
  if (dia === diaLocal(ontem)) return `Ontem · ${semana}, ${curto}`
  return `${semana[0].toUpperCase()}${semana.slice(1)}, ${curto}/${a}`
}

/** Eventos já vêm do mais novo para o mais antigo; agrupa mantendo a ordem. */
export function agruparPorDia<T extends { quando: string } = EventoAuditoria>(eventos: T[], agora = new Date()): DiaAuditoria<T>[] {
  const grupos: DiaAuditoria<T>[] = []
  for (const ev of eventos) {
    const dia = ev.quando.slice(0, 10)
    const ultimo = grupos[grupos.length - 1]
    if (ultimo?.dia === dia) ultimo.eventos.push(ev)
    else grupos.push({ dia, titulo: tituloDia(dia, agora), eventos: [ev] })
  }
  return grupos
}

export function hora(quando: string): string {
  return quando.slice(11, 16)
}

export type PeriodoAuditoria = 'tudo' | 'hoje' | '7' | '30' | 'periodo'

/** Datas AAAA-MM-DD do período; "tudo" não filtra. */
export function datasDoPeriodo(
  periodo: PeriodoAuditoria,
  escolhido: { de: string; ate: string },
  agora: Date = new Date(),
): { de: string; ate: string } {
  if (periodo === 'tudo') return { de: '', ate: '' }
  if (periodo === 'periodo') return escolhido
  const hoje = diaLocal(agora)
  const dias = periodo === 'hoje' ? 0 : Number(periodo) - 1
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - dias)
  return { de: diaLocal(inicio), ate: hoje }
}


// ------------------------------------------------------------- chamado

/** Cartão solto ou as etapas de um chamado juntas (agrupar por chamado). */
export type ItemAuditoria =
  | { tipo: 'evento'; evento: EventoAuditoria }
  | { tipo: 'chamado'; ticket: string; eventos: EventoAuditoria[] }

/** No mesmo dia, junta as ações de OS do mesmo chamado na posição da mais recente; etapas em ordem de hora. */
export function agruparPorChamado(eventos: EventoAuditoria[]): ItemAuditoria[] {
  const itens: ItemAuditoria[] = []
  const porTicket = new Map<string, EventoAuditoria[]>()
  for (const ev of eventos) {
    const ticket = ev.alvo?.ticket_pk
    if (!ev.acao.startsWith('os.') || !tem(ticket)) {
      itens.push({ tipo: 'evento', evento: ev })
      continue
    }
    const chave = String(ticket)
    const lista = porTicket.get(chave)
    if (lista) {
      lista.push(ev)
      continue
    }
    const nova = [ev]
    porTicket.set(chave, nova)
    itens.push({ tipo: 'chamado', ticket: chave, eventos: nova })
  }
  return itens.map((item) => {
    if (item.tipo !== 'chamado') return item
    if (item.eventos.length === 1) return { tipo: 'evento', evento: item.eventos[0] }
    return { ...item, eventos: [...item.eventos].reverse() }
  })
}

/** Segundos entre dois "AAAA-MM-DD HH:mm:ss". */
export function segundosEntre(de: string, ate: string): number {
  const ms = (q: string) => new Date(q.replace(' ', 'T')).getTime()
  return Math.max(0, Math.round((ms(ate) - ms(de)) / 1000))
}
