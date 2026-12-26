/** Estoque do técnico (backend/app/routers/estoque.py). */

import { get, post, put } from './client'

type Ok = { success: boolean }

export interface ProdutoEstoque {
  product_pk: number
  nome: string
  unidade: string
  saldo: number
  acabando?: boolean
}

export interface MeuEstoque {
  // null = técnico sem depósito.
  deposito: string | null
  itens: ProdutoEstoque[]
  nao_lancadas: number
}

export type Quantidade = { product_pk: number; quantidade: number }

export const lerMeuEstoque = () => get<MeuEstoque>('estoque/meu')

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
  nao_lancadas: BaixaNaoLancada[]
}

export const lerSetorEstoque = () => get<SetorEstoque>('estoque/setor')
export const lerDeposito = (storagePk: number, tecnico = '') =>
  get<{ itens: ProdutoEstoque[] }>(`estoque/deposito/${storagePk}`, { tecnico })
export const vincularDeposito = (tecnico: string, storagePk: number | null) => put<Ok>('estoque/vinculo', { tecnico, storage_pk: storagePk })
export const abastecerTecnico = (dados: { tecnico: string; origem: number; itens: Quantidade[] }) =>
  post<{ enviados: number; erro: string | null }>('estoque/abastecer', dados)
export const lancarBaixas = () => post<{ erros: number }>('estoque/baixas', {})
