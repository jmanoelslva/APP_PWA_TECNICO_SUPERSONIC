import type { Situacao } from '../../utils/situacaoAgora'
import { ICONE_MOTIVO } from './iconesMotivo'
import './SeloMotivo.css'

/** Motivo provável do offline; `passo` mostra o que verificar. */
export default function SeloMotivo({ motivo, passo = false }: { motivo: Situacao; passo?: boolean }) {
  const Icone = ICONE_MOTIVO[motivo.tipo]
  return (
    <div className={`selo-motivo motivo-${motivo.tipo}`}>
      <span className="selo-motivo-titulo">
        <Icone size={16} aria-hidden="true" />
        {motivo.titulo}
      </span>
      {passo && <span className="selo-motivo-passo">{motivo.passo}</span>}
    </div>
  )
}
