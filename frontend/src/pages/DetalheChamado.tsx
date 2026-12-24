import { Fragment, useEffect, useRef, useState, type ChangeEvent } from 'react'
import BotaoVoltar from '../components/BotaoVoltar'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { LuCamera, LuDownload, LuFileText, LuFileType, LuImage, LuMessageCircle, LuMinus, LuPaperclip, LuWrench, LuX } from 'react-icons/lu'
import { prepararFotoDaCamera } from '../utils/carimbo'
import { comprimirImagem } from '../utils/imagem'
import EstadoVazio from '../components/EstadoVazio'
import EstadoErro from '../components/EstadoErro'
import ModalConfirmarExclusao from '../components/ModalConfirmarExclusao'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import {
  ApiError,
  criarMensagemTicket,
  detalheTicket,
  enviarAnexoTicket,
  excluirMensagemTicket,
  listarMensagensTicket,
  listarOrdensServico,
  type OperacaoDto,
  type TicketDto,
} from '../api/client'
import { rotuloDia } from '../utils/formatacao'
import { caminhoOs } from '../utils/minhasOs'
import { usePermissao } from '../auth/usePermissao'
import { useSessao } from '../auth/useSessao'
import { ehImagem, ehVideo } from '../utils/anexos'
import { EVENTO_FILA, ehFalhaDeRede, enfileirarAnexo, type DetalheEventoFila } from '../utils/filaAnexos'
import './DetalheChamado.css'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'

const INTERVALO_ATUALIZACAO_MS = 10_000
// Situação do chamado (aberto/fechado) muda pouco: lida a cada 6 rodadas.
const RODADAS_DO_CHAMADO = 6

interface Mensagem {
  opPk: number
  texto: string | null
  arquivo: string | null
  dataCriacao: string | null
  autor: string | null
  login: string | null
  /** Mensagem ou anexo (op_type 0); etapa da OS não se exclui. */
  excluivel: boolean
}

function ehPdf(nome: string | null): boolean {
  return !!nome && nome.toLowerCase().endsWith('.pdf')
}

function converterOperacao(dto: OperacaoDto): Mensagem | null {
  if (dto.op_pk == null) return null
  return {
    opPk: dto.op_pk,
    texto: dto.op_desc?.trim() || null,
    arquivo: dto.op_file?.trim() || null,
    dataCriacao: dto.op_date_create ?? null,
    autor: dto.op_client ? 'Cliente' : dto.user_name?.trim() || dto.user_username?.trim() || null,
    login: dto.op_client ? null : (dto.user_username?.trim().toLowerCase() ?? null),
    excluivel: dto.op_type === 0,
  }
}

/** Chamado: histórico (mensagens e eventos da OS) e envio de mensagem e anexo. */
function DetalheChamadoConteudo() {
  const { ticketPk } = useParams<{ ticketPk: string }>()
  const pk = Number(ticketPk)
  const location = useLocation()
  const { toast } = useToast()
  const { tecnico } = useSessao()
  const { pode } = usePermissao()
  const [params] = useSearchParams()
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [menuAnexoAberto, setMenuAnexoAberto] = useState(false)
  useFecharComVoltar(menuAnexoAberto, () => setMenuAnexoAberto(false))
  const inputFotoRef = useRef<HTMLInputElement>(null)
  const inputGaleriaRef = useRef<HTMLInputElement>(null)
  const inputArquivoRef = useRef<HTMLInputElement>(null)

  const estadoNavegacao = location.state as { chamado?: TicketDto } | null
  const [ticket, setTicket] = useState<TicketDto | null>(estadoNavegacao?.chamado ?? null)
  const fechado = !!ticket?.ticket_date_close
  const [falhaTicket, setFalhaTicket] = useState(false)
  const rodadaRef = useRef(0)

  const [temOs, setTemOs] = useState(false)
  // OS do carimbo da foto: a de ?os= ou a única do chamado.
  const [numeroOs, setNumeroOs] = useState<string | number | null>(null)
  const [mensagens, setMensagens] = useState<Mensagem[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [imagemAberta, setImagemAberta] = useState<string | null>(null)
  useFecharComVoltar(imagemAberta !== null, () => setImagemAberta(null))
  const [excluindo, setExcluindo] = useState<Mensagem | null>(null)
  const [apagando, setApagando] = useState(false)
  // Anexo que o navegador não mostra vira link.
  const [semVisualizacao, setSemVisualizacao] = useState<Set<string>>(() => new Set())

  function marcarSemVisualizacao(arquivo: string) {
    setSemVisualizacao((atual) => new Set(atual).add(arquivo))
  }

  const fimDaListaRef = useRef<HTMLDivElement>(null)
  const qtdMensagensRef = useRef(0)

  useEffect(() => {
    if (!Number.isFinite(pk)) return
    carregarTicket()
    listarOrdensServico({ ticketPk: pk, minhas: false, abertas: false, limit: 50 })
      .then(({ results }) => {
        setTemOs(results.length > 0)
        const os = results.find((o) => o.op_pk === Number(params.get('os'))) ?? (results.length === 1 ? results[0] : null)
        setNumeroOs(os?.op_number || os?.op_pk || null)
      })
      .catch(() => {})
    carregar(true)
    let intervalo: ReturnType<typeof setInterval> | null =
      document.visibilityState === 'visible' ? setInterval(() => carregar(false), INTERVALO_ATUALIZACAO_MS) : null

    function aoMudarVisibilidade() {
      if (document.visibilityState === 'visible') {
        if (intervalo == null) {
          carregarTicket()
          carregar(false)
          intervalo = setInterval(() => carregar(false), INTERVALO_ATUALIZACAO_MS)
        }
      } else if (intervalo != null) {
        clearInterval(intervalo)
        intervalo = null
      }
    }

    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    return () => {
      if (intervalo != null) clearInterval(intervalo)
      document.removeEventListener('visibilitychange', aoMudarVisibilidade)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pk])

  function carregarTicket() {
    detalheTicket(pk)
      .then((resposta) => {
        setTicket(resposta.ticket)
        setFalhaTicket(false)
      })
      .catch(() => setFalhaTicket(true))
  }

  async function carregar(mostrarCarregando: boolean) {
    if (mostrarCarregando) setCarregando(true)
    else if (++rodadaRef.current % RODADAS_DO_CHAMADO === 0) carregarTicket()
    try {
      const resposta = await listarMensagensTicket(pk)
      const dados = resposta.results
        .map(converterOperacao)
        .filter((m): m is Mensagem => m != null)
        .sort((a, b) => (a.dataCriacao ?? '').localeCompare(b.dataCriacao ?? ''))
      const chegouMensagemNova = dados.length > qtdMensagensRef.current
      qtdMensagensRef.current = dados.length
      setMensagens(dados)
      setErro(null)
      if (mostrarCarregando || chegouMensagemNova) {
        setTimeout(() => fimDaListaRef.current?.scrollIntoView({ block: 'end' }), 0)
      }
    } catch {
      if (mostrarCarregando) setErro('Não foi possível carregar o histórico deste chamado.')
    } finally {
      if (mostrarCarregando) setCarregando(false)
    }
  }

  // Anexo deste chamado saiu da fila: aparece na conversa.
  useEffect(() => {
    const aoMudarFila = (evento: Event) => {
      const { ticketPk: doChamado, resultado } = (evento as CustomEvent<DetalheEventoFila>).detail
      if (doChamado === pk && resultado === 'enviado') void carregar(false)
    }
    window.addEventListener(EVENTO_FILA, aoMudarFila)
    return () => window.removeEventListener(EVENTO_FILA, aoMudarFila)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pk])

  async function aoEnviarMensagem() {
    const valor = texto.trim()
    if (enviando || !valor) return
    setEnviando(true)
    try {
      await criarMensagemTicket(pk, valor)
      setTexto('')
      await carregar(false)
      setTimeout(() => fimDaListaRef.current?.scrollIntoView({ block: 'end' }), 0)
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível enviar a mensagem.')
    } finally {
      setEnviando(false)
    }
  }

  async function aoExcluir() {
    if (!excluindo || apagando) return
    setApagando(true)
    try {
      await excluirMensagemTicket(pk, excluindo.opPk)
      toast(excluindo.arquivo ? 'Anexo excluído.' : 'Mensagem excluída.', 'sucesso')
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível excluir. Verificar a conexão.')
    } finally {
      setExcluindo(null)
      setApagando(false)
      await carregar(false)
    }
  }

  async function aoSelecionarArquivo(evento: ChangeEvent<HTMLInputElement>) {
    const original = evento.target.files?.[0]
    const daCamera = evento.target === inputFotoRef.current
    evento.target.value = ''
    setMenuAnexoAberto(false)
    if (!original || enviando) return
    setEnviando(true)
    // Câmera: carimbo de OS, data, hora e GPS. Galeria e arquivo: só a redução (utils/imagem.ts).
    const carimbada = daCamera ? await prepararFotoDaCamera(original, numeroOs) : null
    const arquivo = carimbada ?? (await comprimirImagem(original))
    try {
      await enviarAnexoTicket(pk, arquivo)
      toast('Anexo enviado.', 'sucesso')
      await carregar(false)
      setTimeout(() => fimDaListaRef.current?.scrollIntoView({ block: 'end' }), 0)
    } catch (excecao) {
      if (ehFalhaDeRede(excecao)) {
        try {
          await enfileirarAnexo(pk, arquivo)
          toast('Sem conexão: o anexo ficou na fila e será enviado quando a conexão voltar.', 'info')
        } catch {
          toast('Sem conexão e não foi possível guardar o anexo. Tente novamente.')
        }
        return
      }
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível enviar o anexo.')
    } finally {
      setEnviando(false)
    }
  }

  if (!Number.isFinite(pk)) {
    return <p className="detalhe-chamado-status">Chamado não encontrado.</p>
  }

  return (
    <div className="detalhe-chamado-tela tela-entrada">
      <header className="detalhe-chamado-cabecalho">
        <BotaoVoltar />
        {ticket && (
          <div className="detalhe-chamado-resumo">
            <div className="detalhe-chamado-resumo-topo">
              <span className="detalhe-chamado-assunto">{ticket.ticket_title ?? `Chamado #${pk}`}</span>
              <span className={`ticket-status-badge ${fechado ? 'badge-fechado' : 'badge-aberto'}`}>
                {fechado ? 'Fechado' : 'Aberto'}
              </span>
            </div>
            {ticket.ticket_protocol && <p className="detalhe-chamado-linha-resumo">Protocolo: {ticket.ticket_protocol}</p>}
            {/* Categoria igual ao título não se repete. */}
            {ticket.category_name?.trim().toLowerCase() !== (ticket.ticket_title?.trim().toLowerCase() ?? '') && (
              <p className="detalhe-chamado-linha-resumo">{ticket.category_name ?? 'Categoria não informada'}</p>
            )}
          </div>
        )}
        {temOs && (
          <Link to={caminhoOs(pk, Number(params.get('os')) || null)} className="botao botao-secundario botao-pequeno detalhe-chamado-os" viewTransition>
            <LuWrench size={16} /> Abrir a OS
          </Link>
        )}
      </header>

      <div className="detalhe-chamado-chat" role="log" aria-live="polite" aria-relevant="additions">
        {carregando &&
          [0, 1, 2].map((indice) => (
            <div key={indice} className="balao-linha linha-equipe">
              <div className="balao balao-equipe">
                <Skeleton width={indice === 1 ? 160 : 120} height={13} />
              </div>
            </div>
          ))}

        {!carregando && erro && (
          <EstadoErro mensagem={erro} onTentarDeNovo={() => carregar(true)} />
        )}

        {!carregando && !erro && mensagens.length === 0 && (
          <EstadoVazio icone={LuMessageCircle} titulo="Nenhum registro ainda" subtitulo="O histórico deste chamado aparece aqui." />
        )}

        {!carregando &&
          !erro &&
          mensagens.map((op, indice) => {
            const dia = rotuloDia(op.dataCriacao)
            const minha = !!op.login && op.login === tecnico?.username.trim().toLowerCase()
            return (
            <Fragment key={op.opPk}>
            {dia && dia !== rotuloDia(mensagens[indice - 1]?.dataCriacao) && <p className="chamado-dia">{dia}</p>}
            <div className={`balao-linha ${minha ? 'linha-minha' : 'linha-equipe'}`}>
              <div className={`balao balao-equipe ${minha ? 'balao-minha' : ''}`}>
                {!minha && op.autor && <strong className="balao-autor">{op.autor}</strong>}
                {op.texto && <p className="balao-texto">{op.texto}</p>}

                {op.arquivo && ehImagem(op.arquivo) && !semVisualizacao.has(op.arquivo) && (
                  <button
                    type="button"
                    className="balao-anexo-imagem-botao"
                    onClick={() => setImagemAberta(op.arquivo)}
                  >
                    <img
                      src={`/api/suporte/tickets/${pk}/anexos/${encodeURIComponent(op.arquivo)}`}
                      alt="Anexo"
                      className="balao-anexo-imagem"
                      onError={() => op.arquivo && marcarSemVisualizacao(op.arquivo)}
                    />
                  </button>
                )}
                {op.arquivo && ehVideo(op.arquivo) && !semVisualizacao.has(op.arquivo) && (
                  <video
                    src={`/api/suporte/tickets/${pk}/anexos/${encodeURIComponent(op.arquivo)}`}
                    controls
                    className="balao-anexo-imagem"
                    onError={() => op.arquivo && marcarSemVisualizacao(op.arquivo)}
                  />
                )}
                {op.arquivo && ((!ehImagem(op.arquivo) && !ehVideo(op.arquivo)) || semVisualizacao.has(op.arquivo)) && (
                  <a
                    href={`/api/suporte/tickets/${pk}/anexos/${encodeURIComponent(op.arquivo)}`}
                    target="_blank"
                    rel="noreferrer"
                    download={semVisualizacao.has(op.arquivo) ? op.arquivo : undefined}
                    className={`balao-anexo-documento ${ehPdf(op.arquivo) ? 'balao-anexo-pdf' : ''}`}
                  >
                    <span className="balao-anexo-documento-icone">
                      {ehPdf(op.arquivo) ? <LuFileType size={20} /> : <LuPaperclip size={20} />}
                    </span>
                    <span className="balao-anexo-documento-nome">{op.arquivo}</span>
                  </a>
                )}

                <span className="balao-data">{op.dataCriacao?.slice(11, 16)}</span>
                {ticket && !fechado && op.excluivel && (minha || tecnico?.admin) && pode('chamado_excluir') && (
                  <button
                    type="button"
                    className="botao-excluir-canto"
                    aria-label={op.arquivo ? 'Excluir anexo' : 'Excluir mensagem'}
                    onClick={() => setExcluindo(op)}
                  >
                    <LuMinus size={18} strokeWidth={3} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            </Fragment>
            )
          })}
        <div ref={fimDaListaRef} />
      </div>

      {!ticket && falhaTicket && (
        <div className="detalhe-chamado-envio detalhe-chamado-aviso" role="alert">
          <span>Não foi possível carregar o chamado. Verificar a conexão para enviar mensagem.</span>
          <button type="button" className="botao botao-secundario botao-pequeno" onClick={carregarTicket}>
            Repetir
          </button>
        </div>
      )}

      {fechado && <p className="detalhe-chamado-envio detalhe-chamado-aviso">Chamado fechado: não recebe novas mensagens.</p>}

      {ticket && !fechado && (
        <form
          className="detalhe-chamado-envio"
          onSubmit={(e) => {
            e.preventDefault()
            aoEnviarMensagem()
          }}
        >
          <input ref={inputFotoRef} type="file" accept="image/*" capture="environment" hidden onChange={aoSelecionarArquivo} />
          <input ref={inputGaleriaRef} type="file" accept="image/*,video/*" hidden onChange={aoSelecionarArquivo} />
          <input ref={inputArquivoRef} type="file" hidden onChange={aoSelecionarArquivo} />
          <div className="detalhe-chamado-anexo-wrapper">
            <button
              type="button"
              className="detalhe-chamado-btn-anexar"
              disabled={enviando}
              aria-label="Anexar"
              aria-expanded={menuAnexoAberto}
              onClick={() => setMenuAnexoAberto((v) => !v)}
            >
              <LuPaperclip size={20} />
            </button>
            {menuAnexoAberto && (
              <>
                <div className="detalhe-chamado-menu-fundo" onClick={() => setMenuAnexoAberto(false)} />
                <div className="detalhe-chamado-menu-anexo">
                  <button type="button" onClick={() => inputFotoRef.current?.click()}>
                    <LuCamera size={20} /> Tirar foto
                  </button>
                  <button type="button" onClick={() => inputGaleriaRef.current?.click()}>
                    <LuImage size={20} /> Galeria
                  </button>
                  <button type="button" onClick={() => inputArquivoRef.current?.click()}>
                    <LuFileText size={20} /> Arquivo
                  </button>
                </div>
              </>
            )}
          </div>
          <input
            type="text"
            className="detalhe-chamado-input-mensagem"
            placeholder="Escreva uma mensagem"
            aria-label="Mensagem"
            enterKeyHint="send"
            autoCapitalize="sentences"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            disabled={enviando}
          />
          <button
            type="submit"
            className="detalhe-chamado-btn-enviar"
            disabled={enviando || !texto.trim()}
            aria-busy={enviando}
          >
            Enviar
          </button>
        </form>
      )}

      <ModalConfirmarExclusao
        aberto={excluindo !== null}
        anexo={!!excluindo?.arquivo}
        excluindo={apagando}
        onCancelar={() => !apagando && setExcluindo(null)}
        onConfirmar={() => void aoExcluir()}
      />

      {imagemAberta && (
        <div className="chamado-imagem-modal-fundo" onClick={() => setImagemAberta(null)}>
          <div className="chamado-imagem-modal-acoes">
            <a
              href={`/api/suporte/tickets/${pk}/anexos/${encodeURIComponent(imagemAberta)}`}
              download={imagemAberta}
              className="chamado-imagem-modal-botao"
              aria-label="Baixar imagem"
              onClick={(e) => e.stopPropagation()}
            >
              <LuDownload size={20} />
            </a>
            <button
              type="button"
              className="chamado-imagem-modal-botao"
              aria-label="Fechar"
              onClick={() => setImagemAberta(null)}
            >
              <LuX size={20} />
            </button>
          </div>
          <img
            src={`/api/suporte/tickets/${pk}/anexos/${encodeURIComponent(imagemAberta)}`}
            alt="Anexo em tela cheia"
            className="chamado-imagem-modal-imagem"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  )
}

/** key por chamado: trocar de chamado recomeça o estado. */
export default function DetalheChamado() {
  const { ticketPk } = useParams<{ ticketPk: string }>()
  return <DetalheChamadoConteudo key={ticketPk} />
}
