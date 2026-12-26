import { useState } from 'react'
import { LuCircleCheck, LuUserRound, LuWarehouse } from 'react-icons/lu'
import {
  abastecerTecnico,
  lancarBaixas,
  lerDeposito,
  lerSetorEstoque,
  recusarPedido,
  vincularDeposito,
  type PedidoMaterial,
  type SetorEstoque as Dados,
  type TecnicoEstoque,
} from '../../api/estoque'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, ConteudoItem, Folha, Item, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { diaCurto } from '../../utils/campoTexto'
import { CORES } from '../../utils/cores'
import { quantidadesInformadas, textoQuantidade } from '../../utils/estoque'
import { CamposQuantidade, textoItens } from './CamposQuantidade'

type Vista = 'pedidos' | 'tecnicos' | 'baixas'
const ORIGEM = 'supersonic-estoque-origem'

/** Setor de estoque: pedidos, depósito e saldo de cada técnico, e baixas que o Controllr recusou. */
export default function SetorEstoque() {
  const { toast } = useToast()
  const { dados, erro, recarregar } = useConsulta('', lerSetorEstoque, 'Não foi possível carregar o estoque.')
  const [vista, setVista] = useState<Vista>('pedidos')
  const [tecnico, setTecnico] = useState<string | null>(null)
  const [enviando, setEnviando] = useState<{ tecnico: TecnicoEstoque; pedido?: PedidoMaterial } | null>(null)
  const [recusando, setRecusando] = useState<PedidoMaterial | null>(null)
  const [lancando, setLancando] = useState(false)
  const nomeDeposito = (pk: number | null) => dados?.depositos.find((d) => d.storage_pk === pk)?.nome
  const aberto = dados?.tecnicos.find((t) => t.usuario === tecnico)

  async function lancar() {
    setLancando(true)
    try {
      const { erros } = await lancarBaixas()
      if (erros) toast(`${erros} ${erros === 1 ? 'item continua' : 'itens continuam'} sem lançamento.`)
      else toast('Baixas lançadas.', 'sucesso')
      await recarregar()
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível lançar.'))
    } finally {
      setLancando(false)
    }
  }

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuWarehouse} cor={CORES.ferramentas} titulo="Setor de estoque" />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && (
          <>
            <FiltroSegmentado
              rotulo="O que ver"
              opcoes={[
                { chave: 'pedidos', rotulo: 'Pedidos', quantidade: dados.pedidos.length },
                { chave: 'tecnicos', rotulo: 'Técnicos', quantidade: dados.tecnicos.length },
                { chave: 'baixas', rotulo: 'Não lançadas', quantidade: dados.nao_lancadas.length },
              ]}
              ativa={vista}
              onEscolher={setVista}
              cor={CORES.ferramentas}
            />
            {vista === 'pedidos' && dados.pedidos.length === 0 && <EstadoVazio icone={LuCircleCheck} titulo="Nenhum pedido em aberto" />}
            {vista === 'pedidos' &&
              dados.pedidos.map((p) => (
                <Cartao key={p.id} titulo={p.nome} extra={diaCurto(p.criado_em)}>
                  <ul className="campo-lista">
                    {p.itens.map((i) => (
                      <Item key={i.product_pk} titulo={i.nome}>
                        <span className="campo-valor">{textoQuantidade(i.quantidade, i.unidade)}</span>
                      </Item>
                    ))}
                  </ul>
                  {p.observacao && <p className="campo-texto">{p.observacao}</p>}
                  <div className="campo-par">
                    <button type="button" className="botao botao-secundario" onClick={() => setRecusando(p)}>Recusar</button>
                    <button
                      type="button"
                      className="botao botao-primario"
                      onClick={() => {
                        const quem = dados.tecnicos.find((t) => t.usuario === p.tecnico)
                        if (quem) setEnviando({ tecnico: quem, pedido: p })
                      }}
                    >
                      Atender
                    </button>
                  </div>
                </Cartao>
              ))}
            {vista === 'tecnicos' && (
              <Cartao>
                <ul className="campo-lista">
                  {dados.tecnicos.map((t) => (
                    <li key={t.usuario} className="campo-item">
                      <button type="button" className="campo-item-abrir" onClick={() => setTecnico(t.usuario)}>
                        <ConteudoItem icone={<LuUserRound size={20} aria-hidden="true" />} titulo={t.nome} detalhe={nomeDeposito(t.storage_pk) ?? 'Sem depósito'} />
                      </button>
                      {t.storage_pk && (
                        <button type="button" className="botao botao-secundario botao-pequeno" onClick={() => setEnviando({ tecnico: t })}>
                          Abastecer
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </Cartao>
            )}
            {vista === 'baixas' && dados.nao_lancadas.length === 0 && <EstadoVazio icone={LuCircleCheck} titulo="Todas as baixas estão no Controllr" />}
            {vista === 'baixas' && dados.nao_lancadas.length > 0 && (
              <Cartao>
                <ul className="campo-lista">
                  {dados.nao_lancadas.map((b) => (
                    <Item
                      key={b.id}
                      titulo={`${textoQuantidade(b.quantidade)} ${b.nome}`}
                      detalhe={`${b.estornar ? 'Estorno' : 'Baixa'} · ${b.tecnico} · ${diaCurto(b.em)}${b.erro ? `\n${b.erro}` : ''}`}
                    />
                  ))}
                </ul>
                <button type="button" className="botao botao-primario botao-largo" disabled={lancando} aria-busy={lancando} onClick={() => void lancar()}>
                  Lançar no Controllr
                </button>
              </Cartao>
            )}
          </>
        )}
        {dados && aberto && (
          <FolhaTecnico
            key={aberto.usuario}
            tecnico={aberto}
            dados={dados}
            onFechar={() => setTecnico(null)}
            onMudou={() => {
              setTecnico(null)
              toast('Depósito gravado.', 'sucesso')
              void recarregar()
            }}
          />
        )}
        {dados && enviando && (
          <FolhaAbastecer
            {...enviando}
            dados={dados}
            onFechar={() => setEnviando(null)}
            onPronto={(falha) => {
              setEnviando(null)
              if (falha) toast(`Enviado em parte. ${falha}`)
              else toast('Material transferido.', 'sucesso')
              void recarregar()
            }}
          />
        )}
        {recusando && (
          <FolhaRecusar
            pedido={recusando}
            onFechar={() => setRecusando(null)}
            onPronto={() => {
              setRecusando(null)
              toast('Pedido recusado.', 'sucesso')
              void recarregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}

function FolhaTecnico({ tecnico, dados, onFechar, onMudou }: { tecnico: TecnicoEstoque; dados: Dados; onFechar: () => void; onMudou: () => void }) {
  const { toast } = useToast()
  const atual = tecnico.storage_pk && !tecnico.automatico ? String(tecnico.storage_pk) : ''
  const [deposito, setDeposito] = useState(atual)
  const [gravando, setGravando] = useState(false)
  const { dados: saldo, erro } = useConsulta(
    tecnico.usuario,
    async () => (tecnico.storage_pk ? (await lerDeposito(tecnico.storage_pk, tecnico.usuario)).itens.filter((i) => i.saldo !== 0) : []),
    'Não foi possível ler o saldo.',
  )
  const mudou = deposito !== atual
  const reconhecido = tecnico.automatico && dados.depositos.find((d) => d.storage_pk === tecnico.storage_pk)?.nome
  const ocupados = new Set(dados.tecnicos.filter((t) => t.usuario !== tecnico.usuario).map((t) => t.storage_pk))

  async function gravar() {
    setGravando(true)
    try {
      await vincularDeposito(tecnico.usuario, deposito ? Number(deposito) : null)
      onMudou()
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível gravar.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo={tecnico.nome} onFechar={onFechar}>
      <label>
        <span className="campo-rotulo">Depósito no Controllr</span>
        <select className="campo" value={deposito} onChange={(e) => setDeposito(e.target.value)}>
          <option value="">Automático{reconhecido && ` (${reconhecido})`}</option>
          {dados.depositos
            .filter((d) => !ocupados.has(d.storage_pk))
            .map((d) => (
              <option key={d.storage_pk} value={d.storage_pk}>{d.nome}</option>
            ))}
        </select>
      </label>
      {!tecnico.storage_pk && <p className="campo-nota">Nenhum depósito só deste usuário no Controllr. Vincular lá ou escolher aqui.</p>}
      {tecnico.storage_pk && (
        <section>
          <h3 className="campo-rotulo">Saldo</h3>
          {erro && <p className="campo-nota">{erro}</p>}
          {!saldo && !erro && <Skeleton height={60} />}
          {saldo?.length === 0 && <p className="campo-nota">Nenhum material no depósito.</p>}
          <ul className="campo-lista">
            {saldo?.map((i) => (
              <Item key={i.product_pk} titulo={i.nome} detalhe={i.saldo < 0 ? 'Usado sem saldo' : i.acabando ? 'Acabando' : undefined}>
                <span className={`campo-valor${i.acabando ? ' ruim' : ''}`}>{textoQuantidade(i.saldo, i.unidade)}</span>
              </Item>
            ))}
          </ul>
        </section>
      )}
      {tecnico.consumo.length > 0 && (
        <section>
          <h3 className="campo-rotulo">Usado neste mês</h3>
          <ul className="campo-lista">
            {tecnico.consumo.map((c) => (
              <Item key={c.nome} titulo={c.nome}>
                <span className="campo-valor">{textoQuantidade(c.total)}</span>
              </Item>
            ))}
          </ul>
        </section>
      )}
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Voltar</button>
        <button type="button" className="botao botao-primario" disabled={!mudou || gravando} aria-busy={gravando} onClick={() => void gravar()}>
          Gravar
        </button>
      </div>
    </Folha>
  )
}

function FolhaAbastecer({
  tecnico,
  pedido,
  dados,
  onFechar,
  onPronto,
}: {
  tecnico: TecnicoEstoque
  pedido?: PedidoMaterial
  dados: Dados
  onFechar: () => void
  onPronto: (falha: string | null) => void
}) {
  const { toast } = useToast()
  // Os de técnico ficam por último: o depósito geral também pode ter um usuário só. Lembra a última.
  const deTecnico = new Set(dados.tecnicos.map((t) => t.storage_pk))
  const origens = dados.depositos
    .filter((d) => d.storage_pk !== tecnico.storage_pk)
    .sort((a, b) => Number(deTecnico.has(a.storage_pk)) - Number(deTecnico.has(b.storage_pk)))
  const lembrada = Number(localStorage.getItem(ORIGEM))
  const [origem, setOrigem] = useState((origens.find((o) => o.storage_pk === lembrada) ?? origens[0])?.storage_pk ?? 0)
  const [campos, setCampos] = useState<Record<number, string>>(() =>
    Object.fromEntries((pedido?.itens ?? []).map((i) => [i.product_pk, String(i.quantidade).replace('.', ',')])),
  )
  const [gravando, setGravando] = useState(false)
  const { dados: produtos, erro } = useConsulta(
    String(origem),
    async () => (origem ? (await lerDeposito(origem)).itens : []),
    'Não foi possível ler o saldo da origem.',
  )
  const visiveis = produtos?.filter((p) => p.saldo > 0 || pedido?.itens.some((i) => i.product_pk === p.product_pk)) ?? []
  const itens = quantidadesInformadas(campos).filter((i) => visiveis.some((p) => p.product_pk === i.product_pk))
  const semSaldo = visiveis.filter((p) => (itens.find((i) => i.product_pk === p.product_pk)?.quantidade ?? 0) > p.saldo)

  async function transferir() {
    setGravando(true)
    try {
      const { erro: falha } = await abastecerTecnico({ tecnico: tecnico.usuario, origem, itens, ...(pedido ? { pedido: pedido.id } : {}) })
      localStorage.setItem(ORIGEM, String(origem))
      onPronto(falha)
    } catch (ex) {
      toast(textoDoErro(ex, 'Sem resposta. Verificar no Controllr antes de repetir.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo={`Abastecer ${tecnico.nome}`} travada={itens.length > 0} onFechar={onFechar}>
      {pedido && <p className="campo-texto">Pedido: {textoItens(pedido.itens)}.</p>}
      <label>
        <span className="campo-rotulo">Sai de</span>
        <select className="campo" value={origem} onChange={(e) => setOrigem(Number(e.target.value))}>
          {origens.length === 0 && <option value={0}>Nenhum depósito de origem</option>}
          {origens.map((o) => (
            <option key={o.storage_pk} value={o.storage_pk}>{o.nome}</option>
          ))}
        </select>
      </label>
      {erro && <p className="campo-nota">{erro}</p>}
      {!produtos && !erro && <Skeleton height={120} />}
      {produtos && visiveis.length === 0 && <p className="campo-nota">Nenhum material com saldo neste depósito.</p>}
      <CamposQuantidade produtos={visiveis} campos={campos} onMudar={setCampos} rotuloSaldo="Disponível:" />
      {semSaldo.length > 0 && <p className="campo-nota" role="status">Acima do disponível: {semSaldo.map((p) => p.nome).join(', ')}.</p>}
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button
          type="button"
          className="botao botao-primario"
          disabled={itens.length === 0 || semSaldo.length > 0 || gravando}
          aria-busy={gravando}
          onClick={() => void transferir()}
        >
          Transferir
        </button>
      </div>
    </Folha>
  )
}

function FolhaRecusar({ pedido, onFechar, onPronto }: { pedido: PedidoMaterial; onFechar: () => void; onPronto: () => void }) {
  const { toast } = useToast()
  const [motivo, setMotivo] = useState('')
  const [gravando, setGravando] = useState(false)

  async function recusar() {
    setGravando(true)
    try {
      await recusarPedido(pedido.id, motivo.trim())
      onPronto()
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível recusar.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo="Recusar pedido" travada={!!motivo.trim()} onFechar={onFechar}>
      <p className="campo-texto">{pedido.nome}: {textoItens(pedido.itens)}.</p>
      <label>
        <span className="campo-rotulo">Motivo</span>
        <input className="campo" value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="ex.: Compra chega na segunda" />
      </label>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Voltar</button>
        <button type="button" className="botao botao-perigo" disabled={motivo.trim().length < 3 || gravando} aria-busy={gravando} onClick={() => void recusar()}>
          Recusar
        </button>
      </div>
    </Folha>
  )
}
