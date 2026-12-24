import { useEffect, useState } from 'react'
import { contarFila, EVENTO_FILA, EVENTO_FILA_MUDOU } from '../utils/filaAnexos'

/** Anexos aguardando envio, recontados a cada entrada/saída da fila. */
export function useAnexosNaFila(): number {
  const [quantidade, setQuantidade] = useState(0)
  useEffect(() => {
    const recontar = () => void contarFila().then(setQuantidade)
    recontar()
    window.addEventListener(EVENTO_FILA, recontar)
    window.addEventListener(EVENTO_FILA_MUDOU, recontar)
    return () => {
      window.removeEventListener(EVENTO_FILA, recontar)
      window.removeEventListener(EVENTO_FILA_MUDOU, recontar)
    }
  }, [])
  return quantidade
}
