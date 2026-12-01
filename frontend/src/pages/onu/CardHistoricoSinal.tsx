import { useEffect, useMemo, useRef, useState } from 'react'
import { LuChevronDown, LuCircleAlert, LuRefreshCw, LuTriangleAlert, LuUnplug, LuZapOff } from 'react-icons/lu'
import { ApiError, buscarHistoricoSinal, lerOnuNoColetor, type HistoricoSinalDto } from '../../api/client'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import {
  caminhoSvg,
  estatisticas,
  formatarDb,
  instanteOlt,
  motivoQueda,
  paraPontos,
  quedaBrusca,
  textoVolta,
} from '../../utils/historicoSinal'

type Periodo = '24h' | '7d' | '30d'
type Serie = 'onu' | 'olt'

const HORAS: Record<Periodo, number> = { '24h': 24, '7d': 168, '30d': 720 }
const ROTULO: Record<Periodo, string> = { '24h': '24 horas', '7d': '7 dias', '30d': '30 dias' }
// Mesmos cortes do cartão de sinal (ONU −24/−22, OLT −27/−25).
const CORTES: Record<Serie, { critico: number; bom: number }> = {
  onu: { critico: -24, bom: -22 },
  olt: { critico: -27, bom: -25 },
}
const LARGURA = 314
const ALTURA = 150
const Y_MIN = -30
const Y_MAX = -14
const MAX_MARCAS = 9
// Quedas por página na lista; "Mostrar mais" acrescenta outra página.
const QUEDAS_POR_PAGINA = 15

const y = (v: number) => ((Y_MAX - v) / (Y_MAX - Y_MIN)) * ALTURA

function rotuloEixo(t: number, periodo: Periodo): string {
  const d = new Date(t)
  if (periodo === '24h') return `${String(d.getHours()).padStart(2, '0')}h`
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

const ICONE_MOTIVO = { energia: LuZapOff, sinal: LuUnplug, outro: LuCircleAlert } as const

function quando(t: number, segundos = false, agora = Date.now()): string {
  const d = new Date(t)
  const dois = (n: number) => String(n).padStart(2, '0')
  const hora = `${dois(d.getHours())}:${dois(d.getMinutes())}${segundos ? `:${dois(d.getSeconds())}` : ''}`
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dias = Math.round((dia(new Date(agora)) - dia(d)) / 86_400_000)
  if (dias === 0) return `Hoje, ${hora}`
  if (dias === 1) return `Ontem, ${hora}`
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}, ${hora}`
}

/** Para o meio da frase: "hoje às 09:10", "ontem às 09:10", "em 26/11 às 09:10". */
function quandoNaFrase(t: number, agora = Date.now()): string {
  const [dia, hora] = quando(t, false, agora).split(', ')
  if (dia === 'Hoje' || dia === 'Ontem') return `${dia.toLowerCase()} às ${hora}`
  return `em ${dia} às ${hora}`
}

/** Histórico do Coletor: tendência e quedas, sem valor atual (o atual é o do Controllr).
 *  `rodada` sobe a cada "Atualizar agora": com `lerNaOlt`, o Coletor lê a ONU na OLT junto com o Controllr. */
export default function CardHistoricoSinal({
  sn,
  rodada = 0,
  lerNaOlt = false,
}: {
  sn: string | null | undefined
  rodada?: number
  lerNaOlt?: boolean
}) {
  const [periodo, setPeriodo] = useState<Periodo>('7d')
  const [serie, setSerie] = useState<Serie>('onu')
  // undefined = carregando; null = sem o Coletor para esta ONU.
  const [dados, setDados] = useState<Partial<Record<Periodo, HistoricoSinalDto | null>>>({})
  const [buscadoEm, setBuscadoEm] = useState(() => Date.now())
  const [quedasVisiveis, setQuedasVisiveis] = useState(QUEDAS_POR_PAGINA)
  // Leitura na OLT em andamento: rodada pedida ainda não respondida.
  const [rodadaLida, setRodadaLida] = useState(rodada)
  const lendo = lerNaOlt && rodada !== rodadaLida
  const { toast } = useToast()
  // Período da tela na hora da leitura, sem refazer a leitura ao trocar de período.
  const periodoRef = useRef(periodo)
  useEffect(() => {
    periodoRef.current = periodo
  }, [periodo])

  useEffect(() => {
    setQuedasVisiveis(QUEDAS_POR_PAGINA)
  }, [sn, periodo])

  useEffect(() => {
    if (!sn || !lerNaOlt || rodada === rodadaLida) return
    let cancelado = false
    const p = periodoRef.current
    lerOnuNoColetor(sn, HORAS[p])
      .then((r) => {
        if (cancelado) return
        setBuscadoEm(Date.now())
        // Os outros períodos ficaram velhos: recarregam ao trocar.
        setDados({ [p]: r })
      })
      .catch((excecao) => {
        if (!cancelado) toast(`Coletor: ${excecao instanceof ApiError ? excecao.message : 'não foi possível ler a ONU na OLT.'}`)
      })
      .finally(() => !cancelado && setRodadaLida(rodada))
    return () => {
      cancelado = true
    }
  }, [sn, lerNaOlt, rodada, rodadaLida, toast])

  useEffect(() => {
    setDados({})
  }, [sn])

  useEffect(() => {
    if (!sn || periodo in dados) return
    let cancelado = false
    buscarHistoricoSinal(sn, HORAS[periodo])
      .then((r) => {
        if (cancelado) return
        setBuscadoEm(Date.now())
        setDados((atual) => ({ ...atual, [periodo]: r }))
      })
      .catch(() => !cancelado && setDados((atual) => ({ ...atual, [periodo]: null })))
    return () => {
      cancelado = true
    }
  }, [sn, periodo, dados])

  const atual = dados[periodo]
  const grafico = useMemo(() => {
    if (!atual) return null
    const fim = buscadoEm
    const inicio = fim - HORAS[periodo] * 3_600_000
    const pontos = paraPontos(serie === 'onu' ? atual.onu : atual.olt_rx)
    const quedas = atual.quedas
      .map((q) => ({ ...q, t: q.caiu_em ? Date.parse(q.caiu_em) : NaN }))
      .filter((q) => Number.isFinite(q.t) && q.t >= inicio)
      .sort((a, b) => b.t - a.t)
    const x = (t: number) => ((t - inicio) / (fim - inicio)) * LARGURA
    // Última queda da OLT; some se o coletor já a listou (mesmo minuto ±5).
    const uq = atual.ultima_queda
    const tUltima = instanteOlt(uq?.em)
    const jaListada =
      tUltima != null && atual.quedas.some((q) => q.caiu_em && Math.abs(Date.parse(q.caiu_em) - tUltima) <= 300_000)
    const ultima = uq && !jaListada ? { t: tUltima, em: uq.em, motivo: motivoQueda([], uq.causa) } : null
    return {
      ultima,
      d: caminhoSvg(pontos, inicio, fim, LARGURA, ALTURA, Y_MIN, Y_MAX),
      stats: estatisticas(pontos),
      degrau: quedaBrusca(pontos),
      quedas,
      marcas: quedas.slice(0, MAX_MARCAS).map((q, i) => ({ n: i + 1, x: x(q.t) })),
      eixo: [0, 1, 2, 3].map((i) => rotuloEixo(inicio + ((fim - inicio) * i) / 3, periodo)),
    }
  }, [atual, serie, periodo, buscadoEm])

  // Sem Coletor, ONU desconhecida ou antes da primeira resposta: nada.
  if (!sn || atual === null || Object.keys(dados).length === 0) return null

  const IconeUltima = grafico?.ultima ? ICONE_MOTIVO[grafico.ultima.motivo.tipo] : null
  const cortes = CORTES[serie]
  const yBom = y(cortes.bom)
  const yCrit = y(cortes.critico)

  return (
    <section className="onu-card onu-historico" aria-busy={atual === undefined}>
      <div className="onu-historico-topo">
        <div>
          <h2>Histórico do sinal</h2>
          <p className="onu-historico-fonte">Coletor de OLTs</p>
        </div>
        <div className="onu-historico-serie" role="group" aria-label="Lado medido">
          {(['onu', 'olt'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={s === serie ? 'ativa' : undefined}
              aria-pressed={s === serie}
              onClick={() => setSerie(s)}
            >
              {s.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {grafico?.degrau && (
        <div className="onu-historico-alerta" role="status">
          <LuTriangleAlert size={20} aria-hidden />
          <div>
            <strong>
              Queda de {formatarDb(grafico.degrau.diferenca).replace('−', '')} dB no sinal {quandoNaFrase(grafico.degrau.quando)}
            </strong>
            <p>Causa: fibra. Verificar dobras, conectores e emendas da CTO até a ONU.</p>
          </div>
        </div>
      )}

      <FiltroSegmentado
        opcoes={(Object.keys(HORAS) as Periodo[]).map((p) => ({ chave: p, rotulo: ROTULO[p] }))}
        ativa={periodo}
        onEscolher={setPeriodo}
        rotulo="Período"
      />

      {!grafico ? (
        <div className="onu-historico-carregando">
          <Skeleton width="100%" height={150} />
        </div>
      ) : grafico.stats == null ? (
        <p className="onu-historico-vazio">Sem leituras do Coletor em {ROTULO[periodo]}.</p>
      ) : (
        <>
          <svg
            className="onu-historico-grafico"
            viewBox={`0 0 ${LARGURA} ${ALTURA}`}
            role="img"
            aria-label={`Sinal ${serie === 'onu' ? 'da ONU' : 'na OLT'} em ${ROTULO[periodo]}: média ${formatarDb(grafico.stats.media)} dBm, pior ${formatarDb(grafico.stats.pior)}`}
          >
            <rect x="0" y="0" width={LARGURA} height={yBom} className="faixa-boa" />
            <rect x="0" y={yBom} width={LARGURA} height={yCrit - yBom} className="faixa-alerta" />
            <rect x="0" y={yCrit} width={LARGURA} height={ALTURA - yCrit} className="faixa-critica" />
            <line x1="0" x2={LARGURA} y1={yBom} y2={yBom} className="corte-bom" />
            <line x1="0" x2={LARGURA} y1={yCrit} y2={yCrit} className="corte-critico" />
            <text x={LARGURA - 4} y={yBom - 4} textAnchor="end" className="texto-bom">
              {formatarDb(cortes.bom)}
            </text>
            <text x={LARGURA - 4} y={yCrit + 12} textAnchor="end" className="texto-critico">
              {formatarDb(cortes.critico)}
            </text>
            {grafico.marcas.map((m) => (
              <g key={m.n} className="marca-queda">
                <line x1={m.x} x2={m.x} y1="22" y2={ALTURA} />
                <circle cx={m.x} cy="11" r="9" />
                <text x={m.x} y="15" textAnchor="middle">
                  {m.n}
                </text>
              </g>
            ))}
            <path d={grafico.d} className="linha" />
          </svg>
          <div className="onu-historico-eixo" aria-hidden>
            {grafico.eixo.map((r, i) => (
              <span key={i}>{r}</span>
            ))}
          </div>
          <div className="onu-historico-stats">
            <div>
              <span>Média</span>
              <strong>{formatarDb(grafico.stats.media)}</strong>
            </div>
            <div>
              <span>Pior</span>
              <strong>{formatarDb(grafico.stats.pior)}</strong>
            </div>
            <div>
              <span>Melhor</span>
              <strong>{formatarDb(grafico.stats.melhor)}</strong>
            </div>
          </div>
        </>
      )}

      {grafico?.ultima && (
        <div className="onu-historico-quedas">
          <h3>Última queda registrada na OLT</h3>
          <ul>
            <li>
              <div className="onu-historico-queda">
                <div className="onu-historico-queda-topo">
                  <strong>{grafico.ultima.t != null ? quando(grafico.ultima.t, true) : grafico.ultima.em || 'Sem horário'}</strong>
                  <span>Lida na OLT</span>
                </div>
                <p className={`onu-historico-motivo ${grafico.ultima.motivo.tipo}`}>
                  {IconeUltima && <IconeUltima size={16} aria-hidden />} {grafico.ultima.motivo.titulo}
                </p>
                <small>{grafico.ultima.motivo.detalhe}</small>
              </div>
            </li>
          </ul>
        </div>
      )}

      {grafico && (
        <div className="onu-historico-quedas">
          <h3>
            Quedas em {ROTULO[periodo]} ({grafico.quedas.length})
          </h3>
          {grafico.quedas.length === 0 ? (
            <p className="onu-historico-vazio">O Coletor não registrou quedas no período.</p>
          ) : (
            <ul>
              {grafico.quedas.slice(0, quedasVisiveis).map((q, i) => {
                const motivo = motivoQueda(q.codigos, q.motivo)
                const Icone = ICONE_MOTIVO[motivo.tipo]
                return (
                  <li key={`${q.caiu_em}-${i}`}>
                    <span className="onu-historico-num" aria-hidden>
                      {i + 1}
                    </span>
                    <div className="onu-historico-queda">
                      <div className="onu-historico-queda-topo">
                        <strong>
                          {quando(q.t, true)}
                          {q.hora_estimada ? ' (aprox.)' : ''}
                        </strong>
                        <span className={q.voltou_em ? undefined : 'fora'}>{textoVolta(q.duracao_s, !!q.voltou_em)}</span>
                      </div>
                      <p className={`onu-historico-motivo ${motivo.tipo}`}>
                        <Icone size={16} aria-hidden /> {motivo.titulo}
                      </p>
                      <small>{motivo.detalhe}</small>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {grafico.quedas.length > quedasVisiveis && (
            <button
              type="button"
              className="onu-historico-mais"
              onClick={() => setQuedasVisiveis((n) => n + QUEDAS_POR_PAGINA)}
            >
              <LuChevronDown size={18} aria-hidden />
              Mostrar mais
              <span>{Math.min(QUEDAS_POR_PAGINA, grafico.quedas.length - quedasVisiveis)} de {grafico.quedas.length - quedasVisiveis}</span>
            </button>
          )}
        </div>
      )}

      {lendo && (
        <p className="onu-historico-lendo" role="status">
          <LuRefreshCw size={14} className="onu-girando" aria-hidden /> Coletor lendo a ONU na OLT…
        </p>
      )}
    </section>
  )
}
