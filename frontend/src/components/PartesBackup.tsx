import type { FormEvent, ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { LuChevronRight } from 'react-icons/lu'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'

// Partes das janelas da tela Backup.

export function Linha({ Icone, nome, descricao, alerta, onAbrir }: { Icone: IconType; nome: string; descricao: string; alerta?: boolean; onAbrir: () => void }) {
  return (
    <li>
      <button type="button" className="backup-linha" onClick={onAbrir}>
        <Icone size={22} aria-hidden="true" />
        <span>
          <strong>{nome}</strong>
          <small data-alerta={alerta}>{descricao}</small>
        </span>
        <LuChevronRight size={20} aria-hidden="true" />
      </button>
    </li>
  )
}

export function Folha({ titulo, ocupado, onFechar, onEnviar, children }: {
  titulo: string
  ocupado: boolean
  onFechar: () => void
  onEnviar: () => void
  children: ReactNode
}) {
  // Com a operação em andamento, tocar fora não fecha.
  const fechar = () => {
    if (!ocupado) onFechar()
  }
  useFecharComVoltar(true, onFechar)
  return (
    <div className="backup-folha-fundo folha-fundo" onClick={fechar}>
      <form
        className="backup-folha folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-folha-titulo"
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (!ocupado) onEnviar()
        }}
      >
        <h2 id="backup-folha-titulo">{titulo}</h2>
        {children}
      </form>
    </div>
  )
}

export function CampoSenha({ id, rotulo, ajuda, valor, onMudar, atual }: {
  id: string
  rotulo: string
  ajuda?: string
  valor: string
  onMudar: (v: string) => void
  /** Senha do Controllr: o navegador pode preencher. */
  atual?: boolean
}) {
  return (
    <div className="backup-campo">
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        name={id}
        className="campo"
        type="password"
        autoComplete={atual ? 'current-password' : 'new-password'}
        aria-describedby={ajuda ? `${id}-ajuda` : undefined}
        value={valor}
        onChange={(e) => onMudar(e.target.value)}
      />
      {ajuda && (
        <small id={`${id}-ajuda`}>{ajuda}</small>
      )}
    </div>
  )
}

export function Acoes({ ocupado, rotulo, rotuloOcupado, perigo, desabilitado, voltar = 'Cancelar', onFechar }: {
  ocupado: boolean
  desabilitado?: boolean
  voltar?: string
  rotulo: string
  rotuloOcupado: string
  perigo?: boolean
  onFechar: () => void
}) {
  return (
    <div className="backup-folha-acoes">
      <button type="button" className="botao botao-secundario" disabled={ocupado} onClick={onFechar}>
        {voltar}
      </button>
      <button type="submit" className={`botao ${perigo ? 'botao-perigo' : 'botao-primario'}`} disabled={ocupado || desabilitado} aria-busy={ocupado}>
        {ocupado ? rotuloOcupado : rotulo}
      </button>
    </div>
  )
}

export const Erro = ({ texto }: { texto: string | null }) =>
  texto ? (
    <p className="backup-folha-erro" role="alert">
      {texto}
    </p>
  ) : null
