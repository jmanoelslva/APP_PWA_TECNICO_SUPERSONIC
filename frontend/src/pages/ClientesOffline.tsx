import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LuBox, LuCable, LuChevronDown, LuListFilter, LuMap, LuPhone, LuSearch, LuSearchX, LuTriangleAlert, LuUser, LuWifi, LuWifiOff } from 'react-icons/lu'
import { ApiError, listarCpeOffline, listarDps, motivosOffline, type CpeDto, type DpDto, type MotivoOfflineDto } from '../api/client'
import Abas, { useAbaLembrada, type Aba } from '../components/Abas'
import CabecalhoTela from '../components/CabecalhoTela'
import { Aviso } from '../components/Campo'
import LidoHa from '../components/LidoHa'
import FiltroSegmentado, { type OpcaoSegmentada } from '../components/FiltroSegmentado'
import EstadoVazio from '../components/EstadoVazio'
import EstadoErro from '../components/EstadoErro'
import PullToRefresh from '../components/PullToRefresh'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import { CORES } from '../utils/cores'
import { linkLigarDoCliente } from '../utils/contato'
import { eventosPon } from '../utils/eventosPon'
import { formatarDataHora } from '../utils/formatacao'
import {
  ORDEM_GRUPOS,
  ctosComVariosOffline,
  grupoOffline,
  instanteDaQueda,
  tempoOffline,
  type GrupoOffline,
} from '../utils/offline'
import { ORDEM_MOTIVOS, ROTULO_CURTO_MOTIVO, ROTULO_MOTIVO, motivoOffline, type MotivoOffline, type TipoMotivo } from '../utils/motivoOffline'
import AbaMapaOffline from './offline/AbaMapaOffline'
import { useVerMais } from '../hooks/useVerMais'
import FolhaFiltro from './offline/FolhaFiltro'
import SeloMotivo from './offline/SeloMotivo'
import { ICONE_MOTIVO } from './offline/iconesMotivo'
import './ClientesOffline.css'

// Páginas grandes: a tela agrupa a lista inteira.
const TAMANHO_PAGINA = 200
// PPPoEs por pedido de motivos (cada um consulta Controllr e Coletor).
const LOTE_MOTIVOS = 50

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
  motivo: MotivoOffline | null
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
  // Motivo por PPPoE; chega depois da lista, em lotes.
  const [motivos, setMotivos] = useState<Map<string, MotivoOfflineDto>>(new Map())
  const [lendoMotivos, setLendoMotivos] = useState(false)
  const [motivoFiltro, setMotivoFiltro] = useState<TipoMotivo | null>(null)
  const [folhaFiltro, setFolhaFiltro] = useState<'motivo' | 'cto' | null>(null)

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

  // Motivos dos PPPoEs ainda sem leitura; um lote por vez.
  useEffect(() => {
    if (lendoMotivos) return
    const faltam = cpes.map((c) => c.username).filter((u): u is string => !!u && !motivos.has(u))
    if (faltam.length === 0) return
    const lote = [...new Set(faltam)].slice(0, LOTE_MOTIVOS)
    setLendoMotivos(true)
    motivosOffline(lote)
      .then((resposta) => {
        setMotivos((atual) => {
          const novo = new Map(atual)
          for (const u of lote) novo.set(u, { username: u, erro: true })
          for (const m of resposta.results) novo.set(m.username, m)
          return novo
        })
      })
      // Falha: marca o lote como lido sem motivo (o cartão segue sem o selo).
      .catch(() => setMotivos((atual) => new Map([...atual, ...lote.map((u): [string, MotivoOfflineDto] => [u, { username: u, erro: true }])])))
      .finally(() => setLendoMotivos(false))
  }, [cpes, motivos, lendoMotivos])

  async function carregar() {
    setCarregando(true)
    setErro(null)
    setMotivos(new Map())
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
      else toast('Cliente sem telefone cadastrado.', 'info')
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
        const motivo = cpe.username ? motivoOffline(motivos.get(cpe.username)) : null
        return { cpe, instante, grupo: grupoOffline(instante, agora), motivo }
      })
      .sort((a, b) => (b.instante ?? -Infinity) - (a.instante ?? -Infinity))
  }, [cpes, atualizadoEm, motivos])

  const quedasPon = useMemo(() => eventosPon(cpes, motivos), [cpes, motivos])
  const ctosVarios = useMemo(() => ctosComVariosOffline(cpes), [cpes])
  const offlinePorCto = useMemo(() => new Map(ctosVarios.map((cto) => [cto.dpPk, cto.quantidade])), [ctosVarios])

  const termoBusca = normalizar(busca.trim())
  // Busca e CTO valem para tudo; o período só escolhe o grupo.
  const filtrados = useMemo(
    () =>
      itens.filter(
        (item) =>
          (!termoBusca || bateBusca(item.cpe, termoBusca)) &&
          (!ctoFiltro || item.cpe.dp_pk === ctoFiltro.pk) &&
          (!motivoFiltro || item.motivo?.tipo === motivoFiltro),
      ),
    [itens, termoBusca, ctoFiltro, motivoFiltro],
  )
  // Contagem por motivo antes do filtro de motivo (busca e CTO valem).
  const porMotivo = useMemo(() => {
    const contagem = new Map<TipoMotivo, number>()
    for (const item of itens) {
      if (!item.motivo) continue
      if (termoBusca && !bateBusca(item.cpe, termoBusca)) continue
      if (ctoFiltro && item.cpe.dp_pk !== ctoFiltro.pk) continue
      contagem.set(item.motivo.tipo, (contagem.get(item.motivo.tipo) ?? 0) + 1)
    }
    return ORDEM_MOTIVOS.filter((t) => contagem.has(t)).map((t) => ({ tipo: t, quantidade: contagem.get(t)! }))
  }, [itens, termoBusca, ctoFiltro])
  const motivosPendentes = cpes.some((c) => c.username && !motivos.has(c.username))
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
  const itensVisiveis = useMemo(() => (periodo === 'todos' ? ORDEM_GRUPOS : [periodo]).flatMap((g) => porGrupo.get(g)!), [porGrupo, periodo])
  const cpesVisiveis = useMemo(() => itensVisiveis.map((item) => item.cpe), [itensVisiveis])
  const visiveis = itensVisiveis.length
  const [mostrar, verMais] = useVerMais('offline', `${termoBusca}|${ctoFiltro?.pk ?? ''}|${motivoFiltro ?? ''}|${periodo}`)
  const aindaCarregandoLista = cpes.length < total
  const filtroAtivo = Boolean(termoBusca || ctoFiltro || motivoFiltro || periodo !== 'todos')

  function limparFiltros() {
    setBusca('')
    setCtoFiltro(null)
    setMotivoFiltro(null)
    setPeriodo('todos')
  }

  function cartao({ cpe, instante, motivo }: ItemOffline) {
    const dp = cpe.dp_pk != null ? dpsPorPk.get(cpe.dp_pk) : undefined
    // Lido, mas sem resposta: diferente de ainda pendente.
    const motivoFalhou = !motivo && !!cpe.username && motivos.has(cpe.username)
    const contrato = cpe.contract_number ?? cpe.contract_pk
    const identificacao = [contrato != null && `Contrato ${contrato}`, cpe.username, !cpe.dp_name && 'Sem CTO gravada']
    const nestaCto = cpe.dp_pk != null ? offlinePorCto.get(cpe.dp_pk) : undefined
    return (
      <li key={cpe.pk} className="clientes-offline-card">
        <strong className="clientes-offline-nome">{cpe.client_complete_name ?? cpe.username ?? `CPE #${cpe.pk}`}</strong>
        <p className="clientes-offline-ultima">
          <span className="clientes-offline-tempo">{tempoOffline(instante)}</span>
          {instante != null && ` · desde ${formatarDataHora(cpe.date_acct || cpe.date_auth)}`}
        </p>
        {motivo && <SeloMotivo motivo={motivo} passo />}
        {motivoFalhou && <p className="clientes-offline-sem-motivo">Não foi possível consultar o motivo.</p>}
        {cpe.dp_name && (
          <div className="clientes-offline-cto">
            <i style={{ background: dp?.cor || '#555555' }} aria-hidden="true" />
            <span>
              {cpe.dp_name}
              {!!cpe.dp_port && ` · porta ${cpe.dp_port}`}
            </span>
            {nestaCto && <em className="clientes-offline-selo">{nestaCto} nesta CTO</em>}
          </div>
        )}
        <p>{identificacao.filter(Boolean).join(' · ')}</p>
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
              {!aindaCarregandoLista && motivosPendentes && <span> · lendo os motivos…</span>}
            </p>

            {quedasPon.length > 0 && (
              <Aviso
                tipo="erro"
                icone={LuTriangleAlert}
                titulo={quedasPon.length === 1 ? `Queda na PON ${quedasPon[0].porta ?? ''}`.trim() : `Queda em ${quedasPon.length} PONs`}
              >
                {quedasPon.map((q) => (
                  <span key={q.chave}>
                    {[
                      quedasPon.length > 1 && `PON ${q.porta ?? ''}`.trim(),
                      q.olt,
                      `${q.clientes} ${q.clientes === 1 ? 'cliente offline' : 'clientes offline'}`,
                    ].filter(Boolean).join(' · ')}
                  </span>
                ))}
                {motivoFiltro !== 'pon' && (
                  <button type="button" className="botao botao-secundario botao-pequeno clientes-offline-pon" onClick={() => setMotivoFiltro('pon')}>
                    Ver só estes clientes
                  </button>
                )}
              </Aviso>
            )}

            {/* Motivo e CTO: uma linha; a escolha abre em folha. Vários offline na mesma CTO = provável problema coletivo. */}
            <div className="clientes-offline-filtros">
              <button
                type="button"
                className={motivoFiltro ? 'ativo' : undefined}
                onClick={() => setFolhaFiltro('motivo')}
                disabled={porMotivo.length === 0 && !motivoFiltro}
              >
                <LuListFilter size={18} aria-hidden="true" />
                <span>
                  <small>Motivo</small>
                  <strong>{motivoFiltro ? ROTULO_CURTO_MOTIVO[motivoFiltro] : motivosPendentes ? 'Lendo…' : 'Todos'}</strong>
                </span>
                <LuChevronDown size={18} aria-hidden="true" />
              </button>
              <button type="button" className={ctoFiltro ? 'ativo' : undefined} onClick={() => setFolhaFiltro('cto')}>
                <LuBox size={18} aria-hidden="true" />
                <span>
                  <small>CTO</small>
                  <strong>{ctoFiltro ? ctoFiltro.nome : 'Todas'}</strong>
                </span>
                {!ctoFiltro && ctosVarios.length > 0 && (
                  <b aria-label={`${ctosVarios.length} CTOs com mais de um offline`}>{ctosVarios.length}</b>
                )}
                <LuChevronDown size={18} aria-hidden="true" />
              </button>
            </div>

            <FiltroSegmentado opcoes={abasPeriodo} ativa={periodo} onEscolher={setPeriodo} rotulo="Tempo offline" />

            {visiveis === 0 && (
              <EstadoVazio
                icone={LuSearchX}
                titulo="Nenhum cliente offline com esses filtros"
                acao={filtroAtivo ? { rotulo: 'Limpar filtros', onClick: limparFiltros } : undefined}
              />
            )}

            {exibicao === 'mapa' && visiveis > 0 && <AbaMapaOffline cpes={cpesVisiveis} dpsPorPk={dpsPorPk} motivos={motivos} />}

            {exibicao === 'lista' && visiveis > 0 && (
              <ul className="clientes-offline-lista clientes-offline-itens">{itensVisiveis.slice(0, mostrar).map(cartao)}</ul>
            )}

            {exibicao === 'lista' && visiveis > mostrar && (
              <button type="button" className="botao botao-secundario botao-bloco clientes-offline-ver-mais" onClick={verMais}>
                Ver mais ({visiveis - mostrar})
              </button>
            )}

            {erro && <p className="clientes-offline-erro-mais">{erro}</p>}

            {folhaFiltro === 'motivo' && (
              <FolhaFiltro<TipoMotivo>
                titulo="Motivo"
                rotuloTodos="Todos os motivos"
                total={porMotivo.reduce((soma, m) => soma + m.quantidade, 0)}
                opcoes={porMotivo.map(({ tipo, quantidade }) => {
                  const Icone = ICONE_MOTIVO[tipo]
                  return { chave: tipo, rotulo: ROTULO_MOTIVO[tipo], quantidade, classe: `motivo-${tipo}`, marca: <Icone size={20} aria-hidden="true" /> }
                })}
                ativa={motivoFiltro}
                onEscolher={setMotivoFiltro}
                onFechar={() => setFolhaFiltro(null)}
              />
            )}
            {folhaFiltro === 'cto' && (
              <FolhaFiltro<number>
                titulo="CTO"
                subtitulo={ctosVarios.length > 0 ? 'CTOs com mais de um offline: provável problema na rede, não na casa do cliente.' : 'Nenhuma CTO com mais de um offline.'}
                rotuloTodos="Todas as CTOs"
                total={cpes.length}
                opcoes={ctosVarios.map((cto) => ({
                  chave: cto.dpPk,
                  rotulo: cto.nome,
                  quantidade: cto.quantidade,
                  marca: <i className="folha-filtro-cor" style={{ background: dpsPorPk.get(cto.dpPk)?.cor || '#555555' }} aria-hidden="true" />,
                }))}
                ativa={ctoFiltro?.pk ?? null}
                onEscolher={(pk) => {
                  const cto = ctosVarios.find((c) => c.dpPk === pk)
                  setCtoFiltro(cto ? { pk: cto.dpPk, nome: cto.nome } : null)
                }}
                onFechar={() => setFolhaFiltro(null)}
              />
            )}
          </>
        )}
      </div>
    </PullToRefresh>
  )
}
