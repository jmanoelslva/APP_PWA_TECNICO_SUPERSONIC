import { LuArrowLeft } from 'react-icons/lu'
import { useLocation, useNavigate } from 'react-router-dom'
import { idxHistorico, telaAnterior } from '../utils/navegacaoAbas'
import './CabecalhoTela.css'

/** Volta à tela de origem; aberta direto (aviso ou link), vai à tela acima. */
export default function BotaoVoltar() {
  const navigate = useNavigate()
  const anterior = telaAnterior(useLocation().pathname) ?? '/'
  return (
    <button
      type="button"
      className="cabecalho-tela-voltar"
      aria-label="Voltar"
      onClick={() => (idxHistorico() > 0 ? navigate(-1) : navigate(anterior, { replace: true, viewTransition: true }))}
    >
      <LuArrowLeft size={22} aria-hidden="true" />
    </button>
  )
}
