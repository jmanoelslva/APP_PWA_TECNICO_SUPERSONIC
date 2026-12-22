import { useState } from 'react'
import { LuLock, LuScrollText } from 'react-icons/lu'
import { useSessao } from '../auth/useSessao'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoVazio from '../components/EstadoVazio'
import ListaLogControllr from '../components/ListaLogControllr'
import PullToRefresh from '../components/PullToRefresh'
import { CORES } from '../utils/cores'

/** Log geral do Controllr. Só para o admin (o servidor confere). */
export default function LogControllr() {
  const admin = useSessao().tecnico?.admin === true
  const [recarga, setRecarga] = useState(0)
  if (!admin) {
    return (
      <div className="tela-bloqueada tela-entrada">
        <EstadoVazio icone={LuLock} titulo="Só o admin abre o log do Controllr" />
      </div>
    )
  }
  return (
    <PullToRefresh aoAtualizar={async () => setRecarga((n) => n + 1)}>
      <div className="auditoria-tela tela-entrada">
        <CabecalhoTela icone={LuScrollText} cor={CORES.ferramentas} titulo="Log do Controllr" />
        <ListaLogControllr recarga={recarga} />
      </div>
    </PullToRefresh>
  )
}
