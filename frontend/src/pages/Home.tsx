import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { IconType } from 'react-icons'
import { nomeExibicao } from '../utils/nomeTecnico'
import { limparRascunhosFinalizacao } from '../utils/rascunhoFinalizacao'
import {
  LuCalendarClock,
  LuHammer,
  LuMap,
  LuServer,
  LuWaypoints,
  LuWifiOff,
  LuCalculator,
  LuPackage,
  LuHardDriveDownload,
  LuShieldCheck,
  LuTrendingDown,
  LuUnplug,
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
import { listarPreventivas } from '../api/campo'
import {
  listarCpeOffline,
  resumoDoDia,
} from '../api/client'
import { dataParaFormatoServidor, iniciais } from '../utils/formatacao'
import { atualizarEstoque } from '../utils/estoque'
import './Home.css'

function saudacaoPorHorario(nome: string): string {
  const hora = new Date().getHours()
  const periodo = hora >= 5 && hora < 12 ? 'Bom dia' : hora >= 12 && hora < 18 ? 'Boa tarde' : 'Boa noite'
  return `${periodo}, ${nome}!`
}

/** Data de hoje ("quarta-feira, 04/11") — as quantidades ficam nos números abaixo. */
function textoHoje(): string {
  return new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })
}

const lerOffline = async (): Promise<number> => (await listarCpeOffline({ start: 0, limit: 1 })).total

interface PropsAtalho {
  para: string
  Icone: IconType
  cor: string
  nome: string
  n?: number
  // Número em vermelho: pede ação.
  alerta?: boolean
  // Outro app no mesmo domínio: fora do router.
  externo?: boolean
}

function Atalho({ para, Icone, cor, nome, n = 0, alerta, externo }: PropsAtalho) {
  const dentro = (
    <>
      <span className="home-grade-icone" style={{ background: comAlpha(cor, 14), color: cor }}>
        <Icone size={24} aria-hidden="true" />
        {n > 0 && <b className={alerta ? 'alerta' : undefined}>{n > 99 ? '99+' : n}</b>}
      </span>
      <span>{nome}</span>
    </>
  )
  return externo ? <a href={para} className="home-grade-item">{dentro}</a> : <Link to={para} className="home-grade-item" viewTransition>{dentro}</Link>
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

  // Números dos ícones: material acabando e preventivas do técnico até hoje.
  const [acabando, setAcabando] = useState(0)
  const [preventivas, setPreventivas] = useState(0)
  const usuario = tecnico?.username
  const veSinal = pode('tela_sinal')
  useEffect(() => {
    if (usuario) void atualizarEstoque(usuario, recarga > 0).then((itens) => setAcabando(itens?.filter((i) => i.acabando).length ?? 0))
    if (!veSinal) return
    const hoje = dataParaFormatoServidor(new Date()).slice(0, 10)
    listarPreventivas()
      .then(({ agendadas }) => setPreventivas(agendadas.filter((p) => p.minha && p.data <= hoje).length))
      .catch(() => {})
  }, [usuario, veSinal, recarga])

  useEffect(() => {
    let cancelado = false
    resumoDoDia(dataParaFormatoServidor(new Date()).slice(0, 10))
      .then((resposta) => {
        if (!cancelado) setProgresso({ total: resposta.total, concluidas: resposta.concluidas })
      })
      .catch(() => {})
    lerOffline()
      .then((total) => {
        if (!cancelado) setTotalOffline(total)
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
        .then(setTotalOffline)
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

          <MinhasOsHoje key={recarga} concluidas={progresso?.concluidas} usuario={tecnico?.username} onResumo={setResumoDia} />

          {/* Ordem por assunto: atendimento, rede e manutenção. Sem permissão, os seguintes ocupam o lugar. */}
          <nav className="home-grade" aria-label="Atalhos">
            <Atalho para="/suporte?quando=proximas" Icone={LuCalendarClock} cor={CORES.suporte} nome="Próximas OS" n={resumoDia?.proximas} />
            {pode('tela_offline') && <Atalho para="/offline" Icone={LuWifiOff} cor={CORES.offline} nome="Clientes offline" n={totalOffline ?? 0} alerta />}
            <Atalho para="/estoque" Icone={LuPackage} cor={CORES.ferramentas} nome="Meu estoque" n={acabando} alerta />
            <Atalho para="/ferramentas/potencia" Icone={LuCalculator} cor={CORES.ferramentas} nome="Potência óptica" />
            {pode('tela_mapa') && <Atalho para="/mapa" Icone={LuMap} cor={CORES.conexao} nome="Mapa de CTOs" />}
            {pode('tela_rede') && <Atalho para="/rede" Icone={LuWaypoints} cor={CORES.endereco} nome="Rede óptica" />}
            {pode('tela_rede') && <Atalho para="/rompimentos" Icone={LuUnplug} cor={CORES.offline} nome="Rompimentos" />}
            {coletorOlt && <Atalho para="/olt/" Icone={LuServer} cor={CORES.olts} nome="OLTs" externo />}
            {pode('tela_sinal') && <Atalho para="/preventivas" Icone={LuShieldCheck} cor={CORES.conexao} nome="Preventivas" n={preventivas} />}
            {pode('tela_sinal') && <Atalho para="/sinal" Icone={LuTrendingDown} cor={CORES.offline} nome="Sinal piorando" />}
            {pode('firmwares') && <Atalho para="/ferramentas/firmwares" Icone={LuHardDriveDownload} cor={CORES.ferramentas} nome="Firmwares" />}
            <Atalho para="/ferramentas" Icone={LuHammer} cor={CORES.ferramentas} nome="Ferramentas" />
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
