import { useEffect, useMemo, useState } from 'react'
import { LuArchive, LuLock, LuSearch } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import { ApiError, listarSuportesFechados, type TicketDto } from '../api/client'
import { useSessao } from '../auth/useSessao'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoErro from '../components/EstadoErro'
import EstadoVazio from '../components/EstadoVazio'
import FiltroSegmentado, { type OpcaoSegmentada } from '../components/FiltroSegmentado'
import PullToRefresh from '../components/PullToRefresh'
import Skeleton from '../components/Skeleton'
import { agruparPorDia, datasDoPeriodo, type PeriodoAuditoria } from '../utils/auditoria'
import { CORES } from '../utils/cores'
import './Auditoria.css'
import './Suporte.css'
import './SuportesFechados.css'

const PERIODOS: OpcaoSegmentada<PeriodoAuditoria>[] = [
  { chave: 'hoje', rotulo: 'Hoje' },
  { chave: '7', rotulo: '7 dias' },
  { chave: '30', rotulo: '30 dias' },
  { chave: 'periodo', rotulo: 'Período' },
]

interface Filtro {
  periodo: PeriodoAuditoria
  de: string
  ate: string
  busca: string
}

// Vale enquanto o app estiver aberto (volta do chamado e continua).
let filtroGuardado: Filtro = { periodo: '7', de: '', ate: '', busca: '' }

/** "28/10/2026 12:59" */
function dataHora(valor?: string): string {
  if (!valor) return '—'
  const [ano, mes, dia] = valor.slice(0, 10).split('-')
  return `${dia}/${mes}/${ano} ${valor.slice(11, 16)}`
}

/** Chamados fechados no Controllr. Só para o admin (o servidor confere). */
export default function SuportesFechados() {
  const admin = useSessao().tecnico?.admin === true
  if (!admin) {
    return (
      <div className="tela-bloqueada tela-entrada">
        <EstadoVazio icone={LuLock} titulo="Só o admin vê os suportes fechados" />
      </div>
    )
  }
  return <Lista />
}

function Lista() {
  const [filtro, setFiltro] = useState(filtroGuardado)
  const [texto, setTexto] = useState(filtro.busca)
  const [inicio, setInicio] = useState(0)
  const [recarga, setRecarga] = useState(0)
  const [chamados, setChamados] = useState<TicketDto[] | null>(null)
  const [total, setTotal] = useState(0)
  const [mais, setMais] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const { de, ate } = datasDoPeriodo(filtro.periodo, filtro)
  const semDatas = !de || !ate

  function mudar(parcial: Partial<Filtro>) {
    filtroGuardado = { ...filtroGuardado, ...parcial }
    setInicio(0)
    setFiltro(filtroGuardado)
  }

  function recarregar() {
    setInicio(0)
    setRecarga((n) => n + 1)
  }

  useEffect(() => {
    if (texto.trim() === filtro.busca) return
    const temporizador = setTimeout(() => mudar({ busca: texto.trim() }), 400)
    return () => clearTimeout(temporizador)
  }, [texto, filtro.busca])

  useEffect(() => {
    if (semDatas) return
    let cancelado = false
    setCarregando(true)
    listarSuportesFechados({ de, ate, busca: filtro.busca || undefined, inicio })
      .then((r) => {
        if (cancelado) return
        // Chamado fechado entre uma página e outra desloca a lista: não repete.
        setChamados((atual) => {
          if (inicio === 0 || !atual) return r.results
          const vistos = new Set(atual.map((t) => t.ticket_pk))
          return [...atual, ...r.results.filter((t) => !vistos.has(t.ticket_pk))]
        })
        setTotal(r.total)
        setMais(r.mais)
        setErro(null)
      })
      .catch((e) => !cancelado && setErro(e instanceof ApiError ? e.message : 'Não foi possível carregar os suportes fechados.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
  }, [de, ate, semDatas, filtro.busca, inicio, recarga])

  const dias = useMemo(
    () => agruparPorDia((chamados ?? []).map((t) => ({ ...t, quando: t.ticket_date_close ?? '' }))),
    [chamados],
  )

  return (
    <PullToRefresh aoAtualizar={async () => recarregar()}>
      <div className="auditoria-tela tela-entrada">
        <CabecalhoTela icone={LuArchive} cor={CORES.suporte} titulo="Suportes fechados" />
        <div className="auditoria-filtros">
          <div className="suporte-busca">
            <LuSearch size={20} className="suporte-busca-icone" aria-hidden="true" />
            <input
              type="search"
              enterKeyHint="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Cliente, protocolo ou assunto"
              aria-label="Buscar suporte fechado"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          <FiltroSegmentado
            opcoes={PERIODOS}
            ativa={filtro.periodo}
            onEscolher={(periodo) => mudar({ periodo })}
            cor={CORES.suporte}
            rotulo="Fechado em"
          />
          {filtro.periodo === 'periodo' && (
            <div className="auditoria-datas">
              <label>
                De
                <input className="campo" type="date" value={filtro.de} onChange={(e) => mudar({ de: e.target.value })} />
              </label>
              <label>
                Até
                <input className="campo" type="date" value={filtro.ate} onChange={(e) => mudar({ ate: e.target.value })} />
              </label>
            </div>
          )}
          <div className="auditoria-resumo" aria-live="polite">
            <span>{semDatas ? 'Escolha as duas datas.' : chamados && !erro ? `${total} ${total === 1 ? 'fechado' : 'fechados'}` : ''}</span>
          </div>
        </div>

        {!semDatas && carregando && inicio === 0 && !chamados?.length && <Skeleton width="100%" height={92} />}
        {!semDatas && erro && <EstadoErro mensagem={erro} onTentarDeNovo={recarregar} />}
        {!semDatas && !carregando && !erro && chamados?.length === 0 && (
          <EstadoVazio icone={LuArchive} titulo="Nenhum suporte fechado" subtitulo="Mude o período ou a busca." />
        )}

        {!semDatas &&
          !erro &&
          dias.map((dia) => (
            <section key={dia.dia} className="auditoria-dia" aria-busy={carregando}>
              <h2 className="auditoria-dia-titulo">{dia.titulo}</h2>
              <ul className="auditoria-lista">
                {dia.eventos.map((t) => (
                  <li key={t.ticket_pk}>
                    <Link className="auditoria-item fechado-cartao" to={`/suporte/${t.ticket_pk}`} viewTransition>
                      <strong>{t.ticket_title || t.category_name || 'Sem assunto'}</strong>
                      <span className="fechado-cliente">{t.client_complete_name || 'Sem cliente'}</span>
                      <span>Protocolo: {t.ticket_protocol ?? '—'}</span>
                      <span>
                        Aberto em {dataHora(t.ticket_date_create)} · Fechado às {t.quando.slice(11, 16)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}

        {!semDatas && !erro && mais && (
          <button
            type="button"
            className="botao botao-secundario botao-bloco"
            disabled={carregando}
            onClick={() => setInicio(chamados?.length ?? 0)}
          >
            {carregando ? 'Carregando…' : 'Ver mais'}
          </button>
        )}
      </div>
    </PullToRefresh>
  )
}
