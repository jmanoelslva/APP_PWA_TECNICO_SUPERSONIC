import type { IconType } from 'react-icons'
import { useLocation } from 'react-router-dom'
import { comAlpha } from '../utils/cores'
import { telaAnterior } from '../utils/navegacaoAbas'
import BotaoVoltar from './BotaoVoltar'
import './CabecalhoTela.css'

interface Props {
  icone: IconType
  cor: string
  titulo: string
}

/** Voltar (fora das telas de aba; no iPhone não há botão do sistema), ícone na cor da área e título. */
export default function CabecalhoTela({ icone: Icone, cor, titulo }: Props) {
  const { pathname } = useLocation()
  return (
    <header className="cabecalho-tela">
      {telaAnterior(pathname) && <BotaoVoltar />}
      <span className="cabecalho-tela-icone" style={{ background: comAlpha(cor, 14), color: cor }}>
        <Icone size={20} />
      </span>
      <h1>{titulo}</h1>
    </header>
  )
}
