import './ModalConfirmarLogout.css'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'

interface Props {
  aberto: boolean
  anexo: boolean
  excluindo: boolean
  onCancelar: () => void
  onConfirmar: () => void
}

/** Confirmação de excluir mensagem ou anexo do chamado. */
export default function ModalConfirmarExclusao({ aberto, anexo, excluindo, onCancelar, onConfirmar }: Props) {
  useFecharComVoltar(aberto, onCancelar)
  if (!aberto) return null

  return (
    <div className="modal-confirmar-logout-fundo folha-fundo" onClick={onCancelar}>
      <div
        className="modal-confirmar-logout folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-exclusao"
        onClick={(evento) => evento.stopPropagation()}
      >
        <h2 id="titulo-exclusao">{anexo ? 'Excluir anexo?' : 'Excluir mensagem?'}</h2>
        <p>Esta ação não pode ser desfeita.</p>
        <div className="modal-confirmar-logout-acoes">
          <button type="button" className="botao botao-secundario" disabled={excluindo} onClick={onCancelar}>
            Cancelar
          </button>
          <button type="button" className="botao botao-perigo" disabled={excluindo} aria-busy={excluindo} onClick={onConfirmar}>
            {excluindo ? 'Excluindo…' : 'Excluir'}
          </button>
        </div>
      </div>
    </div>
  )
}
