import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

/** ?voltar_os=<ticket> (atalhos do "Antes de finalizar"): depois de salvar, volta para a OS.
 *  Devolve null quando a tela não veio da OS. */
export function useVoltarParaOs(): (() => void) | null {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const ticket = Number(params.get('voltar_os')) || null
  if (!ticket) return null
  return () => {
    // Veio da OS: volta pelo histórico; aberta direto (sem histórico), abre a OS na aba Finalizar.
    if (location.key !== 'default') navigate(-1)
    else navigate(`/os/${ticket}?aba=checklist`, { replace: true })
  }
}
