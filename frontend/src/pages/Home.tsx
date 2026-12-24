import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { nomeExibicao } from '../utils/nomeTecnico'
import { limparRascunhosFinalizacao } from '../utils/rascunhoFinalizacao'
import {
  LuCalendarClock,
  LuChevronRight,
  LuHammer,
  LuMap,
  LuServer,
  LuWaypoints,
  LuWifiOff,
} from 'react-icons/lu'
// Atalhos com ícones Lucide, iguais aos da barra de baixo.
import { useSessao } from '../auth/useSessao'
import { usePermissao } from '../auth/usePermissao'
import { CORES, comAlpha } from '../utils/cores'
import { usePwaInstall } from '../hooks/usePwaInstall'
import { useColetorOlt } from '../hooks/useColetorOlt'
import { suspenderAvisos, useAvisos } from '../hooks/useAvisos'
import { useBuscaUnica } from '../hooks/useBuscaUnica'
import CampoBusca from '../components/CampoBusca'
import GruposBusca, { ListaBusca } from '../components/GruposBusca'
import ModalInstalarIos from '../components/ModalInstalarIos'
import FolhaPermitirLocalizacao from '../components/FolhaPermitirLocalizacao'
import ModalConfirmarLogout from '../components/ModalConfirmarLogout'
import LeitorCodigoBarras from '../components/LeitorCodigoBarras'
import FolhaConfiguracoes from '../components/FolhaConfiguracoes'
import MinhasOsHoje, { type ResumoDoDia } from '../components/MinhasOsHoje'
import PullToRefresh from '../components/PullToRefresh'
import {
  listarCpeOffline,
  resumoDoDia,
  type CpeDto,
} from '../api/client'
import { dataParaFormatoServidor, iniciais } from '../utils/formatacao'
import { ctosComVariosOffline } from '../utils/offline'
import { useEventosPon } from '../hooks/useEventosPon'
import './Home.css'

function saudacaoPorHorario(nome: string): string {
  const hora = new Date().getHours()
  const periodo = hora >= 5 && hora < 12 ? 'Bom dia' : hora >= 12 && hora < 18 ? 'Boa tarde' : 'Boa noite'
  return `${periodo}, ${nome}!`
}

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? `1 ${um}` : `${n} ${varios}`
}

/** Data de hoje ("quarta-feira, 04/11") — as quantidades ficam nos números abaixo. */
function textoHoje(): string {
  return new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })
}

// Lista inteira (até 500) para contar também as CTOs com mais de um offline.
async function lerOffline(): Promise<{ total: number; ctos: number; cpes: CpeDto[] }> {
  const resposta = await listarCpeOffline({ start: 0, limit: 500 })
  return { total: resposta.total, ctos: ctosComVariosOffline(resposta.results).length, cpes: resposta.results }
}

export default function Home() {
  const { tecnico, sair } = useSessao()
  const { pode } = usePermissao()
  const navigate = useNavigate()
  const { podeInstalar, aoClicarInstalar, modalIosAberto, fecharModalIos } = usePwaInstall()
  const [configuracoesAberta, setConfiguracoesAberta] = useState(false)
  const [confirmarSairAberto, setConfirmarSairAberto] = useState(false)
  const coletorOlt = useColetorOlt()
  // Resumo do dia embaixo da saudação (vem de "Minhas OS de hoje").
  const [resumoDia, setResumoDia] = useState<ResumoDoDia | null>(null)
  // Rota própria: a lista de OS tira as finalizadas.
  const [progresso, setProgresso] = useState<{ total: number; concluidas: number } | null>(null)
  const [totalOffline, setTotalOffline] = useState<number | null>(null)
  const [ctosComProblema, setCtosComProblema] = useState(0)
  const [cpesOffline, setCpesOffline] = useState<CpeDto[] | null>(null)
  // Queda em massa numa PON: vira destaque na linha do atalho, sem quadro próprio.
  const quedasPon = useEventosPon(pode('tela_offline') ? cpesOffline : null)
  function aplicarOffline(resumo: { total: number; ctos: number; cpes: CpeDto[] }) {
    setTotalOffline(resumo.total)
    setCtosComProblema(resumo.ctos)
    setCpesOffline(resumo.cpes)
  }
  const avisos = useAvisos()
  // Por que o interruptor está travado, quando está.
  const dicaAvisos =
    avisos.estado === 'instalar'
      ? 'Instale o app na tela inicial para receber'
      : avisos.estado === 'sem-suporte'
        ? 'Este navegador não recebe avisos'
        : avisos.estado === 'bloqueado'
          ? 'Notificações bloqueadas nas configurações do celular'
          : null

  // Busca ao vivo no topo; Enter abre a busca completa.
  const [busca, setBusca] = useState('')
  const { clientes: resultadosBusca, onus: onusBusca, conexoes: conexoesBusca, mais: maisClientes, maisConexoes, total: totalBusca, buscando, erro: erroBusca } = useBuscaUnica(busca)
  const [listaAberta, setListaAberta] = useState(false)
  // Leitor pela câmera (etiqueta da ONU: código de barras ou QR).
  const [lendoCodigo, setLendoCodigo] = useState(false)

  // Muda a cada "puxar para atualizar" e remonta MinhasOsHoje.
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    let cancelado = false
    resumoDoDia(dataParaFormatoServidor(new Date()).slice(0, 10))
      .then((resposta) => {
        if (!cancelado) setProgresso({ total: resposta.total, concluidas: resposta.concluidas })
      })
      .catch(() => {})
    lerOffline()
      .then((resumo) => {
        if (!cancelado) aplicarOffline(resumo)
      })
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [])

  async function atualizarTela() {
    setRecarga((atual) => atual + 1)
    await Promise.all([
      resumoDoDia(dataParaFormatoServidor(new Date()).slice(0, 10))
        .then((resposta) => setProgresso({ total: resposta.total, concluidas: resposta.concluidas }))
        .catch(() => {}),
      lerOffline()
        .then(aplicarOffline)
        .catch(() => {}),
    ])
  }

  async function aoClicarInstalarMenu() {
    setConfiguracoesAberta(false)
    await aoClicarInstalar()
  }

  function aoBuscar(evento: FormEvent) {
    evento.preventDefault()
    const termo = busca.trim()
    navigate(termo ? `/clientes?busca=${encodeURIComponent(termo)}` : '/clientes', { viewTransition: true })
  }

  return (
    <PullToRefresh aoAtualizar={atualizarTela}>
      <div className="home-tela tela-entrada">
        <div className="home-conteudo">
          <header className="home-cabecalho">
            <div className="home-header-saudacao">
              <span className="home-saudacao">{saudacaoPorHorario(nomeExibicao(tecnico) || 'Técnico')}</span>
              <span className="home-resumo">{textoHoje()}</span>
            </div>

            <div className="home-avatar-wrapper">
              <button className="home-avatar" onClick={() => setConfiguracoesAberta(true)} aria-label="Configurações">
                {iniciais(tecnico?.nome?.trim() || tecnico?.username)}
              </button>
            </div>
            {/* Números do dia: o que está aberto, o que atrasou e o que já
                foi concluído hoje. */}
            {/* Os três com o mesmo destaque. Abertas e Atrasadas levam à tela
                de OS já filtrada; Concluídas não tem lista (a tela de OS só
                carrega OS em aberto). */}
            <nav className="home-numeros" aria-label="OS do dia">
              <Link to="/suporte?quando=hoje" className="home-numero" viewTransition>
                <strong>{resumoDia?.total ?? '–'}</strong>
                <span>Abertas</span>
              </Link>
              <Link to="/suporte?quando=atrasadas" className="home-numero" viewTransition>
                <strong>{resumoDia?.atrasadas ?? '–'}</strong>
                <span>Atrasadas</span>
              </Link>
              <div className="home-numero home-numero-info">
                <strong>{progresso?.concluidas ?? '–'}</strong>
                <span>Concluídas</span>
              </div>
            </nav>
            {progresso && progresso.total > 0 && (
              <div className="home-progresso">
                <div
                  className="home-progresso-trilho"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={progresso.total}
                  aria-valuenow={progresso.concluidas}
                  aria-label="OS concluídas hoje"
                >
                  <span style={{ width: `${(progresso.concluidas / progresso.total) * 100}%` }} />
                </div>
                <span className="home-progresso-texto">
                  {progresso.concluidas} de {progresso.total} OS concluída{progresso.total > 1 ? 's' : ''}
                </span>
              </div>
            )}
          </header>

          <form className="home-busca home-combobox" onSubmit={aoBuscar}>
            <CampoBusca
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onFocus={() => setListaAberta(true)}
              onBlur={() => setTimeout(() => setListaAberta(false), 150)}
              onLer={() => setLendoCodigo(true)}
            />
            {listaAberta && busca.trim().length >= 2 && (
              <ListaBusca>
                {buscando && <p className="lista-busca-aviso">Buscando…</p>}
                {!buscando && (erroBusca || totalBusca === 0) && (
                  <p className="lista-busca-aviso">{erroBusca ?? 'Nada encontrado.'}</p>
                )}
                {!buscando && <GruposBusca clientes={resultadosBusca} conexoes={conexoesBusca} onus={onusBusca} mais={maisClientes} maisConexoes={maisConexoes} />}
              </ListaBusca>
            )}
          </form>

          <MinhasOsHoje key={recarga} concluidas={progresso?.concluidas} onResumo={setResumoDia} />

          <nav className="home-atalhos" aria-label="Atalhos">
            <Link to="/suporte?quando=proximas" className="home-atalho" viewTransition>
              <span className="home-atalho-icone" style={{ background: comAlpha(CORES.suporte, 14), color: CORES.suporte }}>
                <LuCalendarClock size={22} />
              </span>
              <span className="home-atalho-texto">
                <strong>Próximas OS</strong>
                <span>
                  {resumoDia == null
                    ? 'Agendadas para os próximos dias'
                    : resumoDia.proximas === 0
                      ? 'Nenhuma agendada'
                      : `${plural(resumoDia.proximas, 'agendada', 'agendadas')} para os próximos dias`}
                </span>
              </span>
              <LuChevronRight size={20} className="home-atalho-seta" aria-hidden="true" />
            </Link>
            {pode('tela_offline') && (
            <Link to={quedasPon.length > 0 ? '/offline?motivo=pon' : '/offline'} className="home-atalho" viewTransition>
              <span className="home-atalho-icone" style={{ background: comAlpha(CORES.offline, 14), color: CORES.offline }}>
                <LuWifiOff size={22} />
              </span>
              <span className="home-atalho-texto">
                <strong>Clientes offline</strong>
                <span>
                  {totalOffline == null ? (
                    'Sem sessão de internet agora'
                  ) : (
                    <>
                      <b className="home-atalho-destaque">{totalOffline}</b> offline agora
                      {quedasPon.length > 0 ? (
                        <>
                          {' · '}
                          <b className="home-atalho-alerta">
                            {quedasPon.length === 1 ? `Queda na PON ${quedasPon[0].porta ?? ''}`.trim() : `${quedasPon.length} quedas em PON`}
                          </b>
                        </>
                      ) : ctosComProblema > 0 && (
                        <>
                          {' · '}
                          <b className="home-atalho-alerta">
                            {ctosComProblema} {ctosComProblema === 1 ? 'CTO' : 'CTOs'} com vários
                          </b>
                        </>
                      )}
                    </>
                  )}
                </span>
              </span>
              <LuChevronRight size={20} className="home-atalho-seta" aria-hidden="true" />
            </Link>
            )}
            {pode('tela_mapa') && (
            <Link to="/mapa" className="home-atalho" viewTransition>
              <span className="home-atalho-icone" style={{ background: comAlpha(CORES.conexao, 14), color: CORES.conexao }}>
                <LuMap size={22} />
              </span>
              <span className="home-atalho-texto">
                <strong>Mapa de CTOs</strong>
                <span>Perto de você ou do cliente</span>
              </span>
              <LuChevronRight size={20} className="home-atalho-seta" aria-hidden="true" />
            </Link>
            )}
            {pode('tela_rede') && (
            <Link to="/rede" className="home-atalho" viewTransition>
              <span className="home-atalho-icone" style={{ background: comAlpha(CORES.endereco, 14), color: CORES.endereco }}>
                <LuWaypoints size={22} />
              </span>
              <span className="home-atalho-texto">
                <strong>Rede óptica</strong>
                <span>Cabos, emendas, splitters e reservas</span>
              </span>
              <LuChevronRight size={20} className="home-atalho-seta" aria-hidden="true" />
            </Link>
            )}
            <Link to="/ferramentas" className="home-atalho" viewTransition>
              <span className="home-atalho-icone" style={{ background: comAlpha(CORES.ferramentas, 14), color: CORES.ferramentas }}>
                <LuHammer size={22} />
              </span>
              <span className="home-atalho-texto">
                <strong>Ferramentas</strong>
                <span>Potência óptica, Meu IP e testes de internet</span>
              </span>
              <LuChevronRight size={20} className="home-atalho-seta" aria-hidden="true" />
            </Link>
            {/* Coletor de OLTs: outro app no mesmo domínio (/olt/), opcional —
                só aparece se estiver instalado. Link normal (não do router):
                sai do PWA do técnico e abre o coletor, que usa a mesma sessão. */}
            {coletorOlt && (
              <a href="/olt/" className="home-atalho">
                <span className="home-atalho-icone" style={{ background: comAlpha(CORES.olts, 14), color: CORES.olts }}>
                  <LuServer size={22} />
                </span>
                <span className="home-atalho-texto">
                  <strong>OLTs</strong>
                  <span>Coletor de OLTs</span>
                </span>
                <LuChevronRight size={20} className="home-atalho-seta" aria-hidden="true" />
              </a>
            )}
          </nav>

        </div>

        {/* O código lido entra no campo: a busca geral já procura serial de
            ONU, PPPoE e cliente ao mesmo tempo. */}
        {lendoCodigo && (
          <LeitorCodigoBarras
            onDetectado={(valor) => {
              setLendoCodigo(false)
              setBusca(valor.trim())
              setListaAberta(true)
            }}
            onFechar={() => setLendoCodigo(false)}
          />
        )}
        <ModalInstalarIos aberto={modalIosAberto} onFechar={fecharModalIos} />
        <FolhaPermitirLocalizacao avisos={avisos} />
        <FolhaConfiguracoes
          aberto={configuracoesAberta}
          usuario={tecnico?.username}
          nome={tecnico?.nome}
          avisos={avisos}
          dicaAvisos={dicaAvisos}
          podeInstalar={podeInstalar}
          onInstalar={aoClicarInstalarMenu}
          onSair={() => {
            setConfiguracoesAberta(false)
            setConfirmarSairAberto(true)
          }}
          onFechar={() => setConfiguracoesAberta(false)}
        />
        <ModalConfirmarLogout
          aberto={confirmarSairAberto}
          onCancelar={() => setConfirmarSairAberto(false)}
          onConfirmar={() => {
            setConfirmarSairAberto(false)
            // Sem navigate: RotaProtegida redireciona depois do logout.
            limparRascunhosFinalizacao()
            void suspenderAvisos().then(sair)
          }}
        />
      </div>
    </PullToRefresh>
  )
}
