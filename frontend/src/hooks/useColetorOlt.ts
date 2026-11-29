import { useEffect, useState } from 'react'
import { buscarTecnicoAtual } from '../api/client'

/** Coletor de OLTs opcional em /olt/: menu só com o coletor no ar e o técnico liberado (COLETOR_USUARIOS). */
export function useColetorOlt(): boolean {
  const [disponivel, setDisponivel] = useState(false)

  useEffect(() => {
    const controle = new AbortController()
    const limite = setTimeout(() => controle.abort(), 5000)
    fetch('/olt/api/saude', { credentials: 'same-origin', cache: 'no-store', signal: controle.signal })
      .then(async (resposta) => {
        if (!resposta.ok || !resposta.headers.get('content-type')?.includes('application/json')) return
        const corpo = (await resposta.json()) as { app?: string }
        if (corpo.app !== 'coletor-olt') return
        const tecnico = await buscarTecnicoAtual()
        if (!controle.signal.aborted) setDisponivel(tecnico.coletor_olt === true)
      })
      .catch(() => setDisponivel(false))
      .finally(() => clearTimeout(limite))
    return () => {
      clearTimeout(limite)
      controle.abort()
    }
  }, [])

  return disponivel
}
