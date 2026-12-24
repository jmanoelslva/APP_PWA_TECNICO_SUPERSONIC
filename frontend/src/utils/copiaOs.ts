// OS do dia guardadas no aparelho, para abrir sem internet. Somem ao sair e em 2 dias.

import { buscarCpe, buscarDetalheCliente, type EnderecoDto, type OrdemServicoDto } from '../api/client'
import { escolherEndereco } from './dadosDaOs'
import { atualizarEstoque } from './estoque'
import { osDoDia, telefonesDoCliente } from './minhasOs'

const CHAVE = 'supersonic-os-copia'
const VALIDADE_MS = 2 * 24 * 3600_000
// Dados de cada OS são relidos depois disto.
const RELER_MS = 30 * 60_000
const MAXIMO_OS = 15

export interface DetalheOsCopia {
  em: number
  telefone: string | null
  endereco: EnderecoDto | null
  conexao: { pk?: number; username?: string; dp_name?: string; dp_pk?: number; dp_port?: number } | null
}

export interface CopiaOs {
  em: number
  dono: string
  ordens: OrdemServicoDto[]
  detalhes: Record<number, DetalheOsCopia>
}

export function copiaDasOs(agora = Date.now()): CopiaOs | null {
  try {
    const copia = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as CopiaOs | null
    if (!copia) return null
    if (agora - copia.em <= VALIDADE_MS) return copia
    localStorage.removeItem(CHAVE)
  } catch {
    // cópia ilegível = sem cópia
  }
  return null
}

function gravar(copia: CopiaOs): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(copia))
  } catch {
    // sem espaço: segue sem a cópia
  }
}

// Muda ao sair: leitura em curso é descartada.
let sessao = 0

export function apagarCopiaOs(): void {
  sessao += 1
  try {
    localStorage.removeItem(CHAVE)
  } catch {
    // sem armazenamento: nada a apagar
  }
}

/** Guarda as OS do técnico para hoje (e atrasadas) e, em segundo plano, telefone, endereço e conexão de cada uma. */
export async function guardarOsDoDia(todas: OrdemServicoDto[], usuario: string | undefined): Promise<void> {
  const dono = usuario?.trim().toLowerCase()
  if (!dono) return
  void atualizarEstoque(dono)
  const minhaSessao = sessao
  const minhas = todas.filter((os) => os.staff_username?.trim().toLowerCase() === dono)
  // As de hoje primeiro: atraso antigo não ocupa o lugar delas.
  const ordens = osDoDia(minhas).sort((a, b) => Number(a.diaAnterior) - Number(b.diaAnterior)).slice(0, MAXIMO_OS).map((i) => i.os)
  const anterior = copiaDasOs()
  const copia: CopiaOs = { em: Date.now(), dono, ordens, detalhes: {} }
  for (const os of ordens) {
    const guardado = anterior?.dono === dono && os.op_pk ? anterior.detalhes[os.op_pk] : undefined
    if (guardado && os.op_pk) copia.detalhes[os.op_pk] = guardado
  }
  gravar(copia)
  for (const os of ordens) {
    if (!os.op_pk || !os.client_pk || Date.now() - (copia.detalhes[os.op_pk]?.em ?? 0) < RELER_MS) continue
    try {
      const [cliente, conexoes] = await Promise.all([
        buscarDetalheCliente(os.client_pk),
        buscarCpe(os.cpe_pk ? { cpe_pk: os.cpe_pk } : os.contract_pk ? { contract_pk: os.contract_pk } : { client_pk: os.client_pk }),
      ])
      if (minhaSessao !== sessao) return
      const cpe = conexoes.results[0]
      copia.detalhes[os.op_pk] = {
        em: Date.now(),
        telefone: telefonesDoCliente(cliente.telefones ?? [], cliente.cliente.client_phones).join(', ') || null,
        endereco: escolherEndereco(os, cliente.enderecos).endereco,
        // Sem senhas: só o que identifica a conexão e a porta.
        conexao: cpe ? { pk: cpe.pk, username: cpe.username, dp_name: cpe.dp_name, dp_pk: cpe.dp_pk, dp_port: cpe.dp_port } : null,
      }
      gravar(copia)
    } catch {
      // Sem rede ou servidor fora: fica o que já foi guardado.
      return
    }
  }
}
