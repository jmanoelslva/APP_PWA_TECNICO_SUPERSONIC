import { useEffect, useState } from 'react'
import { LuBell, LuMapPin } from 'react-icons/lu'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import type { useAvisos } from '../hooks/useAvisos'
import { estadoLocalizacao, pedirLocalizacao } from '../utils/localizacaoAuditoria'
import './FolhaPermitirLocalizacao.css'

// Pedido a cada abertura do app enquanto houver permissão pendente.
const CHAVE = 'supersonic-tecnico-localizacao-perguntada'

function jaPerguntado(): boolean {
  try {
    return sessionStorage.getItem(CHAVE) === '1'
  } catch {
    return true
  }
}

function marcarPerguntado(): void {
  try {
    sessionStorage.setItem(CHAVE, '1')
  } catch {
    // Sem armazenamento: a janela volta no próximo acesso.
  }
}

/** Após o login: uma janela para as permissões pendentes (localização e avisos de OS). */
export default function FolhaPermitirLocalizacao({ avisos }: { avisos: ReturnType<typeof useAvisos> }) {
  const [localPendente, setLocalPendente] = useState<boolean | null>(null)
  const [aberta, setAberta] = useState(false)
  const [pedindo, setPedindo] = useState(false)
  const avisosPendentes = avisos.estado === 'desligado'

  useEffect(() => {
    if (jaPerguntado()) return
    let cancelado = false
    void estadoLocalizacao().then((estado) => {
      if (!cancelado) setLocalPendente(estado === 'perguntar')
    })
    return () => {
      cancelado = true
    }
  }, [])

  // Decide só depois de saber o estado dos dois.
  useEffect(() => {
    if (aberta || localPendente === null || avisos.estado === 'carregando' || jaPerguntado()) return
    if (localPendente || avisosPendentes) setAberta(true)
    else marcarPerguntado()
  }, [aberta, localPendente, avisos.estado, avisosPendentes])

  const fechar = () => {
    marcarPerguntado()
    setAberta(false)
  }
  useFecharComVoltar(aberta, fechar)
  if (!aberta) return null

  const permitir = async () => {
    setPedindo(true)
    // Notificação primeiro: o navegador exige o toque recente para pedir.
    if (avisosPendentes) await avisos.ligar()
    if (localPendente) await pedirLocalizacao()
    setPedindo(false)
    fechar()
  }

  return (
    <div className="folha-permitir-local-fundo folha-fundo" onClick={fechar}>
      <div
        className="folha-permitir-local folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-permitir-local-titulo"
        onClick={(evento) => evento.stopPropagation()}
      >
        <h2 id="folha-permitir-local-titulo">Permissões do app</h2>
        <ul className="folha-permitir-local-lista">
          {localPendente && (
            <li>
              <LuMapPin size={20} aria-hidden="true" />
              <span>
                <strong>Localização:</strong> registra o local nas ações de campo.
              </span>
            </li>
          )}
          {avisosPendentes && (
            <li>
              <LuBell size={20} aria-hidden="true" />
              <span>
                <strong>Avisos:</strong> avisa quando chegar OS nova.
              </span>
            </li>
          )}
        </ul>
        <div className="folha-permitir-local-acoes">
          <button type="button" className="botao botao-secundario" onClick={fechar} disabled={pedindo}>
            Agora não
          </button>
          <button
            type="button"
            className="botao botao-primario"
            onClick={() => void permitir()}
            disabled={pedindo}
            aria-busy={pedindo}
          >
            Permitir
          </button>
        </div>
        <p className="folha-permitir-local-obs">Pode ser alterado depois em Configurações.</p>
      </div>
    </div>
  )
}
