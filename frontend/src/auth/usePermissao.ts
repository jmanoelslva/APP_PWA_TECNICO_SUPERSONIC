import { useCallback, useContext } from 'react'
import { ToastContext } from '../components/Toast/toast-context'
import { NOME_ACAO, type AcaoPermissao } from '../utils/permissoes'
import { SessionContext } from './session-context'

/** Ações liberadas (tela Permissões). Sem resposta do servidor (ou fora da sessão), libera: o servidor confere de novo. */
export function usePermissao() {
  const tecnico = useContext(SessionContext)?.tecnico
  const toast = useContext(ToastContext)?.toast
  const pode = useCallback((acao: AcaoPermissao) => tecnico?.permissoes?.[acao] !== false, [tecnico])
  /** true (e avisa) quando bloqueada: use no começo do clique. */
  const bloquear = useCallback(
    (acao: AcaoPermissao) => {
      if (tecnico?.permissoes?.[acao] !== false) return false
      toast?.(`Bloqueado pelo administrador: ${NOME_ACAO[acao]}.`, 'info')
      return true
    },
    [tecnico, toast],
  )
  return { pode, bloquear }
}
