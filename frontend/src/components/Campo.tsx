import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { IconType } from 'react-icons'
import { LuCamera, LuCircle, LuCircleAlert, LuCircleCheck, LuCircleHelp, LuLoaderCircle, LuMinus } from 'react-icons/lu'
import { ApiError } from '../api/client'
import { enviarFotoCampo, excluirFotoCampo, linkFoto, type FotoCampo } from '../api/campo'
import { useSessao } from '../auth/useSessao'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { prepararFotoDaCamera } from '../utils/carimbo'
import type { SituacaoFechamento } from '../utils/fechamentoOs'
import { comprimirImagem } from '../utils/imagem'
import { nomeExibicao } from '../utils/nomeTecnico'
import ModalConfirmarExclusao from './ModalConfirmarExclusao'
import { useToast } from './Toast/useToast'
import './Campo.css'

/** Mensagem do servidor ou o texto da tela. */
export const textoDoErro = (erro: unknown, padrao: string) => (erro instanceof ApiError ? erro.message : padrao)

export function Cartao({ titulo, extra, children }: { titulo?: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="campo-cartao">
      {titulo && (
        <div className="campo-cartao-topo">
          <h2>{titulo}</h2>
          {extra != null && <span>{extra}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Ícone, título, detalhe (aceita quebra de linha) e o que vai à direita. */
export function Item({ icone, titulo, detalhe, children }: { icone?: ReactNode; titulo: ReactNode; detalhe?: ReactNode; children?: ReactNode }) {
  return (
    <li className="campo-item">
      <ConteudoItem icone={icone} titulo={titulo} detalhe={detalhe} />
      {children}
    </li>
  )
}

export function ConteudoItem({ icone, titulo, detalhe }: { icone?: ReactNode; titulo: ReactNode; detalhe?: ReactNode }) {
  return (
    <>
      {icone}
      <span className="item-duas-linhas">
        <strong>{titulo}</strong>
        {detalhe && <small>{detalhe}</small>}
      </span>
    </>
  )
}

export function Aviso({ tipo, icone: Icone, titulo, children }: { tipo: 'erro' | 'atencao' | 'info'; icone: IconType; titulo: string; children?: ReactNode }) {
  return (
    <div className={`campo-aviso ${tipo}`} role="status">
      <Icone size={18} aria-hidden="true" />
      <div>
        <strong>{titulo}</strong>
        {children && <span>{children}</span>}
      </div>
    </div>
  )
}

const MARCAS: Record<SituacaoFechamento, [IconType, string]> = {
  ok: [LuCircleCheck, 'Certo'],
  atencao: [LuCircleAlert, 'Atenção'],
  pendente: [LuCircle, 'Pendente'],
  verificando: [LuLoaderCircle, 'Consultando'],
  falha: [LuCircleHelp, 'Sem consulta'],
}

export function Marca({ situacao }: { situacao: SituacaoFechamento | boolean }) {
  const chave = situacao === true ? 'ok' : situacao === false ? 'pendente' : situacao
  const [Icone, rotulo] = MARCAS[chave]
  return (
    <span className={`campo-marca ${chave}`}>
      <Icone size={22} aria-label={rotulo} />
    </span>
  )
}

/** Ícone do passo com a situação no canto. */
export function IconePasso({ icone: Icone, situacao }: { icone: IconType; situacao: SituacaoFechamento }) {
  const [Selo, rotulo] = MARCAS[situacao]
  return (
    <span className={`campo-passo ${situacao}`} role="img" aria-label={rotulo}>
      <Icone size={20} aria-hidden="true" />
      {situacao !== 'pendente' && <Selo size={16} className="campo-passo-selo" aria-hidden="true" />}
    </span>
  )
}

/** Bolinha na cor da fibra ou da situação. */
export const Ponto = ({ cor }: { cor: string }) => <i className="campo-ponto" style={{ background: cor }} aria-hidden="true" />

/** Linha inteira que marca e desmarca. */
export function LinhaMarcavel({
  marcado,
  titulo,
  detalhe,
  desabilitada,
  onAlternar,
  children,
}: {
  marcado: boolean
  titulo: string
  detalhe?: string
  desabilitada?: boolean
  onAlternar: () => void
  children?: ReactNode
}) {
  return (
    <li className="campo-item">
      <button type="button" className="campo-item-abrir" role="checkbox" aria-checked={marcado} disabled={desabilitada} onClick={onAlternar}>
        <ConteudoItem icone={<Marca situacao={marcado} />} titulo={titulo} detalhe={detalhe} />
      </button>
      {children}
    </li>
  )
}

/** Uma escolha entre botões. */
export function Opcoes<T extends string>({
  rotulo,
  opcoes,
  valor,
  onEscolher,
  desabilitado,
  semRotulo,
}: {
  rotulo: string
  opcoes: readonly T[]
  valor: string | null
  onEscolher: (opcao: T) => void
  desabilitado?: boolean
  // Título do cartão já diz: o rótulo fica só para o leitor de tela.
  semRotulo?: boolean
}) {
  return (
    <fieldset className="campo-opcoes" aria-label={semRotulo ? rotulo : undefined}>
      {!semRotulo && <legend>{rotulo}</legend>}
      <div>
        {opcoes.map((opcao) => (
          <button key={opcao} type="button" aria-pressed={opcao === valor} disabled={desabilitado} onClick={() => onEscolher(opcao)}>
            {opcao}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** Janela que sobe de baixo. Com `travada`, tocar fora não fecha. */
export function Folha({ titulo, travada, onFechar, children }: { titulo: string; travada?: boolean; onFechar: () => void; children: ReactNode }) {
  useFecharComVoltar(true, onFechar)
  return createPortal(
    <div className="folha-fundo" onClick={() => !travada && onFechar()}>
      <div className="folha" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="campo-formulario">
          <h2>{titulo}</h2>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Fotos de um item da rede: as que há e as casas que faltam. Câmera com carimbo. */
export function FotosCampo({
  alvo,
  nome = '',
  fotos,
  casas,
  livre,
  editar,
  onMudou,
}: {
  alvo: string
  nome?: string
  fotos: FotoCampo[]
  // Tipos pedidos; casa sem foto vira botão de câmera.
  casas: readonly string[]
  // Casa sempre aberta: rótulo e tipo gravado.
  livre?: { rotulo: string; tipo: string }
  editar: boolean
  onMudou: () => void
}) {
  const { toast } = useToast()
  const { tecnico } = useSessao()
  const camera = useRef<HTMLInputElement>(null)
  const tipo = useRef('')
  const [enviando, setEnviando] = useState<string | null>(null)
  const [excluindo, setExcluindo] = useState<{ foto: FotoCampo; apagando: boolean } | null>(null)
  const vazias = editar
    ? [...casas.filter((c) => !fotos.some((f) => f.tipo === c)).map((c) => ({ rotulo: c, tipo: c })), ...(livre ? [livre] : [])]
    : []

  async function enviar(original: File) {
    setEnviando(tipo.current)
    try {
      const arquivo = (await prepararFotoDaCamera(original)) ?? (await comprimirImagem(original))
      await enviarFotoCampo(alvo, tipo.current, arquivo, nome)
      onMudou()
    } catch (erro) {
      toast(textoDoErro(erro, 'Foto não enviada. Verificar a internet e tirar novamente.'))
    } finally {
      setEnviando(null)
    }
  }

  async function excluir() {
    if (!excluindo) return
    setExcluindo({ ...excluindo, apagando: true })
    try {
      await excluirFotoCampo(excluindo.foto.id)
      onMudou()
    } catch (erro) {
      toast(textoDoErro(erro, 'Não foi possível excluir a foto.'))
    } finally {
      setExcluindo(null)
    }
  }

  const minha = (foto: FotoCampo) => tecnico?.admin || [tecnico?.username, tecnico?.nome, nomeExibicao(tecnico)].includes(foto.tecnico)
  return (
    <>
      {fotos.length === 0 && vazias.length === 0 && <p className="campo-nota">Nenhuma foto.</p>}
      <ul className="campo-fotos">
        {fotos.map((foto) => (
          <li key={foto.id}>
            <a className="campo-foto" href={linkFoto(foto.id)} target="_blank" rel="noreferrer">
              <img src={linkFoto(foto.id)} alt={`${foto.tipo}, ${foto.tecnico}`} loading="lazy" />
            </a>
            {foto.tipo}
            {editar && minha(foto) && (
              <button type="button" className="botao-excluir-canto" aria-label={`Excluir foto ${foto.tipo}`} onClick={() => setExcluindo({ foto, apagando: false })}>
                <LuMinus size={18} strokeWidth={3} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
        {vazias.map((casa) => (
          <li key={casa.tipo}>
            <button
              type="button"
              className="campo-foto"
              aria-label={`Tirar foto: ${casa.rotulo}`}
              disabled={enviando !== null}
              onClick={() => {
                tipo.current = casa.tipo
                camera.current?.click()
              }}
            >
              <LuCamera size={24} aria-hidden="true" />
            </button>
            {enviando === casa.tipo ? 'Enviando…' : casa.rotulo}
          </li>
        ))}
      </ul>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const arquivo = e.target.files?.[0]
          e.target.value = ''
          if (arquivo) void enviar(arquivo)
        }}
      />
      <ModalConfirmarExclusao
        aberto={excluindo !== null}
        anexo
        excluindo={excluindo?.apagando ?? false}
        onCancelar={() => !excluindo?.apagando && setExcluindo(null)}
        onConfirmar={() => void excluir()}
      />
    </>
  )
}
