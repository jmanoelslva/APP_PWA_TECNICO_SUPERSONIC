import { useEffect, useState } from 'react'
import { useSessao } from '../auth/useSessao'

/** Coletor de OLTs opcional em /olt/: menu só com o coletor no ar e o técnico liberado (tela Permissões). */
export function useColetorOlt(): boolean {
  const liberado = useSessao().tecnico?.coletor_olt === true
  const [disponivel, setDisponivel] = useState(false)

  useEffect(() => {
    if (!liberado) return
    const controle = new AbortController()
    const limite = setTimeout(() => controle.abort(), 5000)
    fetch('/olt/api/saude', { credentials: 'same-origin', cache: 'no-store', signal: controle.signal })
      .then(async (resposta) => {
        if (!resposta.ok || !resposta.headers.get('content-type')?.includes('application/json')) return
        const corpo = (await resposta.json()) as { app?: string }
        setDisponivel(corpo.app === 'coletor-olt')
      })
      .catch(() => setDisponivel(false))
      .finally(() => clearTimeout(limite))
    return () => {
      clearTimeout(limite)
      controle.abort()
    }
  }, [liberado])

  return liberado && disponivel
}
