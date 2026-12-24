import { ApiError, enviarAnexoTicket, SessaoExpiradaError } from '../api/client'
import { concluirFotoDaFila } from './checklistSaida'

/** Etapa da OS a que a foto pertence (foto obrigatória). */
export interface FotoDaEtapa {
  osPk: number
  chave: string
}

/** Anexos sem internet ficam no IndexedDB e saem quando o sinal volta. Etapas da OS nunca entram. */

export interface AnexoNaFila {
  id: number
  ticketPk: number
  nome: string
  tipo: string
  arquivo: Blob
  criadoEm: number
  /** Técnico que anexou; outro técnico no mesmo celular não envia. Sem dono: item antigo. */
  dono?: string
  foto?: FotoDaEtapa
}

/** Avisa as telas abertas: um item da fila foi enviado ou descartado. */
export const EVENTO_FILA = 'supersonic-fila-anexos'
export interface DetalheEventoFila {
  id: number
  ticketPk: number
  resultado: 'enviado' | 'descartado'
  foto?: FotoDaEtapa
}

const BANCO = 'supersonic-tecnico-fila'
const LOJA = 'anexos'

// Recusa do Controllr pode ser passageira: o anexo só sai da fila depois desse prazo.
const PRAZO_RECUSA_MS = 24 * 60 * 60_000

/** 'manter': sem rede ou servidor fora, para a rodada. 'proximo': recusado, fica e segue para o outro. 'descartar': grande
 *  ou inválido, ou recusado por 24 h. */
export function decidirAposFalha(erro: unknown, idadeMs = 0): 'manter' | 'proximo' | 'descartar' {
  if (!(erro instanceof ApiError) || erro instanceof SessaoExpiradaError || erro.status >= 500 || erro.status === 0) return 'manter'
  if (erro.status === 413 || erro.status === 422) return 'descartar'
  return idadeMs >= PRAZO_RECUSA_MS ? 'descartar' : 'proximo'
}

/** Sem resposta do servidor: sem rede, tempo esgotado ou servidor fora. */
export function semServidor(erro: unknown): boolean {
  return erro instanceof ApiError ? erro.status === 0 || erro.status >= 500 : ehFalhaDeRede(erro)
}

/** Erro de rede (sem sinal), não resposta do servidor. */
export function ehFalhaDeRede(erro: unknown): boolean {
  return !(erro instanceof ApiError) && !(erro instanceof SessaoExpiradaError)
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open(BANCO, 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA, { keyPath: 'id', autoIncrement: true })
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => rejeitar(pedido.error)
  })
}

async function transacao<T>(modo: IDBTransactionMode, agir: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const banco = await abrir()
  try {
    return await new Promise<T>((resolver, rejeitar) => {
      const pedido = agir(banco.transaction(LOJA, modo).objectStore(LOJA))
      pedido.onsuccess = () => resolver(pedido.result)
      pedido.onerror = () => rejeitar(pedido.error)
    })
  } finally {
    banco.close()
  }
}

let dono: string | null = null

/** Técnico da sessão (SessionContext); null ao sair. Sem dono a fila não envia. */
export function definirDonoFila(usuario: string | null): void {
  dono = usuario
  if (usuario && navigator.onLine) void processarFila()
}

const ehMeu = (item: AnexoNaFila) => !item.dono || item.dono === dono

/** Guarda o anexo na fila; devolve o id do item. */
export async function enfileirarAnexo(ticketPk: number, arquivo: File, foto?: FotoDaEtapa): Promise<number> {
  const item: Omit<AnexoNaFila, 'id'> = {
    ticketPk,
    nome: arquivo.name,
    tipo: arquivo.type,
    arquivo,
    criadoEm: Date.now(),
    dono: dono ?? undefined,
    foto,
  }
  const id = await transacao('readwrite', (loja) => loja.add(item))
  window.dispatchEvent(new Event(EVENTO_FILA_MUDOU))
  return Number(id)
}

/** Algo entrou ou saiu da fila (o aviso do topo reconta). */
export const EVENTO_FILA_MUDOU = 'supersonic-fila-anexos-mudou'

/** Quantos anexos aguardam envio (0 se o IndexedDB não estiver disponível). */
export async function contarFila(): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0
  try {
    return (await listarFila()).filter(ehMeu).length
  } catch {
    return 0
  }
}

function listarFila(): Promise<AnexoNaFila[]> {
  return transacao('readonly', (loja) => loja.getAll() as IDBRequest<AnexoNaFila[]>)
}

/** Anexos deste técnico ainda na fila para o chamado. */
export async function filaDoChamado(ticketPk: number): Promise<AnexoNaFila[]> {
  if (typeof indexedDB === 'undefined') return []
  return (await listarFila()).filter((item) => ehMeu(item) && item.ticketPk === ticketPk)
}

function remover(id: number): Promise<undefined> {
  return transacao('readwrite', (loja) => loja.delete(id) as IDBRequest<undefined>)
}

let processando = false

/** Tenta enviar tudo que está na fila, na ordem; para no primeiro sem rede. */
async function processarFila(): Promise<void> {
  if (processando || !dono || typeof indexedDB === 'undefined') return
  processando = true
  try {
    const itens = (await listarFila()).filter(ehMeu)
    for (const item of itens) {
      try {
        const { arquivo } = await enviarAnexoTicket(item.ticketPk, new File([item.arquivo], item.nome, { type: item.tipo }))
        await remover(item.id)
        if (item.foto) concluirFotoDaFila(item.foto.osPk, item.foto.chave, item.id, true, arquivo)
        avisar({ id: item.id, ticketPk: item.ticketPk, resultado: 'enviado', foto: item.foto })
      } catch (erro) {
        const decisao = decidirAposFalha(erro, Date.now() - item.criadoEm)
        if (decisao === 'manter') break
        if (decisao === 'proximo') continue
        await remover(item.id)
        if (item.foto) concluirFotoDaFila(item.foto.osPk, item.foto.chave, item.id, false)
        avisar({ id: item.id, ticketPk: item.ticketPk, resultado: 'descartado', foto: item.foto })
      }
    }
  } catch {
    // IndexedDB indisponível (aba anônima etc.): sem fila
  } finally {
    processando = false
  }
}

function avisar(detalhe: DetalheEventoFila) {
  window.dispatchEvent(new CustomEvent<DetalheEventoFila>(EVENTO_FILA, { detail: detalhe }))
}

const NOVA_TENTATIVA_MS = 5 * 60_000

/** Chamado uma vez em main.tsx: envia o que sobrou, escuta a volta da rede e tenta de novo com o app na tela. */
export function iniciarFilaAnexos(): void {
  window.addEventListener('online', () => void processarFila())
  setInterval(() => {
    if (navigator.onLine && document.visibilityState === 'visible') void processarFila()
  }, NOVA_TENTATIVA_MS)
  if (navigator.onLine) void processarFila()
}
