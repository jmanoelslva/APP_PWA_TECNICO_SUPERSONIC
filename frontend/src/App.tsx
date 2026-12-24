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
const Permissoes = lazy(() => import('./pages/Permissoes'))
const SuportesFechados = lazy(() => import('./pages/SuportesFechados'))
const Suporte = lazy(() => import('./pages/Suporte'))

// Telas com sessão; `acao`: a permissão que libera a tela.
const ROTAS: { path: string; Tela: ComponentType; acao?: AcaoPermissao; comCopia?: boolean }[] = [
  { path: '/', Tela: Home },
  { path: '/clientes', Tela: BuscaCliente },
  { path: '/clientes/:clientPk', Tela: DetalheCliente },
  { path: '/conexao', Tela: Conexao },
  { path: '/offline', Tela: ClientesOffline, acao: 'tela_offline' },
  { path: '/onu', Tela: OnuStatus },
  { path: '/suporte', Tela: Suporte },
  { path: '/suporte/:ticketPk', Tela: DetalheChamado },
  { path: '/os/:ticketPk', Tela: DetalheOrdemServico },
  { path: '/ferramentas', Tela: Ferramentas },
  { path: '/ferramentas/potencia', Tela: Potencia },
  { path: '/ferramentas/firmwares', Tela: Firmwares, acao: 'firmwares' },
  { path: '/auditoria', Tela: Auditoria },
  { path: '/log-controllr', Tela: LogControllr },
  { path: '/suportes-fechados', Tela: SuportesFechados },
  { path: '/permissoes', Tela: Permissoes },
  { path: '/mapa', Tela: MapaCtos, acao: 'tela_mapa' },
  { path: '/rede', Tela: RedeOptica, acao: 'tela_rede', comCopia: true },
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
