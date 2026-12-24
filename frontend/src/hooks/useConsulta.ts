import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'

export interface Consulta<T> {
  dados: T | null
  erro: string | null
  recarregar: () => Promise<void>
}

/** Lê ao abrir e quando a chave muda. Resposta de chave anterior é descartada; releitura que falha mantém o que há na tela. */
export function useConsulta<T>(chave: string, ler: () => Promise<T>, mensagem: string): Consulta<T> {
  const [lido, setLido] = useState<{ chave: string; dados: T | null; erro: string | null } | null>(null)
  const lerRef = useRef(ler)
  const pedido = useRef(0)
  useEffect(() => {
    lerRef.current = ler
  })
  const recarregar = useCallback(async () => {
    const meu = ++pedido.current
    try {
      const dados = await lerRef.current()
      if (meu === pedido.current) setLido({ chave, dados, erro: null })
    } catch (ex) {
      const erro = ex instanceof ApiError ? ex.message : mensagem
      if (meu === pedido.current) setLido((antes) => ({ chave, dados: antes?.chave === chave ? antes.dados : null, erro }))
    }
  }, [chave, mensagem])
  useEffect(() => {
    void recarregar()
    return () => {
      pedido.current++
    }
  }, [recarregar])
  const atual = lido?.chave === chave ? lido : null
  return { dados: atual?.dados ?? null, erro: atual?.erro ?? null, recarregar }
}
