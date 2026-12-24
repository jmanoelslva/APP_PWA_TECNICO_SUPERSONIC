// Etapas da OS confirmadas sem internet: saem em ordem quando ela volta, com a hora em que foram feitas.

import {
  ApiError,
  finalizarOrdemServico,
  iniciarOrdemServico,
  listarMensagensTicket,
  listarOrdensServico,
  responderOrdemServico,
  SessaoExpiradaError,
} from '../api/client'
import { copiaDasOs } from './copiaOs'
import { dataParaFormatoServidor } from './formatacao'

export type EtapaFila = 'responder' | 'iniciar' | 'finalizar'

export const NOME_ETAPA: Record<EtapaFila, string> = { responder: 'Resposta', iniciar: 'Início', finalizar: 'Finalização' }

export interface ItemEtapa {
  id: string
  dono: string
  ticketPk: number
  osPk: number
  etapa: EtapaFila
  cliente: string
  feitoEm: string
  em: number
  // Recusa do servidor; a etapa volta a poder ser confirmada na tela.
  recusa?: string
  parametros: { opDesc?: string; onuSerial?: string; pendencias?: string[]; registro?: unknown }
}

export const EVENTO_ETAPAS = 'supersonic-fila-etapas'
export interface DetalheEventoEtapas {
  item?: ItemEtapa
  resultado?: 'enviado' | 'descartado'
}

const CHAVE = 'supersonic-fila-etapas'
// O servidor só aceita a hora do celular até 3 dias.
const PRAZO_MS = 3 * 24 * 3600_000
const NOVA_TENTATIVA_MS = 60_000
const TIPO: Record<EtapaFila, { op: number; campo: 'op_date_answer' | 'op_date_start' | 'op_date_finish'; enviar: typeof finalizarOrdemServico }> = {
  responder: { op: 3, campo: 'op_date_answer', enviar: (t, p) => responderOrdemServico(t, p) },
  iniciar: { op: 4, campo: 'op_date_start', enviar: (t, p) => iniciarOrdemServico(t, p) },
  finalizar: { op: 5, campo: 'op_date_finish', enviar: (t, p) => finalizarOrdemServico(t, p) },
}

let dono: string | null = null

function ler(): ItemEtapa[] {
  try {
    const itens = JSON.parse(localStorage.getItem(CHAVE) ?? '[]')
    return Array.isArray(itens) ? itens : []
  } catch {
    return []
  }
}

function gravar(itens: ItemEtapa[], detalhe: DetalheEventoEtapas = {}): void {
  localStorage.setItem(CHAVE, JSON.stringify(itens))
  window.dispatchEvent(new CustomEvent<DetalheEventoEtapas>(EVENTO_ETAPAS, { detail: detalhe }))
}

const tirar = (item: ItemEtapa, resultado: 'enviado' | 'descartado') =>
  gravar(ler().filter((i) => i.id !== item.id), { item, resultado })

/** Etapas deste técnico na fila; sem sessão (app aberto sem internet), as do dono da cópia. */
export function etapasNaFila(usuario?: string): ItemEtapa[] {
  const quem = usuario?.trim().toLowerCase() ?? dono ?? copiaDasOs()?.dono
  return quem ? ler().filter((i) => i.dono === quem) : []
}

/** Lança se o aparelho não tiver espaço: a tela avisa em vez de perder a etapa. */
export function enfileirarEtapa(item: Omit<ItemEtapa, 'id' | 'em' | 'feitoEm' | 'recusa'>, agora = new Date()): void {
  const itens = ler().filter((i) => !(i.osPk === item.osPk && i.etapa === item.etapa))
  gravar([...itens, { ...item, dono: item.dono.trim().toLowerCase(), id: `${item.osPk}-${item.etapa}-${agora.getTime()}`, em: agora.getTime(), feitoEm: dataParaFormatoServidor(agora) }])
}

/** A OS já fechou ou a etapa já foi feita (resposta perdida, outro aparelho). */
async function situacaoNoServidor(item: ItemEtapa): Promise<'enviar' | 'feita' | 'fechada'> {
  const [{ results: ordens }, { results: eventos }] = await Promise.all([
    listarOrdensServico({ ticketPk: item.ticketPk, minhas: false, abertas: false, limit: 200 }),
    listarMensagensTicket(item.ticketPk),
  ])
  const os = ordens.find((o) => o.op_pk === item.osPk)
  if (!os || os.op_date_close || os.op_date_cancel) return 'fechada'
  const { op, campo } = TIPO[item.etapa]
  const ultimo = eventos.filter((e) => e.op_os_pk === item.osPk && e.op_type === op).sort((a, b) => (b.op_pk ?? 0) - (a.op_pk ?? 0))[0]
  return ultimo?.[campo] ? 'feita' : 'enviar'
}

let processando = false

export async function processarEtapas(agora = Date.now()): Promise<void> {
  if (processando || !dono) return
  processando = true
  // Recusada: as seguintes da mesma OS esperam por ela.
  const paradas = new Set<number>()
  try {
    for (const item of etapasNaFila().sort((a, b) => a.em - b.em)) {
      if (paradas.has(item.osPk)) continue
      try {
        const situacao = await situacaoNoServidor(item)
        if (situacao === 'enviar') {
          await TIPO[item.etapa].enviar(item.ticketPk, { opOsPk: item.osPk, feitoEm: item.feitoEm, ...item.parametros })
        }
        tirar(item, situacao === 'fechada' ? 'descartado' : 'enviado')
      } catch (erro) {
        if (!(erro instanceof ApiError) || erro instanceof SessaoExpiradaError || erro.status >= 500 || erro.status === 0) return
        paradas.add(item.osPk)
        if (agora - item.em > PRAZO_MS) tirar(item, 'descartado')
        else if (item.recusa !== erro.message) gravar(ler().map((i) => (i.id === item.id ? { ...i, recusa: erro.message } : i)))
      }
    }
  } finally {
    processando = false
  }
}

/** Técnico da sessão; null ao sair. Sem dono a fila não envia. */
export function definirDonoEtapas(usuario: string | null): void {
  dono = usuario?.trim().toLowerCase() ?? null
  if (dono && navigator.onLine) void processarEtapas()
}

export function iniciarFilaEtapas(): void {
  window.addEventListener('online', () => void processarEtapas())
  setInterval(() => {
    if (navigator.onLine && document.visibilityState === 'visible' && etapasNaFila().length > 0) void processarEtapas()
  }, NOVA_TENTATIVA_MS)
}
