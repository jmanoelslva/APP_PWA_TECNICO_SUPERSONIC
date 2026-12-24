import type { ItemPedido, ProdutoEstoque } from '../../api/estoque'
import { Item } from '../../components/Campo'
import { textoQuantidade } from '../../utils/estoque'

// eslint-disable-next-line react-refresh/only-export-components
export const textoItens = (itens: ItemPedido[]) => itens.map((i) => `${textoQuantidade(i.quantidade, i.unidade)} ${i.nome}`).join(', ')

/** Produtos com o saldo e um campo de quantidade cada. */
export function CamposQuantidade({
  produtos,
  campos,
  onMudar,
  rotuloSaldo,
}: {
  produtos: ProdutoEstoque[]
  campos: Record<number, string>
  onMudar: (campos: Record<number, string>) => void
  rotuloSaldo: string
}) {
  return (
    <ul className="campo-lista">
      {produtos.map((p) => (
        <Item key={p.product_pk} titulo={p.nome} detalhe={`${rotuloSaldo} ${textoQuantidade(p.saldo, p.unidade)}`}>
          <input
            className="campo campo-numero"
            inputMode="decimal"
            maxLength={8}
            placeholder={p.unidade || '0'}
            aria-label={`Quantidade de ${p.nome}${p.unidade ? `, em ${p.unidade}` : ''}`}
            value={campos[p.product_pk] ?? ''}
            onChange={(e) => onMudar({ ...campos, [p.product_pk]: e.target.value })}
          />
        </Item>
      ))}
    </ul>
  )
}
