// Saldo do técnico: textos e cópia para usar o material sem internet.

import { lerMeuEstoque, type ProdutoEstoque, type Quantidade } from '../api/estoque'

const CHAVE = 'supersonic-meu-estoque'
const RELER_MS = 15 * 60_000

interface Copia {
  em: number
  dono: string
  itens: ProdutoEstoque[]
}

/** null = técnico sem depósito ou estoque nunca lido. */
export function copiaDoEstoque(dono?: string): Copia | null {
  try {
    const copia = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Copia | null
    return copia && (!dono || copia.dono === dono.toLowerCase()) ? copia : null
  } catch {
    return null
  }
}

export function apagarCopiaEstoque(): void {
  localStorage.removeItem(CHAVE)
}

export function guardarEstoque(dono: string, itens: ProdutoEstoque[] | null): void {
  try {
    if (itens) localStorage.setItem(CHAVE, JSON.stringify({ em: Date.now(), dono: dono.toLowerCase(), itens }))
    else apagarCopiaEstoque()
  } catch {
    // Sem espaço no aparelho: sem cópia para usar sem internet.
  }
}

/** Relê se a cópia envelheceu; sem rede, mantém a que há. null = sem depósito; undefined = não lido. */
export async function atualizarEstoque(dono: string, forcar = false): Promise<ProdutoEstoque[] | null | undefined> {
  const copia = copiaDoEstoque(dono)
  if (copia && !forcar && Date.now() - copia.em < RELER_MS) return copia.itens
  try {
    const { deposito, itens } = await lerMeuEstoque()
    guardarEstoque(dono, deposito ? itens : null)
    return deposito ? itens : null
  } catch {
    return copia?.itens
  }
}

/** "1.000 m", "3". */
export const textoQuantidade = (n: number, unidade = '') =>
  `${n.toLocaleString('pt-BR', { maximumFractionDigits: 3 }).replace('-', '−')}${unidade ? ` ${unidade}` : ''}`

/** Zerado não está acabando: acabou. */
export function situacaoSaldo({ saldo, acabando }: Pick<ProdutoEstoque, 'saldo' | 'acabando'>): string | undefined {
  if (saldo < 0) return 'Usado sem saldo'
  if (saldo === 0) return 'Sem saldo'
  return acabando ? 'Acabando' : undefined
}

/** Saldo depois do que a OS usa. */
export function textoSaldo(saldo: number, usado: number, unidade: string): string {
  const resta = Math.round((saldo - usado) * 1000) / 1000
  if (resta < 0) return `Sem saldo: faltam ${textoQuantidade(-resta, unidade)}`
  return usado > 0 ? `Restam ${textoQuantidade(resta, unidade)}` : `Saldo ${textoQuantidade(resta, unidade)}`
}

/** "1.234,5" → 1234.5; vazio ou inválido → 0. */
export function lerQuantidade(texto: string): number {
  const limpo = texto.trim()
  const n = Number(/,/.test(limpo) || /^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, '').replace(',', '.') : limpo)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export const quantidadesInformadas = (campos: Record<number, string>): Quantidade[] =>
  Object.entries(campos)
    .map(([pk, texto]) => ({ product_pk: Number(pk), quantidade: lerQuantidade(texto) }))
    .filter((i) => i.quantidade > 0)
