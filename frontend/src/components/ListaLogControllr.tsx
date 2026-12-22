import { useEffect, useState, type CSSProperties } from 'react'
import type { IconType } from 'react-icons'
import { LuBanknote, LuCable, LuCircleX, LuClipboardList, LuCog, LuFileText, LuLogIn, LuRouter, LuScrollText, LuUser } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import { ApiError, listarLogControllr, type EventoLogControllr } from '../api/client'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { agruparPorDia, datasDoPeriodo, type PeriodoAuditoria } from '../utils/auditoria'
import { CORES } from '../utils/cores'
import EstadoErro from './EstadoErro'
import EstadoVazio from './EstadoVazio'
import FiltroSegmentado, { type OpcaoSegmentada } from './FiltroSegmentado'
import Skeleton from './Skeleton'
import '../pages/Auditoria.css'
import './ListaLogControllr.css'

const PERIODOS: OpcaoSegmentada<PeriodoAuditoria>[] = [
  { chave: 'hoje', rotulo: 'Hoje' },
  { chave: '7', rotulo: '7 dias' },
  { chave: '30', rotulo: '30 dias' },
  { chave: 'periodo', rotulo: 'Período' },
]
// Só o log de um cliente abre sem data: o geral tem mais de 1 milhão de linhas.
const PERIODOS_CLIENTE: OpcaoSegmentada<PeriodoAuditoria>[] = [{ chave: 'tudo', rotulo: 'Tudo' }, ...PERIODOS]

// Áreas do backend (log_controllr.AREAS), pelo começo da URL.
const AREAS: { valor: string; rotulo: string; prefixo: RegExp; icone: IconType; cor: string }[] = [
  { valor: 'acesso', rotulo: 'Acesso', prefixo: /^web_authd?\//, icone: LuLogIn, cor: CORES.textoSecundario },
  { valor: 'contrato', rotulo: 'Contrato', prefixo: /^controllrctl\/contract/, icone: LuFileText, cor: CORES.cliente },
  { valor: 'cliente', rotulo: 'Cliente', prefixo: /^controllrctl\/(client|addresses|phone)/, icone: LuUser, cor: CORES.cliente },
  { valor: 'financeiro', rotulo: 'Financeiro', prefixo: /^invoice_ctl\//, icone: LuBanknote, cor: CORES.financeiro },
  { valor: 'conexao', rotulo: 'Conexão', prefixo: /^aaa_ctl\//, icone: LuCable, cor: CORES.conexao },
  { valor: 'onu', rotulo: 'ONU', prefixo: /^fiber_ctl\//, icone: LuRouter, cor: CORES.conexao },
  { valor: 'suporte', rotulo: 'Suporte e OS', prefixo: /^support_ctl\//, icone: LuClipboardList, cor: CORES.suporte },
]

const FILTRO_VAZIO = { usuario: '', busca: '', area: '', origem: '' }

function registros(n: number): string {
  return n === 1 ? '1 registro' : `${n.toLocaleString('pt-BR')} registros`
}

function FolhaDados({ evento, aoFechar }: { evento: EventoLogControllr; aoFechar: () => void }) {
  useFecharComVoltar(true, aoFechar)
  return (
    <div className="log-controllr-fundo folha-fundo" onClick={aoFechar}>
      <div
        className="log-controllr-folha folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-controllr-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="log-controllr-titulo">{evento.acao}</h2>
        <p>{evento.url}</p>
        <dl translate="no">
          {evento.campos.map((c, i) => (
            <div key={`${c.nome}-${i}`}>
              <dt>{c.nome}</dt>
              <dd>{c.valor}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className="botao botao-secundario botao-bloco" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </div>
  )
}

function Cartao({ ev, noCliente, aoVerDados }: { ev: EventoLogControllr; noCliente: boolean; aoVerDados: () => void }) {
  const area = AREAS.find((a) => a.prefixo.test(ev.url))
  const Icone = ev.falha ? LuCircleX : (area?.icone ?? LuCog)
  const cor = ev.falha ? CORES.erro : (area?.cor ?? CORES.ferramentas)
  const linkCliente = !noCliente && ev.client_pk != null
  return (
    <li className={`auditoria-item${ev.falha ? ' auditoria-item-grave' : ''}`} style={{ '--acao-cor': cor } as CSSProperties}>
      <div className="auditoria-topo">
        <span className="auditoria-icone" aria-hidden="true">
          <Icone size={20} />
        </span>
        <div className="auditoria-titulo">
          <strong>{ev.acao}</strong>
          <span>
            {ev.usuario ?? 'Sem usuário'}
            {ev.sistema ? ' (rotina do sistema)' : ''} · {ev.quando.slice(11, 19)}
          </span>
          {ev.ip && <span>IP {ev.ip}</span>}
          {(ev.ref || ev.item) && <span>Referência: {ev.ref ?? `#${ev.item}`}</span>}
        </div>
      </div>
      {(ev.campos.length > 0 || linkCliente) && (
        <div className="log-controllr-rodape">
          {ev.campos.length > 0 && (
            <button type="button" className="auditoria-limpar" onClick={aoVerDados}>
              Ver dados enviados
            </button>
          )}
          {linkCliente && (
            <Link className="auditoria-limpar" to={`/clientes/${ev.client_pk}`} viewTransition>
              Abrir cliente
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

/** Log do Controllr com filtros: geral ou, com clientPk, só o do cliente. */
export default function ListaLogControllr({ clientPk, recarga = 0 }: { clientPk?: number; recarga?: number }) {
  const noCliente = clientPk != null
  const [periodo, setPeriodo] = useState<PeriodoAuditoria>(noCliente ? 'tudo' : 'hoje')
  const [escolhido, setEscolhido] = useState({ de: '', ate: '' })
  const [usuario, setUsuario] = useState('')
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState(FILTRO_VAZIO)
  const [eventos, setEventos] = useState<EventoLogControllr[] | null>(null)
  const [total, setTotal] = useState(0)
  const [mais, setMais] = useState(false)
  const [inicio, setInicio] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [aberto, setAberto] = useState<EventoLogControllr | null>(null)

  const { de, ate } = datasDoPeriodo(periodo, escolhido)

  // Texto com debounce; o resto filtra na hora.
  useEffect(() => {
    const novo = { usuario: usuario.trim(), busca: busca.trim() }
    if (novo.usuario === filtro.usuario && novo.busca === filtro.busca) return
    const temporizador = setTimeout(() => {
      setInicio(0)
      setFiltro((f) => ({ ...f, ...novo }))
    }, 400)
    return () => clearTimeout(temporizador)
  }, [usuario, busca, filtro.usuario, filtro.busca])

  // Atualizar volta para a primeira página.
  useEffect(() => setInicio(0), [recarga])

  useEffect(() => {
    let cancelado = false
    setCarregando(true)
    listarLogControllr({
      client_pk: clientPk,
      de: de || undefined,
      ate: ate || undefined,
      usuario: filtro.usuario || undefined,
      busca: filtro.busca || undefined,
      area: filtro.area || undefined,
      origem: filtro.origem || undefined,
      inicio,
    })
      .then((r) => {
        if (cancelado) return
        // Registro novo entre uma página e outra desloca a lista: não repete.
        setEventos((atual) => {
          if (inicio === 0 || !atual) return r.eventos
          const vistos = new Set(atual.map((e) => e.pk))
          return [...atual, ...r.eventos.filter((e) => !vistos.has(e.pk))]
        })
        setTotal(r.total)
        setMais(r.mais)
        setErro(null)
      })
      .catch((e) => !cancelado && setErro(e instanceof ApiError ? e.message : 'Não foi possível carregar o log do Controllr.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
  }, [clientPk, de, ate, filtro, inicio, recarga, tentativa])

  function mudarFiltro(parcial: Partial<typeof FILTRO_VAZIO>) {
    setInicio(0)
    setFiltro((f) => ({ ...f, ...parcial }))
  }

  function escolherPeriodo(novo: PeriodoAuditoria) {
    setInicio(0)
    setPeriodo(novo)
  }

  function escolherData(campo: 'de' | 'ate', valor: string) {
    setInicio(0)
    setEscolhido((d) => ({ ...d, [campo]: valor }))
  }

  function limparFiltros() {
    setUsuario('')
    setBusca('')
    setInicio(0)
    setFiltro(FILTRO_VAZIO)
  }

  const comFiltro = !!(filtro.usuario || filtro.busca || filtro.area || filtro.origem)

  return (
    <>
      <div className="auditoria-filtros">
        <FiltroSegmentado
          opcoes={noCliente ? PERIODOS_CLIENTE : PERIODOS}
          ativa={periodo}
          onEscolher={escolherPeriodo}
          cor={CORES.ferramentas}
          rotulo="Período"
        />
        {periodo === 'periodo' && (
          <div className="auditoria-datas">
            <label>
              De
              <input className="campo" type="date" value={escolhido.de} onChange={(e) => escolherData('de', e.target.value)} />
            </label>
            <label>
              Até
              <input className="campo" type="date" value={escolhido.ate} onChange={(e) => escolherData('ate', e.target.value)} />
            </label>
          </div>
        )}
        <div className="auditoria-campos">
          <select className="campo" value={filtro.area} onChange={(e) => mudarFiltro({ area: e.target.value })} aria-label="Área">
            <option value="">Área</option>
            {AREAS.map((a) => (
              <option key={a.valor} value={a.valor}>
                {a.rotulo}
              </option>
            ))}
          </select>
          <select className="campo" value={filtro.origem} onChange={(e) => mudarFiltro({ origem: e.target.value })} aria-label="Origem">
            <option value="">Origem</option>
            <option value="usuario">Usuários</option>
            <option value="sistema">Sistema</option>
          </select>
          <input
            className="campo auditoria-busca"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            placeholder="Usuário do Controllr"
            aria-label="Usuário do Controllr"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <input
            className="campo auditoria-busca"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={noCliente ? 'Referência ou dado enviado' : 'Cliente, referência ou dado enviado'}
            aria-label="Referência ou dado enviado"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </div>
        <div className="auditoria-resumo" aria-live="polite">
          <span>{eventos && !erro ? registros(total) : ''}</span>
          {comFiltro && (
            <button type="button" className="auditoria-limpar" onClick={limparFiltros}>
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => setTentativa((n) => n + 1)} />}
      {!erro && carregando && !eventos && (
        <div className="auditoria-item">
          <Skeleton width="60%" height={14} />
          <Skeleton width="40%" height={12} />
        </div>
      )}
      {!erro && !carregando && eventos?.length === 0 && <EstadoVazio icone={LuScrollText} titulo="Nenhum registro encontrado" />}

      {!erro &&
        eventos &&
        agruparPorDia(eventos).map((grupo) => (
          <section key={grupo.dia} className="auditoria-dia">
            <h2 className="auditoria-dia-titulo">
              <span>{grupo.titulo}</span>
            </h2>
            <ul className="auditoria-lista">
              {grupo.eventos.map((ev) => (
                <Cartao key={ev.pk} ev={ev} noCliente={noCliente} aoVerDados={() => setAberto(ev)} />
              ))}
            </ul>
          </section>
        ))}

      {!erro && mais && eventos && (
        <button type="button" className="botao botao-secundario botao-bloco" onClick={() => setInicio(inicio + 50)} disabled={carregando}>
          {carregando ? 'Carregando…' : 'Carregar mais'}
        </button>
      )}

      {aberto && <FolhaDados evento={aberto} aoFechar={() => setAberto(null)} />}
    </>
  )
}
