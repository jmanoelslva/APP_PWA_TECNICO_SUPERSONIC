import { useCallback, useEffect, useRef, useState } from 'react'
import { lerRegistroOs, salvarRegistroOs, type RegistroOs } from '../api/campo'
import { PREFIXO_RASCUNHO } from '../utils/rascunhoFinalizacao'
import { REGISTRO_VAZIO } from '../utils/registroOs'

const chaveDe = (osPk: number) => `${PREFIXO_RASCUNHO}registro-${osPk}`
const ESPERA_ENVIO_MS = 1500

function lerLocal(osPk: number): RegistroOs | null {
  try {
    const salvo = JSON.parse(localStorage.getItem(chaveDe(osPk)) ?? 'null') as Partial<RegistroOs> | null
    return salvo && { ...REGISTRO_VAZIO, ...salvo }
  } catch {
    return null
  }
}

/** Causa, solução, material e roteiro da OS: ficam no aparelho e vão ao servidor quando há internet; a finalização leva tudo. */
export function useRegistroOs(ticketPk: number, osPk: number | undefined) {
  const [registro, setRegistro] = useState<RegistroOs>(REGISTRO_VAZIO)
  const atual = useRef(registro)
  const envio = useRef<ReturnType<typeof setTimeout>>(undefined)

  const definir = useCallback((novo: RegistroOs) => {
    atual.current = novo
    setRegistro(novo)
  }, [])

  useEffect(() => {
    if (!osPk) return
    const local = lerLocal(osPk)
    definir(local ?? REGISTRO_VAZIO)
    let cancelado = false
    lerRegistroOs(ticketPk, osPk)
      .then(({ registro: r }) => {
        if (cancelado) return
        const meu = atual.current
        // O que está no aparelho é mais novo.
        definir({
          causa: meu.causa ?? r.causa,
          solucao: meu.causa ? meu.solucao : r.solucao,
          material: local || meu.material.length ? meu.material : r.material,
          roteiro: { ...r.roteiro, ...meu.roteiro },
          conferencia: r.conferencia,
        })
      })
      .catch(() => {})
    return () => {
      cancelado = true
      clearTimeout(envio.current)
    }
  }, [ticketPk, osPk, definir])

  const mudar = useCallback(
    (mudanca: Partial<RegistroOs> | ((atual: RegistroOs) => Partial<RegistroOs>)) => {
      if (!osPk) return
      const novo = { ...atual.current, ...(typeof mudanca === 'function' ? mudanca(atual.current) : mudanca) }
      definir(novo)
      try {
        localStorage.setItem(chaveDe(osPk), JSON.stringify(novo))
      } catch {
        // sem armazenamento: vale nesta tela
      }
      clearTimeout(envio.current)
      const { causa, solucao, material, roteiro } = novo
      envio.current = setTimeout(() => void salvarRegistroOs(ticketPk, osPk, { causa, solucao, material, roteiro }).catch(() => {}), ESPERA_ENVIO_MS)
    },
    [ticketPk, osPk, definir],
  )

  /** Finalizada: o registro já seguiu com ela. */
  const esquecer = useCallback(() => {
    clearTimeout(envio.current)
    if (osPk) localStorage.removeItem(chaveDe(osPk))
  }, [osPk])

  return { registro, mudar, esquecer }
}
