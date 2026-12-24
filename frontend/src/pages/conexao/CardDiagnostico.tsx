import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LuArrowRight, LuCircleAlert, LuCircleCheck, LuLoaderCircle, LuMessageCircle, LuTriangleAlert } from 'react-icons/lu'
import { buscarHistoricoSessoesCpe, buscarHistoricoSinal, type CpeDto, type OnuDto } from '../../api/client'
import { diagnosticar, onuSemLink, type Diagnostico, type SituacaoPon } from '../../utils/diagnostico'

// WhatsApp do escritório para queda geral na rede.
const WHATSAPP_ESCRITORIO = '5582999009302'
// Quadrados da PON no card (PONs grandes ficam no limite).
const MAX_QUADRADOS_PON = 128
import { periodoQuedas, resumirQuedas, type ResumoQuedas } from '../../utils/quedas'

const ICONE = {
  ok: LuCircleCheck,
  atencao: LuTriangleAlert,
  problema: LuCircleAlert,
  verificando: LuLoaderCircle,
} as const

const ROTULO_ATALHO: Record<NonNullable<Diagnostico['atalho']>, string> = {
  financeiro: 'Ver financeiro',
  onu: 'Abrir a ONU',
  cto: 'Ver a CTO',
  roteador: 'Ver o roteador',
  historico: 'Ver as quedas',
  escritorio: 'Avisar o escritório',
}

/** Veredito com próximo passo (utils/diagnostico.ts). */
export default function CardDiagnostico({
  cpe,
  sessao,
  onu,
  carregandoOnu,
  falhaOnu,
  falhaSessao,
  onAba,
}: {
  cpe: CpeDto
  sessao: Record<string, unknown> | null
  onu: OnuDto | null
  carregandoOnu: boolean
  falhaOnu: boolean
  falhaSessao: boolean
  onAba: (aba: 'roteador' | 'cto' | 'historico') => void
}) {
  const [quedas, setQuedas] = useState<ResumoQuedas | null>(null)

  useEffect(() => {
    if (cpe.pk == null) return
    let cancelado = false
    setQuedas(null)
    buscarHistoricoSessoesCpe(cpe.pk, { ...periodoQuedas(), limit: 100 })
      .then((r) => !cancelado && setQuedas(resumirQuedas(r.results, r.total)))
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [cpe.pk])

  // PON no Coletor só quando a ONU está sem link (é quando muda o veredito).
  const [pon, setPon] = useState<{ sn: string; pon: SituacaoPon; olt: string | null; causa: string | null } | null>(
    null,
  )
  const snSemLink = !carregandoOnu && onu?.sn && onuSemLink(onu.state) ? onu.sn : null
  useEffect(() => {
    if (!snSemLink) return
    let cancelado = false
    buscarHistoricoSinal(snSemLink, 1)
      .then((r) => {
        if (cancelado || !r) return
        setPon({
          sn: snSemLink,
          olt: r.olt,
          causa: r.ultima_queda_causa ?? null,
          pon: { porta: r.pon.porta, total: r.pon.total, online: r.pon.online, caidas15min: r.pon.caidas_15min },
        })
      })
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [snSemLink])
  const ponAtual = pon && pon.sn === snSemLink ? pon : null

  const d = diagnosticar({
    contratoStatus: cpe.contract_status,
    cpeStatus: cpe.status,
    // {} = consultou e não há sessão; null = consultando ou falhou.
    sessaoOnline: sessao == null ? null : Object.keys(sessao).length > 0,
    onu: carregandoOnu
      ? undefined
      : onu && { state: onu.state, rx: onu.omddm_rx_power, ultimaQuedaMotivo: onu.last_down_reason || ponAtual?.causa },
    falhaOnu: falhaOnu && !onu,
    falhaSessao,
    quedas,
    pon: ponAtual?.pon,
  })
  const Icone = ICONE[d.gravidade]

  let atalho = null
  if (d.atalho === 'escritorio' && d.pon) {
    const local = [d.pon.porta != null ? `PON ${d.pon.porta}` : 'PON', ponAtual?.olt ? `da ${ponAtual.olt}` : '']
      .filter(Boolean)
      .join(' ')
    const texto =
      `Queda geral na ${local}: ${d.pon.caidas15min} ONUs caíram nos últimos 15 minutos ` +
      `(${d.pon.online} de ${d.pon.total} online).${cpe.username ? ` Estou no cliente do PPPoE ${cpe.username}.` : ''}`
    atalho = (
      <a
        className="diagnostico-atalho diagnostico-atalho-whatsapp"
        href={`https://wa.me/${WHATSAPP_ESCRITORIO}?text=${encodeURIComponent(texto)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <LuMessageCircle size={16} /> {ROTULO_ATALHO.escritorio}
      </a>
    )
  } else if (d.atalho === 'financeiro' && cpe.client_pk) {
    atalho = (
      <Link className="diagnostico-atalho" to={`/financeiro?client_pk=${cpe.client_pk}`} viewTransition>
        {ROTULO_ATALHO.financeiro} <LuArrowRight size={16} />
      </Link>
    )
  } else if (d.atalho === 'onu' && cpe.username) {
    atalho = (
      <Link className="diagnostico-atalho" to={`/onu?username=${encodeURIComponent(cpe.username)}&aba=sinal`} viewTransition>
        {ROTULO_ATALHO.onu} <LuArrowRight size={16} />
      </Link>
    )
  } else if (d.atalho === 'roteador' || d.atalho === 'cto' || d.atalho === 'historico') {
    const aba = d.atalho
    atalho = (
      <button type="button" className="diagnostico-atalho" onClick={() => onAba(aba)}>
        {ROTULO_ATALHO[aba]} <LuArrowRight size={16} />
      </button>
    )
  }

  return (
    <div className={`conexao-card diagnostico diagnostico-${d.gravidade}`} aria-live="polite">
      <div className="diagnostico-topo">
        <Icone size={22} aria-hidden className={d.gravidade === 'verificando' ? 'diagnostico-girando' : undefined} />
        <strong>{d.titulo}</strong>
      </div>
      <p className="diagnostico-passo">{d.passo}</p>
      {d.pon && <QuadradosPon pon={d.pon} />}
      {atalho}
    </div>
  )
}

/** Uma caixinha por ONU da PON: offline primeiro (a deste cliente com contorno), depois as online. */
function QuadradosPon({ pon }: { pon: SituacaoPon }) {
  const total = Math.min(pon.total, MAX_QUADRADOS_PON)
  const offline = Math.min(Math.max(pon.total - pon.online, 1), total)
  return (
    <>
      <div className="diagnostico-pon" role="img" aria-label={`${pon.total} ONUs na PON: ${pon.total - pon.online} offline, ${pon.online} online; a deste cliente está offline`}>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i === 0 ? 'esta' : i < offline ? undefined : 'on'} />
        ))}
      </div>
      <p className="diagnostico-pon-legenda">Cada quadrado é uma ONU da PON. Contorno: este cliente.</p>
    </>
  )
}
