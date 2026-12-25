import { lazy, Suspense, useEffect, type ComponentType } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import RotaProtegida from './components/RotaProtegida'
import RotaPermitida from './components/RotaPermitida'
import BottomNav from './components/BottomNav'
import StatusBanners from './components/StatusBanners'
import RestaurarRolagem from './components/RestaurarRolagem'
import Spinner from './components/Spinner'
import { useSessao } from './auth/useSessao'
import { aplicarVersaoNovaSePreciso } from './utils/atualizacaoApp'
import { copiaDasOs } from './utils/copiaOs'
import { copiaDoProjeto } from './utils/copiaRede'
import type { AcaoPermissao } from './utils/permissoes'

// Uma página por chunk — carregada só quando o técnico navega até ela.
const BuscaCliente = lazy(() => import('./pages/BuscaCliente'))
const ClientesOffline = lazy(() => import('./pages/ClientesOffline'))
const Conexao = lazy(() => import('./pages/Conexao'))
const Potencia = lazy(() => import('./pages/Potencia'))
const Firmwares = lazy(() => import('./pages/Firmwares'))
const DetalheChamado = lazy(() => import('./pages/DetalheChamado'))
const DetalheCliente = lazy(() => import('./pages/DetalheCliente'))
const DetalheOrdemServico = lazy(() => import('./pages/DetalheOrdemServico'))
const Auditoria = lazy(() => import('./pages/Auditoria'))
const Ferramentas = lazy(() => import('./pages/Ferramentas'))
const Financeiro = lazy(() => import('./pages/Financeiro'))
const Home = lazy(() => import('./pages/Home'))
const MapaCtos = lazy(() => import('./pages/MapaCtos'))
const RedeOptica = lazy(() => import('./pages/RedeOptica'))
const Login = lazy(() => import('./pages/Login'))
const OnuStatus = lazy(() => import('./pages/OnuStatus'))
const LogControllr = lazy(() => import('./pages/LogControllr'))
const Backup = lazy(() => import('./pages/Backup'))
const Permissoes = lazy(() => import('./pages/Permissoes'))
const SuportesFechados = lazy(() => import('./pages/SuportesFechados'))
const Suporte = lazy(() => import('./pages/Suporte'))
const Rompimentos = lazy(() => import('./pages/campo/Rompimentos'))
const Rompimento = lazy(() => import('./pages/campo/Rompimento'))
const Afetados = lazy(() => import('./pages/campo/Afetados'))
const Ficha = lazy(() => import('./pages/campo/Ficha'))
const PotenciaPortas = lazy(() => import('./pages/campo/PotenciaPortas'))
const SinalPiorando = lazy(() => import('./pages/campo/SinalPiorando'))
const Preventivas = lazy(() => import('./pages/campo/Preventivas'))
const PreventivaDetalhe = lazy(() => import('./pages/campo/PreventivaDetalhe'))
const MeuEstoque = lazy(() => import('./pages/campo/MeuEstoque'))
const SetorEstoque = lazy(() => import('./pages/campo/SetorEstoque'))
const Indicadores = lazy(() => import('./pages/campo/Indicadores'))
const RotaDoDia = lazy(() => import('./pages/os/RotaDoDia'))
const Conferir = lazy(() => import('./pages/os/Conferir'))
const Apoio = lazy(() => import('./pages/os/Apoio'))

const temCopiaOs = () => copiaDasOs() != null
const temCopiaRede = () => copiaDoProjeto() != null

// Telas com sessão; `acao`: a permissão que libera a tela; `comCopia`: abre sem internet se houver cópia.
const ROTAS: { path: string; Tela: ComponentType; acao?: AcaoPermissao; comCopia?: () => boolean }[] = [
  { path: '/', Tela: Home },
  { path: '/clientes', Tela: BuscaCliente },
  { path: '/clientes/:clientPk', Tela: DetalheCliente },
  { path: '/conexao', Tela: Conexao },
  { path: '/offline', Tela: ClientesOffline, acao: 'tela_offline' },
  { path: '/onu', Tela: OnuStatus },
  { path: '/suporte', Tela: Suporte, comCopia: temCopiaOs },
  { path: '/suporte/:ticketPk', Tela: DetalheChamado },
  { path: '/os/:ticketPk', Tela: DetalheOrdemServico, comCopia: temCopiaOs },
  { path: '/os/:ticketPk/conferir', Tela: Conferir },
  { path: '/rota', Tela: RotaDoDia },
  { path: '/apoio/:id', Tela: Apoio },
  { path: '/ferramentas', Tela: Ferramentas },
  { path: '/ferramentas/potencia', Tela: Potencia },
  { path: '/ferramentas/firmwares', Tela: Firmwares, acao: 'firmwares' },
  { path: '/auditoria', Tela: Auditoria },
  { path: '/log-controllr', Tela: LogControllr },
  { path: '/suportes-fechados', Tela: SuportesFechados },
  { path: '/permissoes', Tela: Permissoes },
  { path: '/backup', Tela: Backup },
  { path: '/mapa', Tela: MapaCtos, acao: 'tela_mapa' },
  { path: '/rede', Tela: RedeOptica, acao: 'tela_rede', comCopia: temCopiaRede },
  { path: '/rompimentos', Tela: Rompimentos, acao: 'tela_rede' },
  { path: '/rompimentos/:id', Tela: Rompimento, acao: 'tela_rede' },
  { path: '/rompimentos/:id/afetados', Tela: Afetados, acao: 'tela_rede' },
  { path: '/ficha/:tipo/:chave', Tela: Ficha },
  { path: '/ficha/cto/:pk/potencia', Tela: PotenciaPortas },
  { path: '/sinal', Tela: SinalPiorando, acao: 'tela_sinal' },
  { path: '/preventivas', Tela: Preventivas, acao: 'tela_sinal' },
  { path: '/preventivas/detalhe', Tela: PreventivaDetalhe, acao: 'tela_sinal' },
  { path: '/indicadores', Tela: Indicadores },
  { path: '/estoque', Tela: MeuEstoque },
  { path: '/estoque/setor', Tela: SetorEstoque, acao: 'estoque_gerir' },
  { path: '/financeiro', Tela: Financeiro, acao: 'fin_ver' },
]

// Sem barra: login e chat do chamado (tem barra própria).
function mostrarBottomNav(pathname: string): boolean {
  if (pathname === '/login') return false
  if (pathname.startsWith('/suporte/')) return false
  return true
}

function App() {
  const { logado } = useSessao()
  const location = useLocation()

  // Versão nova: recarrega na troca de tela.
  useEffect(() => {
    aplicarVersaoNovaSePreciso()
  }, [location.pathname])

  return (
    <>
      <StatusBanners />
      <RestaurarRolagem />
      <Suspense fallback={<Spinner tela />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          {ROTAS.map(({ path, Tela, acao, comCopia }) => (
            <Route
              key={path}
              path={path}
              element={
                <RotaProtegida comCopia={comCopia}>
                  {acao ? (
                    <RotaPermitida acao={acao}>
                      <Tela />
                    </RotaPermitida>
                  ) : (
                    <Tela />
                  )}
                </RotaProtegida>
              }
            />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      {logado && mostrarBottomNav(location.pathname) && <BottomNav />}
    </>
  )
}

export default App
