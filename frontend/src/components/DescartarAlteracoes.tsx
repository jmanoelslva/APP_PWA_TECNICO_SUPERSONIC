import { useState, type RefObject } from 'react'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'

/** Fechar uma janela com texto digitado pede confirmação. `janela`: o arrastar para baixo já a deslizou; volta ao lugar. */
// eslint-disable-next-line react-refresh/only-export-components
export function useFecharComDescarte(alterado: boolean, onFechar: () => void, janela: RefObject<HTMLElement | null>) {
  const [confirmando, setConfirmando] = useState(false)
  function tentarFechar() {
    if (!alterado) {
      onFechar()
      return
    }
    if (janela.current) janela.current.style.transform = ''
    setConfirmando(true)
  }
  const continuar = () => setConfirmando(false)
  // "Voltar" do celular: fecha a janela ou, na confirmação, continua editando.
  useFecharComVoltar(!confirmando, tentarFechar)
  useFecharComVoltar(confirmando, continuar)
  return { confirmando, tentarFechar, continuar }
}

/** Rodapé da janela enquanto confirma o descarte. */
export default function DescartarAlteracoes({
  pergunta,
  classe,
  onContinuar,
  onDescartar,
}: {
  pergunta: string
  classe: string
  onContinuar: () => void
  onDescartar: () => void
}) {
  return (
    <>
      <p className="descartar-pergunta" role="alert">
        {pergunta}
      </p>
      <div className={classe}>
        <button type="button" className="botao botao-secundario" onClick={onContinuar}>
          Continuar editando
        </button>
        <button type="button" className="botao botao-perigo" onClick={onDescartar}>
          Descartar
        </button>
      </div>
    </>
  )
}
