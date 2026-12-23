import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  LuChevronRight,
  LuDownload,
  LuEllipsisVertical,
  LuFile,
  LuFolder,
  LuFolderOpen,
  LuFolderPlus,
  LuHardDriveDownload,
  LuSearch,
  LuSearchX,
  LuUpload,
  LuX,
} from 'react-icons/lu'
import {
  ApiError,
  criarPastaFirmware,
  enviarFirmware,
  excluirFirmware,
  linkBaixarFirmware,
  listarFirmwares,
  renomearFirmware,
  type FirmwaresResponse,
} from '../api/client'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoErro from '../components/EstadoErro'
import EstadoVazio from '../components/EstadoVazio'
import PullToRefresh from '../components/PullToRefresh'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { CORES } from '../utils/cores'
import { buscarFirmwares, existePasta, formatarTamanho, itensDaPasta, nomeValido, paiDe, type ItemPasta } from '../utils/firmwares'
import './Firmwares.css'

type Folha = { tipo: 'pasta' } | { tipo: 'item'; item: ItemPasta }

interface Envio {
  nome: string
  fracao: number
}

function mensagem(ex: unknown, padrao: string): string {
  return ex instanceof ApiError ? ex.message : padrao
}

function dataCurta(segundos?: number): string {
  return segundos ? new Date(segundos * 1000).toLocaleDateString('pt-BR') : ''
}

/** Firmwares por fabricante/modelo. Enviar e excluir dependem da permissão. */
export default function Firmwares() {
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const pasta = params.get('pasta') ?? ''
  const [dados, setDados] = useState<FirmwaresResponse | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [folha, setFolha] = useState<Folha | null>(null)
  const [envio, setEnvio] = useState<Envio | null>(null)
  const cancelarEnvio = useRef<AbortController | null>(null)
  const seletor = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    try {
      setDados(await listarFirmwares())
      setErro(null)
    } catch (ex) {
      setErro(mensagem(ex, 'Não foi possível carregar os firmwares.'))
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  // Pasta renomeada/excluída por outra pessoa: volta à raiz.
  const pastaAtual = dados && !existePasta(dados.itens, pasta) ? '' : pasta
  const buscando = busca.trim().length > 0
  const lista = useMemo(() => {
    if (!dados) return []
    return buscando ? buscarFirmwares(dados.itens, busca) : itensDaPasta(dados.itens, pastaAtual)
  }, [dados, busca, buscando, pastaAtual])

  function abrirPasta(caminho: string) {
    setParams(caminho ? { pasta: caminho } : {})
  }

  async function enviar(arquivos: FileList | null) {
    if (!arquivos?.length || !dados) return
    const limite = dados.max_mb * 1024 * 1024
    let enviados = 0
    for (const arquivo of Array.from(arquivos)) {
      if (!nomeValido(arquivo.name)) {
        toast(`Nome inválido: ${arquivo.name}. Renomeie o arquivo e envie novamente.`, 'erro')
        continue
      }
      if (arquivo.size > limite) {
        toast(`${arquivo.name} passa de ${dados.max_mb} MB.`, 'erro')
        continue
      }
      const controle = new AbortController()
      cancelarEnvio.current = controle
      setEnvio({ nome: arquivo.name, fracao: 0 })
      try {
        await enviarFirmware(pastaAtual, arquivo, (fracao) => setEnvio({ nome: arquivo.name, fracao }), controle.signal)
        enviados++
      } catch (ex) {
        if (ex instanceof DOMException && ex.name === 'AbortError') break
        toast(`${arquivo.name}: ${mensagem(ex, 'falha no envio.')}`, 'erro')
      }
    }
    cancelarEnvio.current = null
    setEnvio(null)
    if (seletor.current) seletor.current.value = ''
    if (enviados > 0) toast(enviados === 1 ? 'Firmware enviado.' : `${enviados} firmwares enviados.`, 'sucesso')
    await carregar()
  }

  const podeEnviar = dados?.pode_enviar === true
  const podeExcluir = dados?.pode_excluir === true

  return (
    <PullToRefresh aoAtualizar={carregar}>
      <div className="firmwares-tela tela-entrada">
        <CabecalhoTela icone={LuHardDriveDownload} cor={CORES.ferramentas} titulo="Firmwares" />

        <div className="firmwares-busca">
          <LuSearch size={20} aria-hidden="true" />
          <input
            className="campo"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Fabricante, modelo ou versão"
            aria-label="Buscar firmware por fabricante, modelo ou versão"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </div>

        {!buscando && pastaAtual && <Trilha pasta={pastaAtual} onAbrir={abrirPasta} />}

        {podeEnviar && !buscando && (
          <div className="acoes-cartao firmwares-acoes">
            <button type="button" className="botao botao-primario" disabled={envio !== null} onClick={() => seletor.current?.click()}>
              <LuUpload size={20} aria-hidden="true" />
              Enviar arquivo
            </button>
            <button type="button" className="botao botao-secundario" disabled={envio !== null} onClick={() => setFolha({ tipo: 'pasta' })}>
              <LuFolderPlus size={20} aria-hidden="true" />
              Nova pasta
            </button>
            <input ref={seletor} type="file" multiple hidden onChange={(e) => void enviar(e.target.files)} />
          </div>
        )}

        {envio && (
          <div className="firmwares-envio" role="status">
            <div className="firmwares-envio-topo">
              <span className="firmwares-envio-nome">{envio.nome}</span>
              <span className="firmwares-envio-pct">{Math.round(envio.fracao * 100)}%</span>
              <button type="button" className="botao-icone" aria-label="Cancelar envio" onClick={() => cancelarEnvio.current?.abort()}>
                <LuX size={20} />
              </button>
            </div>
            <div className="firmwares-envio-barra" aria-hidden="true">
              <span style={{ transform: `scaleX(${envio.fracao})` }} />
            </div>
            <p className="firmwares-envio-aviso">Mantenha esta tela aberta até o envio terminar.</p>
          </div>
        )}

        {erro && !dados ? (
          <EstadoErro mensagem={erro} onTentarDeNovo={() => void carregar()} />
        ) : !dados ? (
          <div className="firmwares-carregando" aria-busy="true">
            <Skeleton height={64} />
            <Skeleton height={64} />
            <Skeleton height={64} />
          </div>
        ) : lista.length === 0 ? (
          buscando ? (
            <EstadoVazio icone={LuSearchX} titulo="Nenhum firmware encontrado" subtitulo="Busque pelo fabricante, pelo modelo ou pela versão." acao={{ rotulo: 'Limpar busca', onClick: () => setBusca('') }} />
          ) : pastaAtual ? (
            <EstadoVazio icone={LuFolderOpen} titulo="Pasta vazia" subtitulo={podeEnviar ? 'Envie o firmware deste modelo.' : undefined} acao={{ rotulo: 'Voltar', onClick: () => abrirPasta(paiDe(pastaAtual)) }} />
          ) : (
            <EstadoVazio
              icone={LuHardDriveDownload}
              titulo="Nenhum firmware disponível"
              subtitulo={podeEnviar ? 'Crie uma pasta por fabricante e envie os arquivos.' : 'Os firmwares aparecem aqui quando o administrador enviar.'}
            />
          )
        ) : (
          <>
            {buscando && <p className="firmwares-total">{lista.length === 1 ? '1 firmware' : `${lista.length} firmwares`}</p>}
            <ul className="firmwares-lista">
              {lista.map((item) => (
                <li key={item.caminho}>
                  <Linha item={item} mostrarCaminho={buscando} onAbrir={abrirPasta} />
                  {(podeEnviar || podeExcluir) && (
                    <button type="button" className="botao-icone firmwares-mais" aria-label={`Opções de ${item.nome}`} onClick={() => setFolha({ tipo: 'item', item })}>
                      <LuEllipsisVertical size={20} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {folha?.tipo === 'pasta' && (
        <FolhaNome
          titulo="Nova pasta"
          sub={pastaAtual ? `Dentro de ${pastaAtual}` : 'Uma pasta por fabricante; dentro dela, uma por modelo.'}
          inicial=""
          rotuloSalvar="Criar pasta"
          onFechar={() => setFolha(null)}
          onSalvar={async (nome) => {
            await criarPastaFirmware(pastaAtual, nome)
            setFolha(null)
            toast(`Pasta ${nome} criada.`, 'sucesso')
            await carregar()
          }}
        />
      )}
      {folha?.tipo === 'item' && (
        <FolhaItem
          item={folha.item}
          podeRenomear={podeEnviar}
          podeExcluir={podeExcluir}
          onFechar={() => setFolha(null)}
          onConcluir={async (texto) => {
            setFolha(null)
            toast(texto, 'sucesso')
            await carregar()
          }}
        />
      )}
    </PullToRefresh>
  )
}

function Trilha({ pasta, onAbrir }: { pasta: string; onAbrir: (caminho: string) => void }) {
  const partes = pasta.split('/')
  return (
    <nav className="firmwares-trilha" aria-label="Pasta atual">
      <button type="button" onClick={() => onAbrir('')}>
        Firmwares
      </button>
      {partes.map((nome, i) => {
        const caminho = partes.slice(0, i + 1).join('/')
        const atual = i === partes.length - 1
        return (
          <span key={caminho} className="firmwares-trilha-passo">
            <LuChevronRight size={16} aria-hidden="true" />
            <button type="button" aria-current={atual ? 'page' : undefined} disabled={atual} onClick={() => onAbrir(caminho)}>
              {nome}
            </button>
          </span>
        )
      })}
    </nav>
  )
}

function Linha({ item, mostrarCaminho, onAbrir }: { item: ItemPasta; mostrarCaminho: boolean; onAbrir: (caminho: string) => void }) {
  if (item.pasta) {
    return (
      <button type="button" className="firmwares-item" onClick={() => onAbrir(item.caminho)}>
        <span className="firmwares-item-icone firmwares-item-icone-pasta">
          <LuFolder size={22} />
        </span>
        <span className="firmwares-item-texto">
          <strong>{item.nome}</strong>
          <span>{item.qtd === 0 ? 'Vazia' : item.qtd === 1 ? '1 item' : `${item.qtd} itens`}</span>
        </span>
        <LuChevronRight size={20} className="firmwares-item-seta" aria-hidden="true" />
      </button>
    )
  }
  const detalhe = [formatarTamanho(item.tamanho ?? 0), dataCurta(item.modificado)].filter(Boolean).join(' · ')
  return (
    <a className="firmwares-item" href={linkBaixarFirmware(item.caminho)} download={item.nome} aria-label={`Baixar ${item.nome}`}>
      <span className="firmwares-item-icone">
        <LuFile size={22} />
      </span>
      <span className="firmwares-item-texto">
        <strong>{item.nome}</strong>
        {mostrarCaminho && item.pai && <span>{item.pai}</span>}
        <span>{detalhe}</span>
      </span>
      <LuDownload size={20} className="firmwares-item-seta firmwares-item-baixar" aria-hidden="true" />
    </a>
  )
}

function FolhaNome({
  titulo,
  sub,
  inicial,
  rotuloSalvar,
  onFechar,
  onSalvar,
}: {
  titulo: string
  sub: string
  inicial: string
  rotuloSalvar: string
  onFechar: () => void
  onSalvar: (nome: string) => Promise<void>
}) {
  useFecharComVoltar(true, onFechar)
  const [nome, setNome] = useState(inicial)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!nomeValido(nome)) {
      setErro('Informe um nome sem / \\ : * ? " < > | e sem ponto no início.')
      return
    }
    setOcupado(true)
    setErro(null)
    try {
      await onSalvar(nome.trim())
    } catch (ex) {
      setErro(mensagem(ex, 'Não foi possível salvar. Tente novamente.'))
      setOcupado(false)
    }
  }

  return (
    <div className="folha-fundo" onClick={onFechar}>
      <form className="folha firmwares-folha" role="dialog" aria-modal="true" aria-labelledby="firmwares-folha-titulo" onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <h2 id="firmwares-folha-titulo">{titulo}</h2>
        <p className="firmwares-folha-sub">{sub}</p>
        <label className="firmwares-folha-rotulo" htmlFor="firmwares-nome">
          Nome
        </label>
        <input
          id="firmwares-nome"
          className="campo"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={120}
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={erro ? true : undefined}
        />
        {erro && (
          <p className="firmwares-folha-erro" role="alert">
            {erro}
          </p>
        )}
        <div className="firmwares-folha-acoes">
          <button type="button" className="botao botao-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao-primario" disabled={ocupado} aria-busy={ocupado}>
            {rotuloSalvar}
          </button>
        </div>
      </form>
    </div>
  )
}

function FolhaItem({
  item,
  podeRenomear,
  podeExcluir,
  onFechar,
  onConcluir,
}: {
  item: ItemPasta
  podeRenomear: boolean
  podeExcluir: boolean
  onFechar: () => void
  onConcluir: (texto: string) => Promise<void>
}) {
  const [modo, setModo] = useState<'menu' | 'renomear' | 'excluir'>('menu')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const tipo = item.pasta ? 'pasta' : 'arquivo'
  // Renomear abre a própria folha, com o próprio voltar.
  useFecharComVoltar(modo !== 'renomear', onFechar)

  if (modo === 'renomear') {
    return (
      <FolhaNome
        titulo={item.pasta ? 'Renomear pasta' : 'Renomear arquivo'}
        sub={item.caminho}
        inicial={item.nome}
        rotuloSalvar="Renomear"
        onFechar={onFechar}
        onSalvar={async (nome) => {
          if (nome === item.nome) return onFechar()
          await renomearFirmware(item.caminho, nome)
          await onConcluir(`Renomeado para ${nome}.`)
        }}
      />
    )
  }

  async function excluir() {
    setOcupado(true)
    setErro(null)
    try {
      await excluirFirmware(item.caminho)
      await onConcluir(item.pasta ? 'Pasta excluída.' : 'Arquivo excluído.')
    } catch (ex) {
      setErro(mensagem(ex, 'Não foi possível excluir. Tente novamente.'))
      setOcupado(false)
    }
  }
  const pastaComItens = item.pasta && (item.qtd ?? 0) > 0
  return (
    <div className="folha-fundo" onClick={onFechar}>
      <div className="folha firmwares-folha" role="dialog" aria-modal="true" aria-labelledby="firmwares-item-titulo" onClick={(e) => e.stopPropagation()}>
        <h2 id="firmwares-item-titulo">{item.nome}</h2>
        <p className="firmwares-folha-sub">
          {item.pasta ? (item.qtd === 1 ? '1 item' : `${item.qtd ?? 0} itens`) : `${formatarTamanho(item.tamanho ?? 0)} · enviado em ${dataCurta(item.modificado)}`}
        </p>
        {modo === 'excluir' ? (
          <>
            <p className="firmwares-folha-texto">
              Excluir {item.pasta ? 'a pasta' : 'o arquivo'} <strong>{item.nome}</strong>? Os técnicos deixam de ver este {tipo}.
            </p>
            {erro && (
              <p className="firmwares-folha-erro" role="alert">
                {erro}
              </p>
            )}
            <div className="firmwares-folha-acoes">
              <button type="button" className="botao botao-secundario" onClick={() => setModo('menu')}>
                Cancelar
              </button>
              <button type="button" className="botao botao-perigo" disabled={ocupado} aria-busy={ocupado} onClick={() => void excluir()}>
                Excluir
              </button>
            </div>
          </>
        ) : (
          <>
            {podeExcluir && pastaComItens && <p className="firmwares-folha-texto">Para excluir a pasta, exclua antes os itens dela.</p>}
            <div className="firmwares-folha-acoes">
              {podeRenomear && (
                <button type="button" className="botao botao-secundario" onClick={() => setModo('renomear')}>
                  Renomear
                </button>
              )}
              {podeExcluir && (
                <button type="button" className="botao botao-perigo" disabled={pastaComItens} onClick={() => setModo('excluir')}>
                  Excluir
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
