import type { ReactNode } from 'react'
import { LuLock } from 'react-icons/lu'
import { usePermissao } from '../auth/usePermissao'
import { NOME_ACAO, type AcaoPermissao } from '../utils/permissoes'
import EstadoVazio from './EstadoVazio'

/** Tela bloqueada na tela Permissões: explica em vez de abrir (o servidor também recusa). */
export default function RotaPermitida({ acao, children }: { acao: AcaoPermissao; children: ReactNode }) {
  const { pode } = usePermissao()
  if (pode(acao)) return <>{children}</>
  return (
    <div className="tela-bloqueada tela-entrada">
      <EstadoVazio icone={LuLock} titulo={`${NOME_ACAO[acao]} bloqueado pelo administrador`} subtitulo="Peça a liberação ao responsável." />
    </div>
  )
}
