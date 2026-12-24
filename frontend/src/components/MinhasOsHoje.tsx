import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FaWhatsapp } from 'react-icons/fa'
import { LuCloudOff, LuExternalLink, LuNavigation, LuPhone, LuRoute, LuWrench } from 'react-icons/lu'
import { buscarDetalheCliente, listarTodasOrdensServico, type EnderecoDto, type OrdemServicoDto } from '../api/client'
import {
  caminhoOs,
  enderecoCurto,
  horarioOs,
  linkRota,
  osDoDia,
  osFuturas,
  quandoOsFutura,
  telefonesDoCliente,
  tempoAtraso,
  type OsDoDia,
} from '../utils/minhasOs'
import { escolherEndereco } from '../utils/dadosDaOs'
import { guardarOsDoDia } from '../utils/copiaOs'
import { linkLigar, linkWhatsapp } from '../utils/formatacao'
import Skeleton from './Skeleton'
import './MinhasOsHoje.css'

function tituloOs(os: OrdemServicoDto): string {
  return os.task_name ?? (os.op_desc?.trim() || `OS do chamado #${os.ticket_pk ?? '-'}`)
}

/** Minhas OS de hoje: a próxima em destaque e as demais em linhas. */
export interface ResumoDoDia {
  total: number
  atrasadas: number
  /** Agendadas para os próximos dias (atalho "Próximas OS" do Início). */
  proximas: number
}

export default function MinhasOsHoje({
  concluidas = 0,
  usuario,
  onResumo,
}: {
  /** Concluídas hoje: muda o texto de quando não resta nenhuma. */
  concluidas?: number
  /** Técnico da sessão: as OS dele ficam no aparelho para abrir sem internet. */
  usuario?: string
  onResumo?: (resumo: ResumoDoDia | null) => void
}) {
  const navigate = useNavigate()
  const [itens, setItens] = useState<OsDoDia[] | null>(null)
  // Sem OS hoje: a próxima agendada para os dias seguintes (mesma lista).
  const [futura, setFutura] = useState<OrdemServicoDto | null>(null)
  const [erro, setErro] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [enderecoPresumido, setEnderecoPresumido] = useState(false)
  // Endereço e telefone só da próxima OS.
  const [endereco, setEndereco] = useState<EnderecoDto | null>(null)
  const [telefones, setTelefones] = useState<string[]>([])

  useEffect(() => {
    let cancelado = false
    listarTodasOrdensServico({ minhas: true, abertas: true })
      .then((ordens) => {
        if (cancelado) return
        void guardarOsDoDia(ordens, usuario)
        const lista = osDoDia(ordens)
        const futuras = osFuturas(ordens)
        setItens(lista)
        setFutura(futuras[0] ?? null)
        onResumo?.({
          total: lista.length,
          atrasadas: lista.filter((item) => item.atrasada).length,
          proximas: futuras.length,
        })
        const proxima = lista[0]?.os
        if (!proxima?.client_pk) return
        buscarDetalheCliente(proxima.client_pk)
          .then((detalhe) => {
            if (cancelado) return
            const escolha = escolherEndereco(proxima, detalhe.enderecos)
            setEndereco(escolha.endereco)
            setEnderecoPresumido(escolha.presumido)
            setTelefones(telefonesDoCliente(detalhe.telefones ?? [], detalhe.cliente.client_phones))
          })
          .catch(() => {})
      })
      .catch(() => {
        if (cancelado) return
        setErro(true)
        onResumo?.(null)
      })
    return () => {
      cancelado = true
    }
    // Carrega ao abrir a tela inicial; onResumo só repassa o resultado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tentativa])

  function abrir(os: OrdemServicoDto) {
    if (os.ticket_pk) navigate(caminhoOs(os.ticket_pk, os.op_pk), { state: { os }, viewTransition: true })
  }

  if (erro) {
    return (
      <section className="minhas-os">
        <h2 className="minhas-os-titulo">Minhas OS de hoje</h2>
        <div className="minhas-os-vazio" role="alert">
          <LuCloudOff size={20} aria-hidden="true" />
          <span className="minhas-os-vazio-texto">Não foi possível consultar as OS.</span>
          <button
            type="button"
            className="minhas-os-vazio-link acao-registro"
            onClick={() => {
              setErro(false)
              setTentativa((n) => n + 1)
            }}
          >
            Repetir
          </button>
        </div>
      </section>
    )
  }

  if (itens === null) {
    return (
      <section className="minhas-os">
        <h2 className="minhas-os-titulo">Minhas OS de hoje</h2>
        <div className="minhas-os-proxima">
          <Skeleton width="40%" height={13} />
          <Skeleton width="70%" height={16} />
          <Skeleton width="55%" height={12} />
        </div>
      </section>
    )
  }

  const [proxima, ...demais] = itens
  const rota = proxima ? linkRota(endereco, proxima.os) : null
  // Ligar: o primeiro número; WhatsApp: o primeiro que for celular.
  const telefone = telefones[0] ?? null
  const whatsapp = telefones.map(linkWhatsapp).find(Boolean) ?? null

  return (
    <section className="minhas-os">
      <h2 className="minhas-os-titulo">
        Minhas OS de hoje
        {itens.length > 0 && <span className="minhas-os-contagem">{itens.length}</span>}
      </h2>

      {!proxima && (
        <div className="minhas-os-vazio">
          <LuWrench size={20} />
          <span className="minhas-os-vazio-texto">
            {concluidas > 0 ? 'Nenhuma OS pendente hoje.' : 'Nenhuma OS hoje.'}
            {futura?.op_date_sched && (
              <small>
                Próxima: {quandoOsFutura(futura.op_date_sched)}
                {futura.client_complete_name ? ` · ${futura.client_complete_name}` : ''}
              </small>
            )}
          </span>
          {futura ? (
            <button type="button" className="minhas-os-vazio-link acao-registro" onClick={() => abrir(futura)}>
              Abrir
            </button>
          ) : (
            <Link to="/suporte" className="minhas-os-vazio-link acao-registro" viewTransition>
              Ver todas as OS
            </Link>
          )}
        </div>
      )}

      {proxima && (
        <div className="minhas-os-proxima">
          <div className="minhas-os-proxima-topo">
            <span className="minhas-os-rotulo">Próxima</span>
            <span className="minhas-os-hora">{horarioOs(proxima)}</span>
            {proxima.atrasada && <span className="minhas-os-atrasada">Atrasada {tempoAtraso(proxima.os.op_date_sched!)}</span>}
          </div>
          <strong className="minhas-os-tipo">{tituloOs(proxima.os)}</strong>
          {proxima.os.client_complete_name && <span className="minhas-os-cliente">{proxima.os.client_complete_name}</span>}
          {enderecoCurto(endereco ?? proxima.os) && (
            <span className="minhas-os-endereco">{enderecoCurto(endereco ?? proxima.os)}</span>
          )}
          {enderecoPresumido && (
            <span className="minhas-os-presumido">A OS não informa o endereço. Verificar com o cliente antes de ir.</span>
          )}
          <div className="minhas-os-acoes">
            {rota && (
              <a href={rota} target="_blank" rel="noreferrer" className="minhas-os-acao acao-ir">
                <LuNavigation size={20} /> Rota
              </a>
            )}
            {telefone && (
              <a href={linkLigar(telefone) ?? `tel:${telefone}`} className="minhas-os-acao acao-contato">
                <LuPhone size={20} /> Ligar
              </a>
            )}
            {whatsapp && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className="minhas-os-acao minhas-os-acao-whatsapp acao-contato"
                aria-label="WhatsApp"
                title="WhatsApp"
              >
                <FaWhatsapp size={20} />
              </a>
            )}
            <button type="button" className="minhas-os-acao minhas-os-acao-principal" onClick={() => abrir(proxima.os)}>
              <LuExternalLink size={20} /> Abrir OS
            </button>
          </div>
        </div>
      )}

      {demais.length > 0 && (
        <ul className="minhas-os-lista">
          {demais.map((item) => (
            <li key={item.os.op_pk ?? item.os.op_os_pk}>
              <button type="button" onClick={() => abrir(item.os)}>
                <span className="minhas-os-hora">{horarioOs(item)}</span>
                <span className="minhas-os-linha">
                  <strong>{tituloOs(item.os)}</strong>
                  <span>{[item.os.client_complete_name, item.os.address_neighborhood].filter(Boolean).join(' · ')}</span>
                </span>
                {item.atrasada && <span className="minhas-os-atrasada">Atrasada {tempoAtraso(item.os.op_date_sched!)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {demais.length > 0 && (
        <Link to="/rota" className="botao botao-secundario botao-largo minhas-os-rota" viewTransition>
          <LuRoute size={18} /> Rota do dia
        </Link>
      )}
    </section>
  )
}
