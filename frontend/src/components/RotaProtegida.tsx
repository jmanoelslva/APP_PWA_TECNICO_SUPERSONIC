import { useRef, type ReactNode } from 'react'
import { LuWaypoints } from 'react-icons/lu'
import { Link, Navigate } from 'react-router-dom'
import { useSessao } from '../auth/useSessao'
import { copiaDoProjeto } from '../utils/copiaRede'
import EstadoErro from './EstadoErro'
import Spinner from './Spinner'

/** Redireciona para o login quem tentar acessar uma tela protegida sem sessão ativa. */
export default function RotaProtegida({ children, comCopia = false }: { children: ReactNode; comCopia?: boolean }) {
  const { logado, verificando, semConexao, verificarSessao } = useSessao()
  // Rede óptica sem internet: abre a cópia e a mantém na tela enquanto a sessão é conferida.
  const naCopia = useRef(false)
  if (comCopia && !logado && (naCopia.current ? verificando || semConexao : semConexao && copiaDoProjeto() != null)) {
    naCopia.current = true
    return <>{children}</>
  }
  naCopia.current = false
  if (verificando) {
    return <Spinner tela />
  }
  if (!logado && semConexao) {
    return (
      <>
        <EstadoErro mensagem="Sem conexão com o servidor." onTentarDeNovo={verificarSessao} />
        {copiaDoProjeto() != null && (
          <div className="rota-copia">
            <Link to="/rede" className="botao botao-secundario">
              <LuWaypoints size={18} /> Rede óptica salva no celular
            </Link>
          </div>
        )}
      </>
    )
  }
  if (!logado) return <Navigate to="/login" replace />
  return <>{children}</>
}
