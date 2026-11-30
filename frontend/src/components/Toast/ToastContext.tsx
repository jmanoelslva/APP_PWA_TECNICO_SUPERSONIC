import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ToastContext, type AcaoToast, type TipoToast } from './toast-context'
import { vibrar } from '../../utils/vibrar'
import './Toast.css'

interface ItemToast {
  id: number
  mensagem: string
  tipo: TipoToast
  acao?: AcaoToast
}

const DURACAO_MS = 3500
const DURACAO_COM_ACAO_MS = 6000

/** Toasts empilhados no rodapé, somem sozinhos. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<ItemToast[]>([])
  const proximoId = useRef(0)

  const fechar = useCallback((id: number) => {
    setItens((atual) => atual.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback((mensagem: string, tipo: TipoToast = 'erro', acao?: AcaoToast) => {
    const id = proximoId.current++
    // Sucesso vibra curto, erro duplo, info não vibra.
    if (tipo === 'sucesso') vibrar('sucesso')
    else if (tipo === 'erro') vibrar('erro')
    setItens((atual) => [...atual, { id, mensagem, tipo, acao }])
    setTimeout(() => fechar(id), acao ? DURACAO_COM_ACAO_MS : DURACAO_MS)
  }, [fechar])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="toast-pilha">
        {itens.map((item) => (
          <div key={item.id} className={`toast toast-${item.tipo}`} role="status">
            <span className="toast-texto">{item.mensagem}</span>
            {item.acao && (
              <button
                type="button"
                className="toast-acao"
                onClick={() => {
                  item.acao?.aoTocar()
                  fechar(item.id)
                }}
              >
                {item.acao.rotulo}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
