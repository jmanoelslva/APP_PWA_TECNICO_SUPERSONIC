import { useEffect, useState } from 'react'
import { useSessao } from '../auth/useSessao'
import { etapasNaFila, EVENTO_ETAPAS, type ItemEtapa } from '../utils/filaEtapas'

/** Etapas da OS salvas no aparelho, relidas a cada entrada ou saída da fila. */
export function useEtapasNaFila(): ItemEtapa[] {
  const usuario = useSessao().tecnico?.username
  const [itens, setItens] = useState(() => etapasNaFila(usuario))
  useEffect(() => {
    const reler = () => setItens(etapasNaFila(usuario))
    reler()
    window.addEventListener(EVENTO_ETAPAS, reler)
    return () => window.removeEventListener(EVENTO_ETAPAS, reler)
  }, [usuario])
  return itens
}
