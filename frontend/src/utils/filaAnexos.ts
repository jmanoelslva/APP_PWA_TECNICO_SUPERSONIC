import { ApiError, enviarAnexoTicket, SessaoExpiradaError } from '../api/client'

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
}

/** Avisa as telas abertas: um item da fila foi enviado ou descartado. */
export const EVENTO_FILA = 'supersonic-fila-anexos'
export interface DetalheEventoFila {
  id: number
  ticketPk: number
  resultado: 'enviado' | 'descartado'
}

const BANCO = 'supersonic-tecnico-fila'
const LOJA = 'anexos'

/** Sem rede ou sessão: mantém; recusado pelo servidor: descarta. */
export function decidirAposFalha(erro: unknown): 'manter' | 'descartar' {
  if (erro instanceof SessaoExpiradaError) return 'manter'
  if (erro instanceof ApiError) return erro.status >= 500 ? 'manter' : 'descartar'
  return 'manter'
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
export async function enfileirarAnexo(ticketPk: number, arquivo: File): Promise<number> {
  const item: Omit<AnexoNaFila, 'id'> = {
    ticketPk,
    nome: arquivo.name,
    tipo: arquivo.type,
    arquivo,
    criadoEm: Date.now(),
    dono: dono ?? undefined,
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

export function listarFila(): Promise<AnexoNaFila[]> {
  return transacao('readonly', (loja) => loja.getAll() as IDBRequest<AnexoNaFila[]>)
}

function remover(id: number): Promise<undefined> {
  return transacao('readwrite', (loja) => loja.delete(id) as IDBRequest<undefined>)
}

let processando = false

/** Tenta enviar tudo que está na fila, na ordem; para no primeiro sem rede. */
export async function processarFila(): Promise<void> {
  if (processando || !dono || typeof indexedDB === 'undefined') return
  processando = true
  try {
    const itens = (await listarFila()).filter(ehMeu)
    for (const item of itens) {
      try {
        await enviarAnexoTicket(item.ticketPk, new File([item.arquivo], item.nome, { type: item.tipo }))
        await remover(item.id)
        avisar({ id: item.id, ticketPk: item.ticketPk, resultado: 'enviado' })
      } catch (erro) {
        if (decidirAposFalha(erro) === 'manter') break
        await remover(item.id)
        avisar({ id: item.id, ticketPk: item.ticketPk, resultado: 'descartado' })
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

/** Chamado uma vez em main.tsx: envia o que sobrou e escuta a volta da rede. */
export function iniciarFilaAnexos(): void {
  window.addEventListener('online', () => void processarFila())
  if (navigator.onLine) void processarFila()
}
