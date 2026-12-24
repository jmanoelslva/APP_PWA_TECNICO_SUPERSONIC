import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useAnexosNaFila } from '../hooks/useAnexosNaFila'
import { useEtapasNaFila } from '../hooks/useEtapasNaFila'
import { useOnline } from '../hooks/useOnline'
import { INTERVALO_VERIFICACAO_MS } from '../utils/atualizacaoApp'
import { EVENTO_FILA, type DetalheEventoFila } from '../utils/filaAnexos'
import { EVENTO_ETAPAS, NOME_ETAPA, type DetalheEventoEtapas } from '../utils/filaEtapas'
import { useToast } from './Toast/useToast'
import './StatusBanners.css'

function textoFila(anexos: number, etapas: number): string {
  const partes = [etapas && `${etapas} ${etapas === 1 ? 'etapa' : 'etapas'}`, anexos && `${anexos} ${anexos === 1 ? 'anexo' : 'anexos'}`]
  return `${partes.filter(Boolean).join(' e ')} aguardando envio`
}

/** Faixa fixa no topo: sem internet (e anexos na fila), ou versão nova do app disponível. */
export default function StatusBanners() {
  const online = useOnline()
  const anexos = useAnexosNaFila()
  const etapas = useEtapasNaFila().length
  const naFila = anexos + etapas
  const { toast } = useToast()
  // Em qualquer tela: anexo da fila que o servidor não aceitou.
  useEffect(() => {
    const avisar = (evento: Event) => {
      const { ticketPk, resultado } = (evento as CustomEvent<DetalheEventoFila>).detail
      if (resultado === 'descartado') toast(`Anexo do chamado #${ticketPk} recusado pelo servidor e retirado da fila. Anexe novamente.`)
    }
    const avisarEtapa = (evento: Event) => {
      const { item, resultado } = (evento as CustomEvent<DetalheEventoEtapas>).detail
      if (!item || !resultado) return
      const nome = `${NOME_ETAPA[item.etapa]} de ${item.cliente || `chamado #${item.ticketPk}`}`
      if (resultado === 'enviado') toast(`${nome}: enviada.`, 'sucesso')
      else toast(`${nome}: não enviada. A OS já foi fechada ou o prazo passou. Verificar com o escritório.`)
    }
    window.addEventListener(EVENTO_FILA, avisar)
    window.addEventListener(EVENTO_ETAPAS, avisarEtapa)
    return () => {
      window.removeEventListener(EVENTO_FILA, avisar)
      window.removeEventListener(EVENTO_ETAPAS, avisarEtapa)
    }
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
        Sem conexão com a internet{naFila > 0 && ` · ${textoFila(anexos, etapas)}`}
      </div>
    )
  }

  // Atualizar não perde a fila: ela fica guardada no aparelho.
  if (precisaAtualizar) {
    return (
      <div className="status-banner status-banner-atualizar">
        <span>Nova versão disponível{naFila > 0 && ` · ${textoFila(anexos, etapas)}`}</span>
        <button onClick={() => updateServiceWorker(true)}>Atualizar</button>
      </div>
    )
  }

  if (naFila > 0) {
    return (
      <div className="status-banner status-banner-fila" role="status">
        {textoFila(anexos, etapas)}
      </div>
    )
  }

  return null
}
