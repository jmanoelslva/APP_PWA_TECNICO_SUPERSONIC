import { useState } from 'react'
import { LuPackage, LuPackagePlus, LuTriangleAlert } from 'react-icons/lu'
import { cancelarPedido, lerMeuEstoque, pedirMaterial, type PedidoMaterial, type ProdutoEstoque } from '../../api/estoque'
import { useSessao } from '../../auth/useSessao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Aviso, Cartao, Folha, Item, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { diaCurto } from '../../utils/campoTexto'
import { CORES } from '../../utils/cores'
import { guardarEstoque, quantidadesInformadas, textoQuantidade } from '../../utils/estoque'
import { CamposQuantidade, textoItens } from './CamposQuantidade'

const SITUACAO = { aberto: 'Aguardando o estoque', atendido: 'Atendido', recusado: 'Recusado' }

/** Saldo do técnico no Controllr e pedido de material. */
export default function MeuEstoque() {
  const { toast } = useToast()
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
  const [pedindo, setPedindo] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const comSaldo = dados?.itens.filter((i) => i.saldo !== 0 || i.acabando) ?? []
  const aberto = dados?.pedidos.find((p) => p.situacao === 'aberto')

  async function cancelar(pedido: PedidoMaterial) {
    setCancelando(true)
    try {
      await cancelarPedido(pedido.id)
      toast('Pedido cancelado.', 'sucesso')
      await recarregar()
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível cancelar.'))
    } finally {
      setCancelando(false)
    }
  }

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
                    <Item key={i.product_pk} titulo={i.nome} detalhe={i.saldo < 0 ? 'Usado sem saldo' : i.acabando ? 'Acabando' : undefined}>
                      <span className={`campo-valor${i.acabando ? ' ruim' : ''}`}>{textoQuantidade(i.saldo, i.unidade)}</span>
                    </Item>
                  ))}
                </ul>
              )}
              {!aberto && (
                <button type="button" className="botao botao-primario botao-largo" onClick={() => setPedindo(true)}>
                  <LuPackagePlus size={18} /> Pedir material
                </button>
              )}
            </Cartao>
            {dados.pedidos.length > 0 && (
              <Cartao titulo="Pedidos">
                <ul className="campo-lista">
                  {dados.pedidos.map((p) => (
                    <Item
                      key={p.id}
                      titulo={SITUACAO[p.situacao]}
                      detalhe={`${textoItens(p.itens)}\n${diaCurto(p.criado_em)}${p.resposta ? `\n${p.resposta}` : ''}`}
                    >
                      {p.situacao === 'aberto' && (
                        <button type="button" className="botao botao-secundario botao-pequeno" disabled={cancelando} onClick={() => void cancelar(p)}>
                          Cancelar
                        </button>
                      )}
                    </Item>
                  ))}
                </ul>
              </Cartao>
            )}
          </>
        )}
        {pedindo && dados && (
          <FolhaPedir
            produtos={dados.itens}
            onFechar={() => setPedindo(false)}
            onPedido={() => {
              setPedindo(false)
              toast('Pedido enviado ao setor de estoque.', 'sucesso')
              void recarregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}

function FolhaPedir({ produtos, onFechar, onPedido }: { produtos: ProdutoEstoque[]; onFechar: () => void; onPedido: () => void }) {
  const { toast } = useToast()
  const [campos, setCampos] = useState<Record<number, string>>({})
  const [observacao, setObservacao] = useState('')
  const [gravando, setGravando] = useState(false)
  const itens = quantidadesInformadas(campos)

  async function pedir() {
    setGravando(true)
    try {
      await pedirMaterial(itens, observacao.trim())
      onPedido()
    } catch (ex) {
      toast(textoDoErro(ex, 'Pedido não enviado. Verificar a internet.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo="Pedir material" travada={itens.length > 0} onFechar={onFechar}>
      <CamposQuantidade produtos={produtos} campos={campos} onMudar={setCampos} rotuloSaldo="Tenho" />
      <label>
        <span className="campo-rotulo">Observação (opcional)</span>
        <input className="campo" value={observacao} maxLength={200} onChange={(e) => setObservacao(e.target.value)} placeholder="ex.: para as instalações de amanhã" />
      </label>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button type="button" className="botao botao-primario" disabled={itens.length === 0 || gravando} aria-busy={gravando} onClick={() => void pedir()}>
          Enviar pedido
        </button>
      </div>
    </Folha>
  )
}
