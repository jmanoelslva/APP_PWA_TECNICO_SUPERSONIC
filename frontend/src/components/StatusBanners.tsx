import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useOnline } from '../hooks/useOnline'
import { INTERVALO_VERIFICACAO_MS } from '../utils/atualizacaoApp'
import { EVENTO_FILA, EVENTO_FILA_MUDOU, contarFila, type DetalheEventoFila } from '../utils/filaAnexos'
import { useToast } from './Toast/useToast'
import './StatusBanners.css'

/** Anexos aguardando envio, recontados a cada entrada/saída da fila. */
function useAnexosNaFila(): number {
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

function textoFila(n: number): string {
  return n === 1 ? '1 anexo aguardando envio' : `${n} anexos aguardando envio`
}

/** Faixa fixa no topo: sem internet (e anexos na fila), ou versão nova do app disponível. */
export default function StatusBanners() {
  const online = useOnline()
  const naFila = useAnexosNaFila()
  const { toast } = useToast()
  // Em qualquer tela: anexo da fila que o servidor não aceitou.
  useEffect(() => {
    const avisar = (evento: Event) => {
      const { ticketPk, resultado } = (evento as CustomEvent<DetalheEventoFila>).detail
      if (resultado === 'descartado') toast(`Anexo do chamado #${ticketPk} recusado pelo servidor e retirado da fila. Anexe novamente.`)
    }
    window.addEventListener(EVENTO_FILA, avisar)
    return () => window.removeEventListener(EVENTO_FILA, avisar)
  }, [toast])
  const {
    needRefresh: [precisaAtualizar],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      // Força checar o sw.js (o navegador só checa a cada ~24 h): ao abrir, ao voltar e de tempos em tempos na tela.
      registration.update()
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update()
      })
      setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine) registration.update()
      }, INTERVALO_VERIFICACAO_MS)
    },
  })

  if (!online) {
    return (
      <div className="status-banner status-banner-offline" role="status">
        Sem conexão com a internet{naFila > 0 && ` · ${textoFila(naFila)}`}
      </div>
    )
  }

  // Atualizar não perde a fila: ela fica guardada no aparelho.
  if (precisaAtualizar) {
    return (
      <div className="status-banner status-banner-atualizar">
        <span>Nova versão disponível{naFila > 0 && ` · ${textoFila(naFila)}`}</span>
        <button onClick={() => updateServiceWorker(true)}>Atualizar</button>
      </div>
    )
  }

  if (naFila > 0) {
    return (
      <div className="status-banner status-banner-fila" role="status">
        {textoFila(naFila)}
      </div>
    )
  }

  return null
}
