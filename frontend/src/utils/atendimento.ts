import { caminhoOs } from './minhasOs'

// Atendimento em andamento (barra e "Continuar atendimento"), no localStorage por até 12 h, apagado ao sair.

export interface Atendimento {
  clientPk?: number
  cliente?: string
  cpePk?: number
  pppoe?: string
  ticketPk?: number
  // OS aberta no chamado (op_pk): o chamado pode ter mais de uma.
  osPk?: number
  // Última tela do atendimento (caminho + busca), para o "Continuar".
  caminho?: string
  tela?: TelaAtendimento
  em: number
}

export type TelaAtendimento = 'cliente' | 'conexao' | 'onu' | 'os' | 'financeiro'

const CHAVE = 'supersonic-tecnico-atendimento'
export const EVENTO_ATENDIMENTO = 'supersonic-atendimento-mudou'
const VALIDADE_MS = 12 * 60 * 60 * 1000

export function lerAtendimento(agora = Date.now()): Atendimento | null {
  try {
    const bruto = localStorage.getItem(CHAVE)
    if (!bruto) return null
    const a = JSON.parse(bruto) as Atendimento
    if (!a || typeof a.em !== 'number' || agora - a.em > VALIDADE_MS) return null
    return a
  } catch {
    return null
  }
}

function gravar(a: Atendimento | null): void {
  try {
    if (a) localStorage.setItem(CHAVE, JSON.stringify(a))
    else localStorage.removeItem(CHAVE)
  } catch {
    // sem armazenamento: a barra só usa o que a tela atual sabe
  }
  window.dispatchEvent(new Event(EVENTO_ATENDIMENTO))
}

export type DadosAtendimento = Omit<Atendimento, 'em' | 'caminho' | 'tela'>

const IDENTIFICADORES = ['clientPk', 'cpePk', 'ticketPk', 'pppoe'] as const

/** Mesmo atendimento: algum identificador em comum e nenhum divergente. */
export function mesmoAtendimento(atual: Atendimento | null, novo: DadosAtendimento): boolean {
  if (!atual) return false
  let emComum = false
  for (const chave of IDENTIFICADORES) {
    const a = atual[chave]
    const n = novo[chave]
    if (a == null || a === '' || n == null || n === '') continue
    const iguais = chave === 'pppoe' ? String(a).toLowerCase() === String(n).toLowerCase() : a === n
    if (!iguais) return false
    emComum = true
  }
  return emComum
}

/** Mesmo atendimento completa; outro cliente começa do zero. */
export function juntarAtendimento(atual: Atendimento | null, novo: DadosAtendimento, agora = Date.now()): Atendimento {
  // pk 0 é "sem vínculo" no Controllr (ONU sem cliente): conta como ausente.
  const limpo = Object.fromEntries(Object.entries(novo).filter(([, v]) => v != null && v !== '' && v !== 0)) as DadosAtendimento
  const base = mesmoAtendimento(atual, limpo) ? atual : null
  return { ...(base ?? {}), ...limpo, em: agora }
}

export function registrarAtendimento(novo: DadosAtendimento, tela: TelaAtendimento, caminho: string): void {
  gravar({ ...juntarAtendimento(lerAtendimento(), novo), tela, caminho })
}

export function limparAtendimento(): void {
  gravar(null)
}

/** OS já finalizada ou fechada sai do atendimento guardado. */
export function esquecerOs(ticketPk: number): void {
  const a = lerAtendimento()
  if (a?.ticketPk !== ticketPk) return
  const { ticketPk: _, osPk: __, ...resto } = a
  gravar(resto)
}

type ComChamado = { client_pk?: number; ticket_pk?: number; op_pk?: number }

export type OsDoCliente<T extends ComChamado> =
  | { tipo: 'uma'; ticketPk: number; osPk?: number }
  | { tipo: 'varias'; ordens: T[] }
  | { tipo: 'nenhuma' }

/** OS abertas do cliente: uma abre, várias pedem escolha, nenhuma avisa. A lembrada, se continua aberta, tem
   preferência. */
export function osDoCliente<T extends ComChamado>(
  ordens: T[],
  clientPk: number,
  lembrada?: { ticketPk?: number; osPk?: number },
): OsDoCliente<T> {
  const porOs = new Map<string, T>()
  for (const o of ordens) {
    const chave = `${o.ticket_pk}|${o.op_pk ?? ''}`
    if (o.client_pk === clientPk && o.ticket_pk != null && !porOs.has(chave)) porOs.set(chave, o)
  }
  const abertas = [...porOs.values()]
  const doChamado = lembrada?.ticketPk == null ? [] : abertas.filter((o) => o.ticket_pk === lembrada.ticketPk)
  const escolhida =
    (lembrada?.osPk != null ? doChamado.find((o) => o.op_pk === lembrada.osPk) : undefined) ??
    (doChamado.length === 1 ? doChamado[0] : abertas.length === 1 ? abertas[0] : undefined)
  if (escolhida) return { tipo: 'uma', ticketPk: escolhida.ticket_pk as number, osPk: escolhida.op_pk }
  return abertas.length > 0 ? { tipo: 'varias', ordens: abertas } : { tipo: 'nenhuma' }
}

/** Caminho de cada tela do atendimento; ausente quando falta o dado. */
export function destinosAtendimento(a: Atendimento | null): Partial<Record<TelaAtendimento, string>> {
  if (!a) return {}
  const d: Partial<Record<TelaAtendimento, string>> = {}
  if (a.clientPk) d.cliente = `/clientes/${a.clientPk}`
  if (a.cpePk) d.conexao = `/conexao?cpe_pk=${a.cpePk}`
  if (a.pppoe) d.onu = `/onu?username=${encodeURIComponent(a.pppoe)}`
  if (a.ticketPk) d.os = caminhoOs(a.ticketPk, a.osPk)
  else if (a.cliente) d.os = `/suporte?busca=${encodeURIComponent(a.cliente)}`
  if (a.clientPk) d.financeiro = `/financeiro?client_pk=${a.clientPk}`
  return d
}
