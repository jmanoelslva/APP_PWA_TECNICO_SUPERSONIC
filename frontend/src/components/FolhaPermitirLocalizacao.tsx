import { useEffect, useState } from 'react'
import { LuMapPin } from 'react-icons/lu'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { estadoLocalizacao, pedirLocalizacao } from '../utils/localizacaoAuditoria'
import './FolhaPermitirLocalizacao.css'

// Pedido feito uma vez por aparelho; depois, só pelas Configurações.
const CHAVE = 'supersonic-tecnico-localizacao-perguntada'

function jaPerguntado(): boolean {
  try {
    return localStorage.getItem(CHAVE) === '1'
  } catch {
    return true
  }
}

function marcarPerguntado(): void {
  try {
    localStorage.setItem(CHAVE, '1')
  } catch {
    // Sem armazenamento: a janela volta no próximo acesso.
  }
}

/** Após o login: pede a localização usada na auditoria das ações de campo, se ainda não foi respondida. */
export default function FolhaPermitirLocalizacao() {
  const [aberta, setAberta] = useState(false)
  const [pedindo, setPedindo] = useState(false)

  useEffect(() => {
    if (jaPerguntado()) return
    let cancelado = false
    void estadoLocalizacao().then((estado) => {
      if (cancelado) return
      if (estado === 'perguntar') setAberta(true)
      else marcarPerguntado()
    })
    return () => {
      cancelado = true
    }
  }, [])

  const fechar = () => {
    marcarPerguntado()
    setAberta(false)
  }
  useFecharComVoltar(aberta, fechar)
  if (!aberta) return null

  const permitir = async () => {
    setPedindo(true)
    await pedirLocalizacao()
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
        <span className="folha-permitir-local-icone" aria-hidden="true">
          <LuMapPin size={22} />
        </span>
        <h2 id="folha-permitir-local-titulo">Permitir a localização</h2>
        <p>
          A auditoria registra o local nas ações de campo: OS, conexão, ONU, CTO e endereço. Também é usada no mapa e
          na posição do endereço.
        </p>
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
        <p className="folha-permitir-local-obs">Pode ser alterada depois em Configurações › Localização.</p>
      </div>
    </div>
  )
}
