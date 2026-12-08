import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LuCable, LuMap, LuPhone, LuSearch, LuSearchX, LuTriangleAlert, LuUser, LuWifi, LuWifiOff, LuX } from 'react-icons/lu'
import { ApiError, listarCpeOffline, listarDps, type CpeDto, type DpDto } from '../api/client'
import Abas, { useAbaLembrada, type Aba } from '../components/Abas'
import CabecalhoTela from '../components/CabecalhoTela'
import LidoHa from '../components/LidoHa'
import FiltroSegmentado, { type OpcaoSegmentada } from '../components/FiltroSegmentado'
import EstadoVazio from '../components/EstadoVazio'
import EstadoErro from '../components/EstadoErro'
import PullToRefresh from '../components/PullToRefresh'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import { CORES } from '../utils/cores'
import { linkLigarDoCliente } from '../utils/contato'
import { formatarDataHora } from '../utils/formatacao'
import {
  ORDEM_GRUPOS,
  ROTULO_GRUPO,
  ctosComVariosOffline,
  grupoOffline,
  instanteDaQueda,
  tempoOffline,
  type GrupoOffline,
} from '../utils/offline'
import AbaMapaOffline from './offline/AbaMapaOffline'
import './ClientesOffline.css'

// Páginas grandes: a tela agrupa a lista inteira.
const TAMANHO_PAGINA = 200

type Periodo = 'todos' | GrupoOffline

type Exibicao = 'lista' | 'mapa'
const ABAS_EXIBICAO: Aba<Exibicao>[] = [
  { chave: 'lista', rotulo: 'Lista' },
  { chave: 'mapa', rotulo: 'Mapa' },
]

interface ItemOffline {
  cpe: CpeDto
  instante: number | null
  grupo: GrupoOffline
}

function normalizar(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

function bateBusca(cpe: CpeDto, termo: string): boolean {
  const alvo = [cpe.client_complete_name, cpe.username, cpe.dp_name, cpe.contract_number, cpe.contract_pk]
    .filter((v) => v != null)
    .map((v) => normalizar(String(v)))
  return alvo.some((v) => v.includes(termo))
}

export default function ClientesOffline() {
  const { toast } = useToast()
  const [cpes, setCpes] = useState<CpeDto[]>([])
  const [carregando, setCarregando] = useState(true)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null)
  const [busca, setBusca] = useState('')
  const [periodo, setPeriodo] = useState<Periodo>('todos')
  const [ctoFiltro, setCtoFiltro] = useState<{ pk: number; nome: string } | null>(null)
  // Cor de cada CTO; se falhar, cor padrão.
  const [dpsPorPk, setDpsPorPk] = useState<Map<number, DpDto>>(new Map())
  const [ligandoPk, setLigandoPk] = useState<number | null>(null)
  const [exibicao, setExibicao] = useAbaLembrada('supersonic-tecnico-aba-offline', ABAS_EXIBICAO)

  useEffect(() => {
    carregar()
    listarDps()
      .then((resposta) => setDpsPorPk(new Map(resposta.results.map((dp) => [dp.pk, dp]))))
      .catch(() => {})
  }, [])

  // Busca só filtra o que a lista já tem; o resto chega sozinho em segundo plano.
  useEffect(() => {
    if (carregando || carregandoMais || erro) return
    if (cpes.length < total) carregarMais()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregando, carregandoMais, cpes.length, total, erro])

  async function carregar() {
    setCarregando(true)
    setErro(null)
    try {
      const resposta = await listarCpeOffline({ start: 0, limit: TAMANHO_PAGINA })
      setCpes(resposta.results)
      setTotal(resposta.total)
      setAtualizadoEm(Date.now())
    } catch (excecao) {
      setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar os clientes offline.')
    } finally {
      setCarregando(false)
    }
  }

  async function carregarMais() {
    setCarregandoMais(true)
    try {
      const resposta = await listarCpeOffline({ start: cpes.length, limit: TAMANHO_PAGINA })
      setCpes((atual) => [...atual, ...resposta.results])
      setTotal(resposta.total)
    } catch (excecao) {
      // Falha mantém o que já carregou.
      setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar mais clientes.')
    } finally {
      setCarregandoMais(false)
    }
  }

  async function ligar(cpe: CpeDto) {
    if (!cpe.client_pk || ligandoPk != null) return
    setLigandoPk(cpe.client_pk)
    try {
      const link = await linkLigarDoCliente(cpe.client_pk)
      if (link) window.location.href = link
      else toast('Cliente sem telefone cadastrado.')
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível buscar o telefone.')
    } finally {
      setLigandoPk(null)
    }
  }

  // Do que caiu mais recente ao mais antigo; "nunca conectou" no fim.
  const itens = useMemo<ItemOffline[]>(() => {
    // Grupos relativos ao momento da leitura (o mesmo do "Atualizado há").
    const agora = atualizadoEm ?? 0
    return cpes
      .map((cpe) => {
        const instante = instanteDaQueda(cpe)
        return { cpe, instante, grupo: grupoOffline(instante, agora) }
      })
      .sort((a, b) => (b.instante ?? -Infinity) - (a.instante ?? -Infinity))
  }, [cpes, atualizadoEm])

  const ctosVarios = useMemo(() => ctosComVariosOffline(cpes), [cpes])
  const offlinePorCto = useMemo(() => new Map(ctosVarios.map((cto) => [cto.dpPk, cto.quantidade])), [ctosVarios])

  const termoBusca = normalizar(busca.trim())
  // Busca e CTO valem para tudo; o período só escolhe o grupo.
  const filtrados = useMemo(
    () =>
      itens.filter(
        (item) => (!termoBusca || bateBusca(item.cpe, termoBusca)) && (!ctoFiltro || item.cpe.dp_pk === ctoFiltro.pk),
      ),
    [itens, termoBusca, ctoFiltro],
  )
  const porGrupo = useMemo(() => {
    const mapa = new Map<GrupoOffline, ItemOffline[]>(ORDEM_GRUPOS.map((g) => [g, []]))
    for (const item of filtrados) mapa.get(item.grupo)!.push(item)
    return mapa
  }, [filtrados])

  const abasPeriodo: OpcaoSegmentada<Periodo>[] = [
    { chave: 'todos', rotulo: 'Todos', quantidade: filtrados.length },
    { chave: 'hoje', rotulo: 'Hoje', quantidade: porGrupo.get('hoje')!.length, alerta: true },
    { chave: 'semana', rotulo: '1–7 dias', quantidade: porGrupo.get('semana')!.length },
    { chave: 'antigos', rotulo: '+7 dias', quantidade: porGrupo.get('antigos')!.length },
    { chave: 'nunca', rotulo: 'Nunca', quantidade: porGrupo.get('nunca')!.length },
  ]
  const gruposVisiveis = periodo === 'todos' ? ORDEM_GRUPOS : [periodo]
  const visiveis = gruposVisiveis.reduce((soma, g) => soma + porGrupo.get(g)!.length, 0)
  const cpesVisiveis = useMemo(
    () => (periodo === 'todos' ? ORDEM_GRUPOS : [periodo]).flatMap((g) => porGrupo.get(g)!.map((item) => item.cpe)),
    [porGrupo, periodo],
  )
  const aindaCarregandoLista = cpes.length < total
  const filtroAtivo = Boolean(termoBusca || ctoFiltro || periodo !== 'todos')

  function limparFiltros() {
    setBusca('')
    setCtoFiltro(null)
    setPeriodo('todos')
  }

  function cartao({ cpe, instante }: ItemOffline) {
    const dp = cpe.dp_pk != null ? dpsPorPk.get(cpe.dp_pk) : undefined
    const nestaCto = cpe.dp_pk != null ? offlinePorCto.get(cpe.dp_pk) : undefined
    return (
      <li key={cpe.pk} className="clientes-offline-card">
        <div className="clientes-offline-topo">
          <strong>{cpe.client_complete_name ?? cpe.username ?? `CPE #${cpe.pk}`}</strong>
          <span className="clientes-offline-tempo">{tempoOffline(instante)}</span>
        </div>
        {instante != null && (
          <p className="clientes-offline-ultima">Última conexão: {formatarDataHora(cpe.date_acct || cpe.date_auth)}</p>
        )}
        {cpe.dp_name ? (
          <div className="clientes-offline-cto">
            <i style={{ background: dp?.cor || '#555555' }} aria-hidden="true" />
            <span>
              {cpe.dp_name}
              {cpe.dp_port != null && ` · porta ${cpe.dp_port}`}
            </span>
            {nestaCto && <em className="clientes-offline-selo">{nestaCto} nesta CTO</em>}
          </div>
        ) : (
          <div className="clientes-offline-cto clientes-offline-sem-cto">Sem CTO gravada</div>
        )}
        <p>
          {(cpe.contract_number ?? cpe.contract_pk) != null && `Contrato ${cpe.contract_number ?? cpe.contract_pk}`}
          {cpe.username && ` · ${cpe.username}`}
        </p>
        {/* Uma linha só: ícone em cima, rótulo curto embaixo, colunas iguais. */}
        <div className="grade-acoes">
          <Link className="grade-acao acao-rede" to={`/conexao?cpe_pk=${cpe.pk}`} viewTransition>
            <LuWifi size={20} aria-hidden="true" />
            Conexão
          </Link>
          {cpe.username ? (
            <Link
              className="grade-acao acao-rede"
              to={`/onu?username=${encodeURIComponent(cpe.username)}`}
              viewTransition
            >
              <LuCable size={20} aria-hidden="true" />
              ONU
            </Link>
          ) : (
            <span className="grade-acao desabilitada" aria-hidden="true">
              <LuCable size={20} />
              ONU
            </span>
          )}
          {cpe.client_pk ? (
            <>
              <Link className="grade-acao acao-ir" to={`/mapa?cliente=${cpe.client_pk}`} viewTransition>
                <LuMap size={20} aria-hidden="true" />
                Mapa
              </Link>
              <button
                type="button"
                className="grade-acao acao-contato"
                onClick={() => void ligar(cpe)}
                aria-busy={ligandoPk === cpe.client_pk}
                disabled={ligandoPk != null}
              >
                <LuPhone size={20} aria-hidden="true" />
                Ligar
              </button>
              <Link className="grade-acao acao-registro" to={`/clientes/${cpe.client_pk}`} viewTransition>
                <LuUser size={20} aria-hidden="true" />
                Cliente
              </Link>
            </>
          ) : null}
        </div>
      </li>
    )
  }

  return (
    <PullToRefresh aoAtualizar={carregar}>
      <div className="clientes-offline-tela tela-entrada">
        <CabecalhoTela
          icone={LuWifiOff}
          cor={CORES.offline}
          titulo="Clientes offline"
        />
        {cpes.length > 0 && <Abas abas={ABAS_EXIBICAO} ativa={exibicao} onEscolher={setExibicao} rotulo="Exibição" />}

        {!carregando && (cpes.length > 0 || erro == null) && (
          <div className="clientes-offline-busca">
            <LuSearch size={20} />
            <input
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar cliente offline"
              placeholder="Nome, usuário, contrato ou CTO"
            />
          </div>
        )}

        {carregando && (
          <ul className="clientes-offline-lista">
            {[0, 1, 2].map((i) => (
              <li key={i} className="clientes-offline-card">
                <Skeleton width="60%" height={15} />
                <Skeleton width="40%" height={12} />
              </li>
            ))}
          </ul>
        )}

        {!carregando && erro && cpes.length === 0 && (
          <EstadoErro mensagem={erro} onTentarDeNovo={carregar} />
        )}

        {!carregando && !erro && cpes.length === 0 && (
          <EstadoVazio icone={LuWifiOff} titulo="Nenhum cliente offline" subtitulo="Todos os clientes com contrato ativo estão conectados." />
        )}

        {cpes.length > 0 && (
          <>
            <p className="clientes-offline-total">
              {total} {total === 1 ? 'cliente offline' : 'clientes offline'}
              {atualizadoEm != null && (
                <span>
                  {' · '}
                  <LidoHa momento={atualizadoEm} prefixo="Atualizado" />
                </span>
              )}
              {aindaCarregandoLista && <span> · carregando mais…</span>}
            </p>

            {/* Vários offline na mesma CTO: provável problema coletivo
                (fibra, CTO, splitter), não da casa do cliente. */}
            {exibicao === 'lista' && ctosVarios.length > 0 && !ctoFiltro && (
              <section className="clientes-offline-alerta">
                <h2>
                  <LuTriangleAlert size={16} aria-hidden="true" /> CTOs com mais de um offline
                </h2>
                <ul>
                  {ctosVarios.map((cto) => (
                    <li key={cto.dpPk}>
                      <button type="button" onClick={() => setCtoFiltro({ pk: cto.dpPk, nome: cto.nome })}>
                        <i style={{ background: dpsPorPk.get(cto.dpPk)?.cor || '#555555' }} aria-hidden="true" />
                        <span>{cto.nome}</span>
                        <b>{cto.quantidade}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <FiltroSegmentado opcoes={abasPeriodo} ativa={periodo} onEscolher={setPeriodo} rotulo="Tempo offline" />

            {ctoFiltro && (
              <div className="clientes-offline-filtros-linha">
                <button type="button" className="clientes-offline-filtro-cto" onClick={() => setCtoFiltro(null)}>
                  <span>{ctoFiltro.nome}</span>
                  <LuX size={16} aria-label="Remover o filtro da CTO" />
                </button>
              </div>
            )}

            {visiveis === 0 && (
              <EstadoVazio
                icone={LuSearchX}
                titulo="Nenhum cliente offline com esses filtros"
                acao={filtroAtivo ? { rotulo: 'Limpar filtros', onClick: limparFiltros } : undefined}
              />
            )}

            {exibicao === 'mapa' && visiveis > 0 && <AbaMapaOffline cpes={cpesVisiveis} dpsPorPk={dpsPorPk} />}

            {exibicao === 'lista' && gruposVisiveis.map((grupo) => {
              const lista = porGrupo.get(grupo)!
              if (lista.length === 0) return null
              return (
                <section key={grupo} className="clientes-offline-grupo">
                  {periodo === 'todos' && (
                    <h2 className={`clientes-offline-grupo-titulo grupo-${grupo}`}>
                      {ROTULO_GRUPO[grupo]} <span>{lista.length}</span>
                    </h2>
                  )}
                  <ul className="clientes-offline-lista">{lista.map(cartao)}</ul>
                </section>
              )
            })}

            {erro && <p className="clientes-offline-erro-mais">{erro}</p>}
          </>
        )}
      </div>
    </PullToRefresh>
  )
}
