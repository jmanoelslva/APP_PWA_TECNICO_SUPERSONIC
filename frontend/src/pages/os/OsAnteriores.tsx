import { LuChevronRight } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import type { OsAnterior } from '../../api/campo'
import { Cartao, ConteudoItem, Marca } from '../../components/Campo'
import { diaCurto, nomeCurto } from '../../utils/campoTexto'
import { formatarDbm } from '../../utils/formatacao'
import { caminhoOs } from '../../utils/minhasOs'

function detalhe(o: OsAnterior): string {
  const feito = [o.causa && `Causa: ${o.causa}`, o.solucao && `Solução: ${o.solucao}`].filter(Boolean).join('. ') || o.texto
  return [
    `${diaCurto(o.quando)}${o.tecnico ? ` · ${nomeCurto(o.tecnico)}` : ''}`,
    feito,
    o.sinal_onu != null && `Sinal ${formatarDbm(o.sinal_onu)} dBm`,
  ]
    .filter(Boolean)
    .join('\n')
}

/** O que já foi feito neste cliente. */
export default function OsAnteriores({ anteriores }: { anteriores: OsAnterior[] }) {
  return (
    <Cartao titulo="OS anteriores">
      <ul className="campo-lista">
        {anteriores.map((o) => (
          <li key={o.op_pk} className="campo-item">
            <Link to={caminhoOs(o.ticket_pk, o.op_pk)} className="campo-item-abrir" viewTransition>
              <ConteudoItem icone={<Marca situacao />} titulo={o.servico ?? 'OS'} detalhe={detalhe(o)} />
              <LuChevronRight size={20} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Cartao>
  )
}
