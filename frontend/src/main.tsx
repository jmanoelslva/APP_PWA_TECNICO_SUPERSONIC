import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { SessionProvider } from './auth/SessionContext.tsx'
import { ToastProvider } from './components/Toast/ToastContext.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { iniciarTema } from './utils/tema.ts'
import { iniciarFilaAnexos } from './utils/filaAnexos.ts'
import { iniciarFilaEtapas } from './utils/filaEtapas.ts'
import { iniciarArrastarFolhas } from './utils/arrastarFolhas.ts'
import { iniciarTeclado } from './utils/teclado.ts'
import { iniciarAtualizacaoApp } from './utils/atualizacaoApp.ts'
import { iniciarSemMenuContexto } from './utils/menuContexto.ts'
import { iniciarLocalizacaoAuditoria } from './utils/localizacaoAuditoria.ts'
import './index.css'
import App from './App.tsx'

// Antes do primeiro render, para não piscar no tema errado.
iniciarTema()
// Anexos que ficaram na fila sem sinal: envia agora e quando a rede voltar.
iniciarFilaAnexos()
// Etapas da OS confirmadas sem internet.
iniciarFilaEtapas()
// Janelas que sobem de baixo fecham ao arrastar para baixo.
iniciarArrastarFolhas()
// Folhas acima do teclado (ver utils/teclado.ts).
iniciarTeclado()
// Versão nova sem fechar e abrir o app (ver utils/atualizacaoApp.ts).
iniciarAtualizacaoApp()
// Localização do técnico nas ações de campo (auditoria).
iniciarLocalizacaoAuditoria()
// Segurar o dedo em botão ou link não abre o menu do navegador.
iniciarSemMenuContexto()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <ToastProvider>
          <SessionProvider>
            <App />
          </SessionProvider>
        </ToastProvider>
      </ErrorBoundary>
    </BrowserRouter>
  </StrictMode>,
)
