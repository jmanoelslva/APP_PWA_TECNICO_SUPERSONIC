import { LuChevronRight } from 'react-icons/lu'
import type { DestinoFibra, FibraDoCabo } from '../utils/fibrasCabo'

/** Fibras do cabo em duas colunas; as que têm CTO ou splitter no projeto levam até lá. */
export default function FibrasDoCabo({ fibras, onIr }: { fibras: FibraDoCabo[]; onIr: (destino: DestinoFibra) => void }) {
  return (
    <>
      <h3>Fibras</h3>
      <ul className="fibras-cabo">
        {fibras.map((f, i) => {
          const { destino } = f
          const conteudo = (
            <>
              <i style={{ background: f.hex }} aria-hidden="true" />
              <span className="item-duas-linhas">
                <strong>{destino?.tipo === 'cto' ? destino.dp.name : destino?.item.nome || f.texto || 'Sem registro'}</strong>
                <small>
                  {String(f.numero).padStart(2, '0')} {f.nome}
                </small>
              </span>
            </>
          )
          return (
            <li key={`${f.numero}-${i}`} className={f.texto ? undefined : 'fibras-cabo-vazia'}>
              {destino ? (
                <button type="button" onClick={() => onIr(destino)}>
                  {conteudo}
                  <LuChevronRight size={16} aria-hidden="true" />
                </button>
              ) : (
                <div>{conteudo}</div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
