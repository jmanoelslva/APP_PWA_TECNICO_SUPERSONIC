/** Estoque do técnico (backend/app/routers/estoque.py). */

import { del, get, post, put } from './client'

type Ok = { success: boolean }

export interface ProdutoEstoque {
  product_pk: number
  nome: string
  unidade: string
  saldo: number
  acabando?: boolean
}

export interface ItemPedido {
  product_pk: number
  nome: string
  unidade: string
  quantidade: number
}

export interface PedidoMaterial {
  id: number
  tecnico: string
  nome: string
  observacao: string
  criado_em: string
  situacao: 'aberto' | 'atendido' | 'recusado'
  resposta: string | null
  por: string | null
  em: string | null
  itens: ItemPedido[]
}

export interface MeuEstoque {
  // null = técnico sem depósito.
  deposito: string | null
  itens: ProdutoEstoque[]
  pedidos: PedidoMaterial[]
  nao_lancadas: number
}

export type Quantidade = { product_pk: number; quantidade: number }

export const lerMeuEstoque = () => get<MeuEstoque>('estoque/meu')
export const pedirMaterial = (itens: Quantidade[], observacao: string) => post<{ id: number }>('estoque/pedidos', { itens, observacao })
export const cancelarPedido = (id: number) => del<Ok>(`estoque/pedidos/${id}`)

export interface Deposito {
  storage_pk: number
  nome: string
}

export interface TecnicoEstoque {
  usuario: string
  nome: string
  storage_pk: number | null
  // Reconhecido pelo usuário do depósito no Controllr.
  automatico: boolean
  consumo: { nome: string; total: number }[]
}

export interface BaixaNaoLancada {
  id: number
  tecnico: string
  nome: string
  quantidade: number
  op_pk: number
  ticket_pk: number
  em: string
  erro: string | null
  estornar: number
}

export interface SetorEstoque {
  depositos: Deposito[]
  tecnicos: TecnicoEstoque[]
  pedidos: PedidoMaterial[]
  nao_lancadas: BaixaNaoLancada[]
}

export const lerSetorEstoque = () => get<SetorEstoque>('estoque/setor')
export const lerDeposito = (storagePk: number, tecnico = '') =>
  get<{ itens: ProdutoEstoque[] }>(`estoque/deposito/${storagePk}`, { tecnico })
export const vincularDeposito = (tecnico: string, storagePk: number | null) => put<Ok>('estoque/vinculo', { tecnico, storage_pk: storagePk })
export const abastecerTecnico = (dados: { tecnico: string; origem: number; itens: Quantidade[]; pedido?: number }) =>
  post<{ enviados: number; erro: string | null }>('estoque/abastecer', dados)
export const recusarPedido = (id: number, motivo: string) => post<Ok>(`estoque/pedidos/${id}/recusar`, { motivo })
export const lancarBaixas = () => post<{ erros: number }>('estoque/baixas', {})
