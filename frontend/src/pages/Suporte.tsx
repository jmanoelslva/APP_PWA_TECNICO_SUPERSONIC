import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { LuClock, LuLocateFixed, LuNavigation, LuRoute, LuSearch, LuSearchX, LuUser, LuWifiOff, LuWrench, LuX } from 'react-icons/lu'
import { ApiError, listarTodasOrdensServico, type OrdemServicoDto } from '../api/client'
import { useSessao } from '../auth/useSessao'
import AguardandoEnvio from '../components/AguardandoEnvio'
import { Aviso } from '../components/Campo'
import { useOnline } from '../hooks/useOnline'
import { copiaDasOs, guardarOsDoDia } from '../utils/copiaOs'
import FiltroSegmentado from '../components/FiltroSegmentado'
import LidoHa from '../components/LidoHa'
import CabecalhoTela from '../components/CabecalhoTela'
import Skeleton from '../components/Skeleton'
import EstadoVazio from '../components/EstadoVazio'
import EstadoErro from '../components/EstadoErro'
import PullToRefresh from '../components/PullToRefresh'
import { agruparPorDia, caminhoOs, enderecoCurto, linkRota, osAtrasada, quandoOs, tituloGrupo } from '../utils/minhasOs'
import { FILTRO_VAZIO, filtrarOs, filtroAtivo, tarefasDaLista, tecnicosDaLista, type FiltroOs, type FiltroQuando } from '../utils/filtroOs'
import { CORES } from '../utils/cores'
import { semServidor } from '../utils/filaAnexos'
import { seloOs } from '../utils/seloOs'
import { ordenarPorDistancia } from '../utils/osPerto'
import { useToast } from '../components/Toast/useToast'
import { formatarDistancia, obterMelhorLocalizacao } from './conexao/localizacao'
import './Suporte.css'

// Busca todas as páginas de OS em aberto: os filtros usam a lista inteira.

// Filtro escolhido vale enquanto o app estiver aberto (volta da OS e continua).
const CHAVE_FILTRO = 'supersonic-tecnico-filtro-os'

function lerFiltro(): FiltroOs {
  try {
    const salvo = sessionStorage.getItem(CHAVE_FILTRO)
    return salvo ? { ...FILTRO_VAZIO, ...(JSON.parse(salvo) as Partial<FiltroOs>) } : FILTRO_VAZIO
  } catch {
    return FILTRO_VAZIO
  }
}

// "Perto de mim" ligado: vale enquanto o app estiver aberto (volta da OS e continua).
let posicaoGuardada: { lat: number; lng: number } | null = null
// Para ordenar bairros e povoados basta; abaixo disso não espera o GPS melhorar.
const PRECISAO_PERTO_M = 100

const OPCOES_QUANDO: { valor: FiltroQuando; rotulo: string }[] = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'hoje', rotulo: 'Até hoje' },
  { valor: 'atrasadas', rotulo: 'Atrasadas' },
  { valor: 'proximas', rotulo: 'Próximas' },
]

export default function Suporte() {
  const navigate = useNavigate()
  const [ordens, setOrdens] = useState<OrdemServicoDto[]>([])
  const [params] = useSearchParams()
  // ?busca= (do cliente) e ?quando= (do Início) valem só nesta visita.
  const buscaDoEndereco = params.get('busca')?.trim() ?? ''
  const quandoDoEndereco = OPCOES_QUANDO.find((o) => o.valor === params.get('quando'))?.valor
  const filtroDoEndereco: FiltroOs | null =
    buscaDoEndereco || quandoDoEndereco
      ? { ...FILTRO_VAZIO, busca: buscaDoEndereco, quando: quandoDoEndereco ?? 'todas' }
      : null
  const chaveDoEndereco = `${buscaDoEndereco}|${quandoDoEndereco ?? ''}`
  const [filtro, setFiltro] = useState<FiltroOs>(() => filtroDoEndereco ?? lerFiltro())
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null)
  const [posicao, setPosicao] = useState(posicaoGuardada)
  const [localizando, setLocalizando] = useState(false)
  const { toast } = useToast()
  const { tecnico } = useSessao()
  // Sem internet: instante da cópia que está na tela.
  const [copiaDe, setCopiaDe] = useState<number | null>(null)
  const online = useOnline()

  // Ao abrir e quando a internet volta.
  useEffect(() => {
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  // Acompanha o filtro quando a tela é reaproveitada.
  const enderecoAnterior = useRef(chaveDoEndereco)
  useEffect(() => {
    if (enderecoAnterior.current === chaveDoEndereco) return
    enderecoAnterior.current = chaveDoEndereco
    setFiltro(filtroDoEndereco ?? lerFiltro())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDoEndereco])

  useEffect(() => {
    if (filtroDoEndereco) return
    try {
      sessionStorage.setItem(CHAVE_FILTRO, JSON.stringify(filtro))
    } catch {
      // sem armazenamento: o filtro vale só nesta tela
    }
  }, [filtro])

  const tarefas = useMemo(() => tarefasDaLista(ordens), [ordens])
  const tecnicos = useMemo(() => tecnicosDaLista(ordens), [ordens])
  // A cópia tem só as OS do dia: sem filtros.
  const filtradas = useMemo(() => (copiaDe != null ? ordens : filtrarOs(ordens, filtro)), [ordens, filtro, copiaDe])
  const grupos = useMemo(() => agruparPorDia(filtradas), [filtradas])
  // Grupos da tela: por dia ou, com "Perto de mim", por distância.
  const secoes = useMemo(() => {
    if (!posicao) {
      return grupos.map((grupo) => {
        const [dia, parado] = tituloGrupo(grupo).split(' · ')
        return { chave: grupo.rotulo, dia, parado, ordens: grupo.ordens.map((os) => ({ os, distanciaM: null as number | null })) }
      })
    }
    const { perto, semLocal } = ordenarPorDistancia(grupos.flatMap((g) => g.ordens), posicao)
    return [
      { chave: 'perto', dia: 'Mais perto primeiro', parado: undefined, ordens: perto },
      { chave: 'sem-local', dia: 'Sem localização no cadastro', parado: undefined, ordens: semLocal.map((os) => ({ os, distanciaM: null })) },
    ].filter((s) => s.ordens.length > 0)
  }, [grupos, posicao])
  const comFiltro = filtroAtivo(filtro)
  // Quantas OS cada opção de "Quando" mostraria com os outros filtros atuais.
  const contagemQuando = useMemo(
    () =>
      Object.fromEntries(OPCOES_QUANDO.map((o) => [o.valor, filtrarOs(ordens, { ...filtro, quando: o.valor }).length])) as Record<
        FiltroQuando,
        number
      >,
    [ordens, filtro],
  )

  function mudar(parcial: Partial<FiltroOs>) {
    setFiltro((atual) => ({ ...atual, ...parcial }))
  }

  function guardarPosicao(nova: typeof posicaoGuardada) {
    posicaoGuardada = nova
    setPosicao(nova)
  }

  async function lerPosicao() {
    const { coords } = await obterMelhorLocalizacao({ pararComPrecisaoM: PRECISAO_PERTO_M })
    return { lat: coords.latitude, lng: coords.longitude }
  }

  async function alternarPerto() {
    if (posicao) {
      guardarPosicao(null)
      return
    }
    if (!navigator.geolocation) {
      toast('Este dispositivo não oferece localização.', 'info')
      return
    }
    setLocalizando(true)
    try {
      guardarPosicao(await lerPosicao())
    } catch {
      toast('Não foi possível obter a localização. Verificar o GPS e a permissão do app.', 'info')
    } finally {
      setLocalizando(false)
    }
  }

  async function carregar() {
    setCarregando(true)
    setErro(null)
    // O técnico andou: refaz as distâncias, se o botão continuar ligado.
    if (posicaoGuardada) lerPosicao().then((nova) => posicaoGuardada && guardarPosicao(nova), () => {})
    try {
      const lidas = await listarTodasOrdensServico({ minhas: false, abertas: true })
      setOrdens(lidas)
      setCopiaDe(null)
      setAtualizadoEm(Date.now())
      void guardarOsDoDia(lidas, tecnico?.username)
    } catch (excecao) {
      const copia = semServidor(excecao) ? copiaDasOs() : null
      if (copia && (ordens.length === 0 || copiaDe != null)) {
        setOrdens(copia.ordens)
        setCopiaDe(copia.em)
        return
      }
      setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar as OS.')
    } finally {
      setCarregando(false)
    }
  }

  return (
    <PullToRefresh aoAtualizar={carregar}>
      <div className="suporte-tela tela-entrada">
        <CabecalhoTela icone={LuWrench} cor={CORES.suporte} titulo="OS" />

        {copiaDe != null && (
          <Aviso tipo="atencao" icone={LuWifiOff} titulo="Sem internet">
            Mostrando as OS salvas às {new Date(copiaDe).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.
          </Aviso>
        )}
        <AguardandoEnvio />

        {carregando && ordens.length === 0 && (
          <ul className="suporte-lista">
            {[0, 1, 2].map((i) => (
              <li key={i} className="ticket-card">
                <Skeleton width="60%" height={15} />
                <Skeleton width="40%" height={12} />
                <Skeleton width="50%" height={12} />
              </li>
            ))}
          </ul>
        )}

        {!carregando && erro && ordens.length === 0 && (
          <EstadoErro mensagem={erro} onTentarDeNovo={carregar} />
        )}

        {!carregando && !erro && ordens.length === 0 && (
          <EstadoVazio
            icone={LuWrench}
            titulo="Nenhuma OS aberta"
            subtitulo="Quando uma OS for agendada, ela aparece aqui."
            acao={{ rotulo: 'Atualizar lista', onClick: carregar }}
          />
        )}

        {ordens.length > 0 && copiaDe == null && (
          <div className="suporte-filtros">
            <div className="suporte-busca">
              <LuSearch size={20} className="suporte-busca-icone" aria-hidden="true" />
              <input
                enterKeyHint="search"
                type="search"
                value={filtro.busca}
                onChange={(e) => mudar({ busca: e.target.value })}
                placeholder="Cliente, endereço ou protocolo"
                aria-label="Buscar OS"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>

            {/* Filtro padrão do app: contagem em destaque e nome embaixo. */}
            <FiltroSegmentado
              opcoes={OPCOES_QUANDO.map((opcao) => ({
                chave: opcao.valor,
                rotulo: opcao.rotulo,
                quantidade: contagemQuando[opcao.valor],
                alerta: opcao.valor === 'atrasadas',
              }))}
              ativa={filtro.quando}
              onEscolher={(quando) => mudar({ quando })}
              cor={CORES.suporte}
              rotulo="Quando"
            />

            <div className="suporte-selects">
              <select
                className="campo"
                value={filtro.etapa}
                onChange={(e) => mudar({ etapa: e.target.value as FiltroOs['etapa'] })}
                aria-label="Etapa"
              >
                <option value="todas">Etapa</option>
                <option value="agendada">Agendada</option>
                <option value="respondida">Respondida</option>
                <option value="iniciada">Em andamento</option>
              </select>
              <select
                className="campo"
                value={filtro.tarefa}
                onChange={(e) => mudar({ tarefa: e.target.value })}
                aria-label="Tipo de serviço"
              >
                <option value="">Serviço</option>
                {/* Mantém a escolha mesmo se o serviço sumiu da lista ao atualizar. */}
                {[...new Set([...tarefas, ...(filtro.tarefa ? [filtro.tarefa] : [])])].map((tarefa) => (
                  <option key={tarefa} value={tarefa}>
                    {tarefa}
                  </option>
                ))}
              </select>
              {/* Só para quem vê OS de mais de um técnico. */}
              {(tecnicos.length > 1 || filtro.tecnico) && (
                <select
                  className="campo"
                  value={filtro.tecnico}
                  onChange={(e) => mudar({ tecnico: e.target.value })}
                  aria-label="Técnico"
                >
                  <option value="">Técnico</option>
                  {[...new Set([...tecnicos, ...(filtro.tecnico ? [filtro.tecnico] : [])])].map((tecnico) => (
                    <option key={tecnico} value={tecnico}>
                      {tecnico}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Falha ao atualizar mantém a última lista lida. */}
            {erro && (
              <p className="suporte-erro" role="alert">
                Não foi possível atualizar. Lista da última leitura.
              </p>
            )}
            <div className="suporte-resumo">
              <span>
                {comFiltro ? `${filtradas.length} de ${ordens.length} OS` : `${ordens.length} OS`}
                {atualizadoEm != null && (
                  <>
                    {' · '}
                    <LidoHa momento={atualizadoEm} prefixo="Atualizado" />
                  </>
                )}
              </span>
              {comFiltro && filtradas.length > 0 && (
                <button type="button" className="suporte-limpar" onClick={() => setFiltro(FILTRO_VAZIO)}>
                  <LuX size={16} /> Limpar filtros
                </button>
              )}
              <button
                type="button"
                className="botao botao-secundario botao-pequeno suporte-perto"
                aria-pressed={!!posicao}
                aria-busy={localizando}
                disabled={localizando}
                onClick={() => void alternarPerto()}
              >
                <LuLocateFixed size={16} aria-hidden="true" /> {localizando ? 'Localizando…' : 'Perto de mim'}
              </button>
            </div>
            <Link to="/rota" className="botao botao-secundario botao-largo" viewTransition>
              <LuRoute size={18} /> Rota do dia
            </Link>
          </div>
        )}

        {ordens.length > 0 && filtradas.length === 0 && (
          <EstadoVazio
            icone={LuSearchX}
            titulo="Nenhuma OS com esses filtros"
            subtitulo={filtro.busca ? `Nenhuma OS aberta para "${filtro.busca}".` : 'Mude ou limpe os filtros acima.'}
            acao={{ rotulo: 'Limpar filtros', onClick: () => setFiltro(FILTRO_VAZIO) }}
          />
        )}

        {secoes.map((secao) => (
            <section key={secao.chave} className="suporte-grupo">
              <h2 className="suporte-grupo-titulo">
                {secao.dia}
                {secao.parado && (
                  <>
                    {' · '}
                    <span className="suporte-grupo-parado">{secao.parado}</span>
                  </>
                )}
                {` · ${secao.ordens.length}`}
              </h2>
              <ul className="suporte-lista suporte-lista-os">
                {secao.ordens.map(({ os, distanciaM }) => {
                  const status = seloOs(os)
                  const titulo = os.task_name ?? (os.op_desc?.trim() || `OS do chamado #${os.ticket_pk ?? '-'}`)
                  const hora = os.op_date_sched?.slice(11, 16)
                  const atrasada = osAtrasada(os)
                  const quando = quandoOs(os.op_date_sched?.slice(0, 10))
                  const endereco = enderecoCurto(os)
                  const rota = linkRota(null, os)
                  return (
                    <li
                      key={os.op_pk ?? os.op_os_pk}
                      className={`ticket-card os-linha${atrasada ? ' ticket-card-atrasada' : ''}`}
                      onClick={(evento) => {
                        // Título e rota já são links.
                        if (os.ticket_pk && !(evento.target as Element).closest('a')) {
                          navigate(caminhoOs(os.ticket_pk, os.op_pk), { state: { os }, viewTransition: true })
                        }
                      }}
                    >
                      {/* Hora numa coluna fixa: é o que o técnico procura primeiro. */}
                      <span className="os-linha-hora">
                        {hora || '—'}
                        {/* Fora do grupo por dia, a data vai no cartão. */}
                        {posicao && quando && quando !== 'Hoje' && <small>{quando}</small>}
                      </span>
                      <span className="os-linha-meio">
                        {/* Link: teclado e leitor de tela. O toque no resto do cartão é do <li>. */}
                        {os.ticket_pk ? (
                          <Link to={caminhoOs(os.ticket_pk, os.op_pk)} state={{ os }} className="ticket-assunto os-linha-abrir" viewTransition>
                            {titulo}
                          </Link>
                        ) : (
                          <span className="ticket-assunto">{titulo}</span>
                        )}
                        {os.client_complete_name && <span className="ticket-cliente">{os.client_complete_name}</span>}
                        {distanciaM != null && (
                          <span className="os-linha-distancia">
                            <LuNavigation size={13} aria-hidden="true" /> {formatarDistancia(distanciaM)}
                          </span>
                        )}
                        {endereco && <span className="os-linha-endereco">{endereco}</span>}
                        {tecnicos.length > 1 && (
                          <span className="os-linha-tecnico">
                            <LuUser size={14} aria-hidden="true" />
                            {os.staff_username?.trim() || 'Sem técnico'}
                          </span>
                        )}
                        <span className="os-linha-selos">
                          {/* Nos dias anteriores, a data já diz. */}
                          {atrasada && quando === 'Hoje' && (
                            <span className="ticket-status-badge os-selo-atraso">
                              <LuClock size={13} aria-hidden="true" />
                              Atrasada
                            </span>
                          )}
                          <span className={`ticket-status-badge ${status.classe}`}>{status.texto}</span>
                        </span>
                      </span>
                      {rota && (
                        <a
                          href={rota}
                          target="_blank"
                          rel="noreferrer"
                          className="os-linha-rota acao-ir"
                          aria-label="Rota até o cliente"
                        >
                          <LuNavigation size={22} />
                        </a>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        {copiaDe != null && (
          <p className="campo-nota">Endereço, telefone, CTO, porta e usuário de cada OS ficam disponíveis. Sinal e conexão precisam de internet.</p>
        )}
      </div>
    </PullToRefresh>
  )
}
