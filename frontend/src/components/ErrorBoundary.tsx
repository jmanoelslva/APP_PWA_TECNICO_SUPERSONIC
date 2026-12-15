import { Component, type ErrorInfo, type ReactNode } from 'react'
import { LuTriangleAlert } from 'react-icons/lu'
import './ErrorBoundary.css'

interface Props {
  children: ReactNode
}

interface State {
  comErro: boolean
}

/** Erro de render vira tela de erro em vez de tela branca. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { comErro: false }

  static getDerivedStateFromError(): State {
    return { comErro: true }
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error('Erro não tratado:', erro, info.componentStack)
  }

  render() {
    if (this.state.comErro) {
      return (
        <div className="error-boundary-tela">
          <div className="error-boundary-card">
            <LuTriangleAlert className="error-boundary-icone" size={40} aria-hidden="true" />
            <h1>Erro ao exibir esta tela</h1>
            <p>Não foi possível carregar essa parte do app. Tente recarregar a página.</p>
            <button onClick={() => window.location.reload()}>Recarregar</button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
