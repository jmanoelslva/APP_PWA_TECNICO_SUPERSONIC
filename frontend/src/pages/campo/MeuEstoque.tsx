import { LuPackage, LuTriangleAlert } from 'react-icons/lu'
import { lerMeuEstoque } from '../../api/estoque'
import { useSessao } from '../../auth/useSessao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Aviso, Cartao, Item } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useConsulta } from '../../hooks/useConsulta'
import { CORES } from '../../utils/cores'
import { guardarEstoque, situacaoSaldo, textoQuantidade } from '../../utils/estoque'

/** Saldo do técnico no Controllr. */
export default function MeuEstoque() {
  const { tecnico } = useSessao()
  const { dados, erro, recarregar } = useConsulta(
    '',
    async () => {
      const lido = await lerMeuEstoque()
      if (tecnico) guardarEstoque(tecnico.username, lido.deposito ? lido.itens : null)
      return lido
    },
    'Não foi possível carregar o estoque.',
  )
  const comSaldo = dados?.itens.filter((i) => i.saldo !== 0 || i.acabando) ?? []

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuPackage} cor={CORES.ferramentas} titulo="Meu estoque" />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && !dados.deposito && (
          <EstadoVazio icone={LuPackage} titulo="Nenhum depósito no seu nome" subtitulo="Verificar com o setor de estoque." />
        )}
        {dados?.deposito && (
          <>
            {dados.nao_lancadas > 0 && (
              <Aviso tipo="atencao" icone={LuTriangleAlert} titulo="Material ainda não descontado">
                {dados.nao_lancadas === 1 ? '1 item de OS aguarda' : `${dados.nao_lancadas} itens de OS aguardam`} lançamento no Controllr.
              </Aviso>
            )}
            <Cartao titulo="Saldo" extra={dados.deposito}>
              {comSaldo.length === 0 ? (
                <p className="campo-nota">Nenhum material no depósito.</p>
              ) : (
                <ul className="campo-lista">
                  {comSaldo.map((i) => (
                    <Item key={i.product_pk} titulo={i.nome} detalhe={situacaoSaldo(i)}>
                      <span className={`campo-valor${i.acabando ? ' ruim' : ''}`}>{textoQuantidade(i.saldo, i.unidade)}</span>
                    </Item>
                  ))}
                </ul>
              )}
            </Cartao>
          </>
        )}
      </div>
    </PullToRefresh>
  )
}
