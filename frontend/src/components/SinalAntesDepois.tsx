import { useEffect, useState } from 'react'
import { LuArrowRight } from 'react-icons/lu'
import { buscarSinalInicioOs, type SinalInicioOsDto } from '../api/client'
import { nivelSinalOnu } from '../utils/formatacao'
import { formatarDb } from '../utils/historicoSinal'
import { ROTULO } from './FaixaSinal'
import './SinalAntesDepois.css'

// Abaixo disto a diferença é ruído de leitura.
const DIFERENCA_MINIMA_DB = 0.5

/** Sinal da ONU ao iniciar × agora, as duas leituras do Controllr. Sem a leitura do início, nada aparece. */
export default function SinalAntesDepois({
  ticketPk,
  opOsPk,
  rxAgora,
  lidoEm,
  lendo,
  falhou,
}: {
  ticketPk: number
  opOsPk: number
  rxAgora: number | null | undefined
  /** Momento da leitura de rxAgora. */
  lidoEm: number | null
  lendo: boolean
  falhou: boolean
}) {
  const [inicio, setInicio] = useState<SinalInicioOsDto | null>(null)

  useEffect(() => {
    let cancelado = false
    buscarSinalInicioOs(ticketPk, opOsPk)
      .then((r) => !cancelado && setInicio(r.sinal))
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [ticketPk, opOsPk])

  if (!inicio || rxAgora == null) return null

  const diferenca = rxAgora - inicio.sinal_onu
  const leitura = lidoEm ? new Date(lidoEm) : null
  const horaLeitura = leitura ? ` · ${String(leitura.getHours()).padStart(2, '0')}:${String(leitura.getMinutes()).padStart(2, '0')}` : ''
  const horaInicio = inicio.quando.slice(11, 16)
  const resultado =
    Math.abs(diferenca) < DIFERENCA_MINIMA_DB
      ? { classe: 'igual', texto: 'Sem mudança no sinal' }
      : diferenca > 0
        ? { classe: 'melhorou', texto: `Melhorou ${formatarDb(diferenca)} dB` }
        : { classe: 'piorou', texto: `Piorou ${formatarDb(-diferenca)} dB` }

  return (
    <section className="sinal-antes-depois" aria-label="Sinal da ONU antes e depois">
      <h3>Sinal da ONU</h3>
      <div className="sinal-antes-depois-comparar">
        <Lado rotulo={`Ao iniciar · ${horaInicio}`} rx={inicio.sinal_onu} />
        <LuArrowRight size={20} aria-hidden className="sinal-antes-depois-seta" />
        <Lado rotulo={`Última leitura${horaLeitura}`} rx={rxAgora} />
      </div>
      <p className={`sinal-antes-depois-resultado ${resultado.classe}`}>{resultado.texto}</p>
      <p className="sinal-antes-depois-nota" role="status">
        {lendo
          ? 'Lendo o sinal atual…'
          : falhou
            ? 'Não foi possível ler o sinal agora: o valor acima é da última leitura.'
            : 'Ao confirmar, o sinal é lido novamente e registrado na finalização.'}
      </p>
    </section>
  )
}

function Lado({ rotulo, rx }: { rotulo: string; rx: number }) {
  const nivel = nivelSinalOnu(rx)
  return (
    <div className="sinal-antes-depois-lado">
      <span>{rotulo}</span>
      <strong>
        {formatarDb(rx)} <small>dBm</small>
      </strong>
      {nivel !== 'desconhecida' && <i className={`faixa-sinal-selo faixa-sinal-selo-${nivel}`}>{ROTULO[nivel]}</i>}
    </div>
  )
}
