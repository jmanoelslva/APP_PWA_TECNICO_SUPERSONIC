import { useState } from 'react'
import { useLocation } from 'react-router-dom'

export const PASSO_VER_MAIS = 20

/** Quantos itens da lista mostrar. Filtro novo volta ao começo; ao voltar para a tela, continua de onde estava. */
export function useVerMais(tela: string, filtro: string): [number, () => void] {
  const { key } = useLocation()
  const chave = `supersonic-ver-mais-${tela}`
  const [estado, setEstado] = useState(() => {
    try {
      const [entrada, salvo] = (sessionStorage.getItem(chave) ?? '').split('|')
      if (entrada === key && Number(salvo) > PASSO_VER_MAIS) return { filtro, mostrar: Number(salvo) }
    } catch {
      // sem armazenamento: começa do início
    }
    return { filtro, mostrar: PASSO_VER_MAIS }
  })
  const mostrar = estado.filtro === filtro ? estado.mostrar : PASSO_VER_MAIS
  function verMais() {
    const novo = mostrar + PASSO_VER_MAIS
    setEstado({ filtro, mostrar: novo })
    try {
      sessionStorage.setItem(chave, `${key}|${novo}`)
    } catch {
      // vale só nesta visita
    }
  }
  return [mostrar, verMais]
}
