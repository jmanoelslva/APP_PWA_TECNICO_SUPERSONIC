import { useState } from 'react'
import { ApiError } from '../api/client'

export const mensagemErro = (ex: unknown, padrao: string) => (ex instanceof ApiError ? ex.message : padrao)

/** Executa uma ação da folha guardando o erro ao lado dos campos. */
export function useAcao() {
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function executar(acao: () => Promise<void>) {
    setOcupado(true)
    setErro(null)
    try {
      await acao()
    } catch (ex) {
      setErro(mensagemErro(ex, 'Falha de conexão. Tente novamente.'))
    } finally {
      setOcupado(false)
    }
  }
  return { ocupado, erro, setErro, executar }
}
