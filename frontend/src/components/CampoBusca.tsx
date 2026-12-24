import type { InputHTMLAttributes } from 'react'
import { LuScanQrCode, LuSearch } from 'react-icons/lu'

/** Busca geral (Início e Buscar), com o leitor de código. Estilo em Home.css. */
export default function CampoBusca({
  onLer,
  ...campo
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { onLer: () => void }) {
  return (
    <div className="home-busca-campo">
      <LuSearch size={20} className="home-busca-icone" aria-hidden="true" />
      <input
        enterKeyHint="search"
        placeholder="Cliente, CPF, contrato, ONU, PPPoE"
        aria-label="Buscar cliente, CPF, contrato, ONU ou PPPoE"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...campo}
      />
      <button
        type="button"
        className="home-busca-leitor"
        onClick={onLer}
        aria-label="Ler código de barras ou QR pela câmera"
        title="Ler código de barras ou QR pela câmera"
      >
        <LuScanQrCode size={22} />
      </button>
    </div>
  )
}
