import { createContext } from 'react'

export type TipoToast = 'info' | 'sucesso' | 'erro'

/** Botão no aviso (ex.: "Desfazer"); o aviso fica mais tempo na tela. */
export interface AcaoToast {
  rotulo: string
  aoTocar: () => void
}

export interface ToastContextValue {
  toast: (mensagem: string, tipo?: TipoToast, acao?: AcaoToast) => void
}

// Contexto em arquivo próprio para não quebrar o Fast Refresh.
export const ToastContext = createContext<ToastContextValue | null>(null)
