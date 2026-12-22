import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import RotaProtegida from './components/RotaProtegida'
import RotaPermitida from './components/RotaPermitida'
import BottomNav from './components/BottomNav'
import StatusBanners from './components/StatusBanners'
import RestaurarRolagem from './components/RestaurarRolagem'
import Spinner from './components/Spinner'
import { useSessao } from './auth/useSessao'
import { aplicarVersaoNovaSePreciso } from './utils/atualizacaoApp'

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
const Login = lazy(() => import('./pages/Login'))
const OnuStatus = lazy(() => import('./pages/OnuStatus'))
const LogControllr = lazy(() => import('./pages/LogControllr'))
const Permissoes = lazy(() => import('./pages/Permissoes'))
const Suporte = lazy(() => import('./pages/Suporte'))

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
          <Route
            path="/"
            element={
              <RotaProtegida>
                <Home />
              </RotaProtegida>
            }
          />
          <Route
            path="/clientes"
            element={
              <RotaProtegida>
                <BuscaCliente />
              </RotaProtegida>
            }
          />
          <Route
            path="/clientes/:clientPk"
            element={
              <RotaProtegida>
                <DetalheCliente />
              </RotaProtegida>
            }
          />
          <Route
            path="/conexao"
            element={
              <RotaProtegida>
                <Conexao />
              </RotaProtegida>
            }
          />
          <Route
            path="/offline"
            element={
              <RotaProtegida>
                <RotaPermitida acao="tela_offline">
                  <ClientesOffline />
                </RotaPermitida>
              </RotaProtegida>
            }
          />
          <Route
            path="/onu"
            element={
              <RotaProtegida>
                <OnuStatus />
              </RotaProtegida>
            }
          />
          <Route
            path="/suporte"
            element={
              <RotaProtegida>
                <Suporte />
              </RotaProtegida>
            }
          />
          <Route
            path="/suporte/:ticketPk"
            element={
              <RotaProtegida>
                <DetalheChamado />
              </RotaProtegida>
            }
          />
          <Route
            path="/os/:ticketPk"
            element={
              <RotaProtegida>
                <DetalheOrdemServico />
              </RotaProtegida>
            }
          />
          <Route
            path="/ferramentas"
            element={
              <RotaProtegida>
                <Ferramentas />
              </RotaProtegida>
            }
          />
          <Route
            path="/ferramentas/potencia"
            element={
              <RotaProtegida>
                <Potencia />
              </RotaProtegida>
            }
          />
          <Route
            path="/ferramentas/firmwares"
            element={
              <RotaProtegida>
                <RotaPermitida acao="firmwares">
                  <Firmwares />
                </RotaPermitida>
              </RotaProtegida>
            }
          />
          <Route
            path="/auditoria"
            element={
              <RotaProtegida>
                <Auditoria />
              </RotaProtegida>
            }
          />
          <Route
            path="/log-controllr"
            element={
              <RotaProtegida>
                <LogControllr />
              </RotaProtegida>
            }
          />
          <Route
            path="/permissoes"
            element={
              <RotaProtegida>
                <Permissoes />
              </RotaProtegida>
            }
          />
          <Route
            path="/mapa"
            element={
              <RotaProtegida>
                <RotaPermitida acao="tela_mapa">
                  <MapaCtos />
                </RotaPermitida>
              </RotaProtegida>
            }
          />
          <Route
            path="/financeiro"
            element={
              <RotaProtegida>
                <RotaPermitida acao="fin_ver">
                  <Financeiro />
                </RotaPermitida>
              </RotaProtegida>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      {logado && mostrarBottomNav(location.pathname) && <BottomNav />}
    </>
  )
}

export default App
