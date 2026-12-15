import type { ReactNode } from 'react'
import { LuCheck } from 'react-icons/lu'
import { useFecharComVoltar } from '../../hooks/useFecharComVoltar'
import './FolhaFiltro.css'

export interface OpcaoFiltro<T> {
  chave: T
  rotulo: string
  quantidade?: number
  // Ícone ou bolinha de cor à esquerda.
  marca?: ReactNode
  classe?: string
}

/** Escolha de um filtro em folha de baixo (Motivo, CTO); null = todos. */
export default function FolhaFiltro<T extends string | number>({
  titulo,
  subtitulo,
  rotuloTodos,
  total,
  opcoes,
  ativa,
  onEscolher,
  onFechar,
}: {
  titulo: string
  subtitulo?: string
  rotuloTodos: string
  total: number
  opcoes: OpcaoFiltro<T>[]
  ativa: T | null
  onEscolher: (chave: T | null) => void
  onFechar: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const escolher = (chave: T | null) => {
    onEscolher(chave)
    onFechar()
  }
  const linha = (chave: T | null, rotulo: string, quantidade?: number, marca?: ReactNode, classe?: string) => (
    <li key={String(chave)}>
      <button type="button" className={classe} aria-pressed={ativa === chave} onClick={() => escolher(chave)}>
        {marca}
        <span>{rotulo}</span>
        {quantidade != null && <b>{quantidade}</b>}
        {ativa === chave && <LuCheck size={20} className="folha-filtro-marcado" aria-hidden="true" />}
      </button>
    </li>
  )
  return (
    <div className="folha-fundo" onClick={onFechar}>
      <div className="folha folha-filtro" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <h2>{titulo}</h2>
        {subtitulo && <p>{subtitulo}</p>}
        <ul>
          {linha(null, rotuloTodos, total)}
          {opcoes.map((o) => linha(o.chave, o.rotulo, o.quantidade, o.marca, o.classe))}
        </ul>
      </div>
    </div>
  )
}
