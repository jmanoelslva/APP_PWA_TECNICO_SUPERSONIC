import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LuCable, LuCopy, LuFileText, LuLocateFixed, LuMap, LuMapPin, LuPencil, LuPlus, LuUser, LuWifi } from 'react-icons/lu'
import {
  ApiError,
  atualizarTelefone,
  buscarCpe,
  buscarDetalheCliente,
  buscarOnu,
  buscarSessaoOnlineCpe,
  criarTelefone,
  type ContratoDto,
  type CpeComboDto,
  type CpeDto,
  type EnderecoDto,
  type OnuDto,
  type TelefoneDto,
} from '../api/client'
import AcoesContato from '../components/AcoesContato'
import LidoHa from '../components/LidoHa'
import SeloQuedas from '../components/SeloQuedas'
import SeloStatusCliente from '../components/SeloStatusCliente'
import { semDesativados, statusDoCliente } from '../utils/statusCliente'
import { registrarRecente } from '../utils/buscaUnica'
import ModalEditarEndereco, { type AbaEndereco } from '../components/ModalEditarEndereco'
import Skeleton from '../components/Skeleton'
import BarraAtendimento from '../components/BarraAtendimento'
import IpComAcesso from '../components/IpComAcesso'
import PullToRefresh from '../components/PullToRefresh'
import Abas, { useAbaLembrada, type Aba } from '../components/Abas'
import EstadoErro from '../components/EstadoErro'
import { useToast } from '../components/Toast/useToast'
import { CORES, comAlpha } from '../utils/cores'
import {
  estadoOnu,
  formatarCep,
  formatarData,
  formatarDbm,
  formatarDocumento,
  formatarStatusContrato,
  formatarTelefone,
  medidaOuTraco,
  nivelSinalOnu,
  quandoFoi,
  TEXTO_SINAL_ONU,
} from '../utils/formatacao'
import './DetalheCliente.css'
import OsDoCliente from './OsDoCliente'
import ListaLogControllr from '../components/ListaLogControllr'
import { useSessao } from '../auth/useSessao'
import { formatarTempoDesdeColeta } from './onu/formato'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { useCopiar } from '../hooks/useCopiar'
import { linkAssinaturaPreenchido } from '../utils/linkAssinatura'

// Resumo de conexão e ONU de cada CPE, carregado à parte.
interface ResumoConexao {
  carregando: boolean
  cpe: CpeDto | null
  onu: OnuDto | null
  // Sem ONU, esconde o botão (falha na consulta não conta).
  semOnu: boolean
  // Sessão RADIUS agora: true/false; null se a consulta falhou.
  online: boolean | null
  // Quando o app leu (Date.now()), para o "Lido há X min".
  lidoEm: number | null
}

// Campos de assinatura sem descrição na doc: rótulo genérico.
function rotuloCampoAssinatura(chave: string): string {
  return chave
    .replace(/^contract_sign_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function camposAssinaturaExtra(contrato: ContratoDto): Array<[string, string, string]> {
  return Object.entries(contrato)
    .filter(
      ([chave, valor]) =>
        chave.startsWith('contract_sign_') &&
        chave !== 'contract_sign_date' &&
        chave !== 'contract_sign_doc_link' &&
        valor != null &&
        valor !== '',
    )
    .map(([chave, valor]) => [chave, rotuloCampoAssinatura(chave), String(valor)])
}

type AbaCliente = 'conexoes' | 'contratos' | 'contato' | 'os' | 'log'

const ABAS: Aba<AbaCliente>[] = [
  { chave: 'conexoes', rotulo: 'Conexões' },
  { chave: 'contratos', rotulo: 'Contratos' },
  { chave: 'contato', rotulo: 'Contato' },
]
const ABA_OS: Aba<AbaCliente> = { chave: 'os', rotulo: 'OS' }
const ABA_LOG: Aba<AbaCliente> = { chave: 'log', rotulo: 'Log' }

function DetalheClienteConteudo() {
  const { clientPk } = useParams<{ clientPk: string }>()
  // Abas "OS" (todas as OS do cliente) e "Log" (Controllr) só para o admin.
  const admin = useSessao().tecnico?.admin === true
  const abas = admin ? [...ABAS, ABA_OS, ABA_LOG] : ABAS
  const [aba, setAba] = useAbaLembrada('supersonic-tecnico-aba-cliente', abas, clientPk)
  const pk = Number(clientPk)
  const { toast } = useToast()
  const copiar = useCopiar()

  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [nome, setNome] = useState<string | null>(null)
  const [doc, setDoc] = useState<string | null>(null)
  const [telefones, setTelefones] = useState<TelefoneDto[]>([])
  const [contratos, setContratos] = useState<ContratoDto[]>([])
  const [enderecos, setEnderecos] = useState<EnderecoDto[]>([])
  const [cpes, setCpes] = useState<CpeComboDto[]>([])
  const [resumosConexao, setResumosConexao] = useState<Record<number, ResumoConexao>>({})
  const [enderecoEditando, setEnderecoEditando] = useState<EnderecoDto | null>(null)
  const [abaEnderecoInicial, setAbaEnderecoInicial] = useState<AbaEndereco>('endereco')

  function abrirEndereco(endereco: EnderecoDto, aba: AbaEndereco) {
    setAbaEnderecoInicial(aba)
    setEnderecoEditando(endereco)
  }
  const [telefoneEditando, setTelefoneEditando] = useState<TelefoneDto | null>(null)
  const [adicionandoTelefone, setAdicionandoTelefone] = useState(false)

  useEffect(() => {
    if (!Number.isFinite(pk)) return
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pk])

  async function carregar() {
    setCarregando(true)
    setErro(null)
    try {
      const resposta = await buscarDetalheCliente(pk)
      const nomeCliente = resposta.cliente.client_complete_name ?? resposta.cliente.client_name ?? null
      setNome(nomeCliente)
      registrarRecente({ pk, nome: nomeCliente ?? `Cliente #${pk}` })
      setDoc(resposta.cliente.client_doc1 ?? null)
      setTelefones(resposta.telefones ?? [])
      const ativos = semDesativados(resposta.contratos, resposta.cpes)
      setContratos(ativos.contratos)
      setEnderecos(resposta.enderecos)
      setCpes(ativos.cpes)
      carregarResumosConexao(ativos.cpes)
    } catch (excecao) {
      setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar os dados do cliente.')
    } finally {
      setCarregando(false)
    }
  }

  // Um CPE por vez, em paralelo; falha de um não trava os outros.
  function carregarResumosConexao(listaCpes: CpeComboDto[]) {
    for (const cpe of listaCpes) {
      if (cpe.cpe_pk == null) continue
      const cpePk = cpe.cpe_pk
      setResumosConexao((atual) => ({
        ...atual,
        [cpePk]: { carregando: true, cpe: null, onu: null, semOnu: false, online: null, lidoEm: null },
      }))
      Promise.allSettled([
        buscarCpe({ cpe_pk: cpePk }),
        cpe.cpe_username ? buscarOnu({ username: cpe.cpe_username }) : buscarOnu({ cpe_pk: cpePk }),
        // Sessão online alimenta o selo de status do topo.
        buscarSessaoOnlineCpe(cpePk),
      ]).then(([resultadoCpe, resultadoOnu, resultadoSessao]) => {
        setResumosConexao((atual) => ({
          ...atual,
          [cpePk]: {
            carregando: false,
            cpe: resultadoCpe.status === 'fulfilled' ? (resultadoCpe.value.results[0] ?? null) : null,
            onu: resultadoOnu.status === 'fulfilled' ? (resultadoOnu.value.results[0] ?? null) : null,
            semOnu: resultadoOnu.status === 'fulfilled' && resultadoOnu.value.results.length === 0,
            online: resultadoSessao.status === 'fulfilled' ? resultadoSessao.value.results.length > 0 : null,
            lidoEm: Date.now(),
          },
        }))
      })
    }
  }

  if (!Number.isFinite(pk)) {
    return <p className="detalhe-cliente-status">Cliente não encontrado.</p>
  }

  const cpesComPk = cpes.filter((cpe) => cpe.cpe_pk != null)
  const status = statusDoCliente({
    contratos,
    sessoes: cpesComPk.map((cpe) => {
      const resumo = resumosConexao[cpe.cpe_pk as number]
      return resumo && !resumo.carregando ? resumo.online : null
    }),
    carregando,
  })

  return (
    <PullToRefresh aoAtualizar={carregar}>
      <div className="detalhe-cliente-tela tela-entrada">
        <BarraAtendimento
          tela="cliente"
          dados={
            nome
              ? {
                  clientPk: pk,
                  cliente: nome,
                  ...(cpes.length === 1 ? { cpePk: cpes[0].cpe_pk, pppoe: cpes[0].cpe_username } : {}),
                }
              : { clientPk: pk }
          }
        />
        {carregando && (
          <div className="detalhe-cliente-card">
            <Skeleton width="50%" height={18} />
            <Skeleton width="30%" height={13} />
          </div>
        )}

        {!carregando && erro && (
          <EstadoErro mensagem={erro} onTentarDeNovo={carregar} />
        )}

        {!carregando && !erro && (
          <>
            <div className="detalhe-cliente-card">
              <span className="detalhe-cliente-icone" style={{ background: comAlpha(CORES.primaria, 14) }}>
                <LuUser size={22} color={CORES.primaria} />
              </span>
              <div className="detalhe-cliente-card-texto">
                <strong>{nome ?? `Cliente #${pk}`}</strong>
                {doc && <p>Documento: {formatarDocumento(doc)}</p>}
                <SeloStatusCliente status={status} />
              </div>
            </div>

            {/* OS e Financeiro do cliente ficam na barra do atendimento
                (topo); Conexão e ONU, nos botões de cada conexão abaixo. */}

            <Abas abas={abas} ativa={aba} onEscolher={setAba} rotulo="Partes do cliente" />

            {aba === 'os' && admin && <OsDoCliente clientPk={pk} />}

            {aba === 'log' && admin && <ListaLogControllr clientPk={pk} />}

            {aba === 'conexoes' && (
              <section className="detalhe-cliente-secao">
                <h2>Conexões (CPE)</h2>
                {cpes.length === 0 && <p className="detalhe-cliente-vazio">Nenhuma conexão encontrada.</p>}
                {cpes.map((cpe) => {
                  const resumo = cpe.cpe_pk != null ? resumosConexao[cpe.cpe_pk] : undefined
                  const sinal = nivelSinalOnu(resumo?.onu?.omddm_rx_power)
                  return (
                    <div key={cpe.cpe_pk} className="detalhe-cliente-item">
                      <strong>{cpe.cpe_username ?? `CPE #${cpe.cpe_pk}`}</strong>
                      {(cpe.contract_number ?? cpe.contract_pk) != null && <p>Contrato: {cpe.contract_number ?? cpe.contract_pk}</p>}

                      {resumo?.carregando && <p className="detalhe-cliente-resumo-carregando">Consultando conexão e ONU…</p>}
                      {cpe.cpe_pk != null && <SeloQuedas cpePk={cpe.cpe_pk} />}

                      {resumo && !resumo.carregando && (
                        <p className="detalhe-cliente-lido">
                          {resumo.online === true ? 'Online agora' : resumo.online === false ? 'Sem sessão' : 'Sessão não consultada'}
                          {/* Offline: quando caiu (último accounting), como na tela Clientes Offline. */}
                          {resumo.online === false && quandoFoi(resumo.cpe?.date_acct) && (
                            <> · offline {quandoFoi(resumo.cpe?.date_acct).replace(' · ', ' (')})</>
                          )}
                          {' · '}
                          <LidoHa momento={resumo.lidoEm} />
                        </p>
                      )}

                      {resumo && !resumo.carregando && (resumo.cpe || resumo.onu) && (
                        <div className="detalhe-cliente-resumo-grid">
                          {resumo.cpe?.plan_name && (
                            <div>
                              <span>Plano</span>
                              <strong>{resumo.cpe.plan_name}</strong>
                            </div>
                          )}
                          {(resumo.cpe?.v4_ip ?? resumo.cpe?.v4_ip_last) && (
                            <div>
                              <span>IP</span>
                              <strong>
                                <IpComAcesso ip={resumo.cpe?.v4_ip ?? resumo.cpe?.v4_ip_last} porta={resumo.cpe?.access_port} />
                              </strong>
                            </div>
                          )}
                          {resumo.onu && (
                            <div>
                              <span>Sinal ONU</span>
                              <span className={`detalhe-cliente-sinal-badge ${sinal}`}>
                                {resumo.onu.omddm_rx_power != null ? `${formatarDbm(resumo.onu.omddm_rx_power)} dBm` : TEXTO_SINAL_ONU[sinal]}
                              </span>
                            </div>
                          )}
                          {resumo.onu?.distance != null && (
                            <div>
                              <span>Distância</span>
                              <strong>{medidaOuTraco(resumo.onu.distance, 'km')}</strong>
                            </div>
                          )}
                          {resumo.onu?.state && (
                            <div>
                              <span>Estado ONU</span>
                              <strong>{estadoOnu(resumo.onu.state)}</strong>
                            </div>
                          )}
                        </div>
                      )}
                      {/* Estado e sinal da ONU vêm da última coleta do Controllr, não do instante. */}
                      {resumo && !resumo.carregando && formatarTempoDesdeColeta(resumo.onu?.info_timer) && (
                        <p className="detalhe-cliente-lido">Dados da ONU coletados {formatarTempoDesdeColeta(resumo.onu?.info_timer)}</p>
                      )}

                      {/* Mesma grade de ações do Offline e da OS. */}
                      <div className="grade-acoes detalhe-cliente-grade">
                        <Link to={`/conexao?cpe_pk=${cpe.cpe_pk}`} className="grade-acao acao-rede" viewTransition>
                          <LuWifi size={22} /> Conexão
                        </Link>
                        {!resumo?.semOnu && (
                          <Link
                            to={
                              cpe.cpe_username
                                ? `/onu?username=${encodeURIComponent(cpe.cpe_username)}`
                                : `/onu?cpe_pk=${cpe.cpe_pk}`
                            }
                            className="grade-acao acao-rede"
                            viewTransition
                          >
                            <LuCable size={22} /> ONU
                          </Link>
                        )}
                        <Link to={`/mapa?cliente=${pk}`} className="grade-acao acao-ir" viewTransition>
                          <LuMap size={22} /> Mapa
                        </Link>
                      </div>
                    </div>
                  )
                })}
              </section>
            )}

            {aba === 'contratos' && (
              <section className="detalhe-cliente-secao">
                <h2>Contratos</h2>
                {contratos.length === 0 && <p className="detalhe-cliente-vazio">Nenhum contrato encontrado.</p>}
                {contratos.map((contrato, indice) => {
                  const chave = contrato.contract_pk ?? indice
                  return (
                    <div key={chave} className="detalhe-cliente-item">
                      <div className="detalhe-cliente-item-topo">
                        <strong>Contrato {contrato.contract_number ?? contrato.contract_pk}</strong>
                      </div>
                      {contrato.contract_status != null && <p>Status: {formatarStatusContrato(contrato.contract_status)}</p>}
                      {contrato.contract_date_activation && <p>Ativado em {contrato.contract_date_activation}</p>}
                      {/* contract_sign_date vazio/null = ainda não assinado
                          (apidoc.brbyte.com/#post-/controllrctl/contract/list)
                          — é o indicador de status da assinatura, não um
                          campo à parte. */}
                      <p>Assinatura: {contrato.contract_sign_date ? `Assinado em ${formatarData(contrato.contract_sign_date)}` : 'Não assinado'}</p>
                      {camposAssinaturaExtra(contrato).map(([chaveCampo, rotulo, valor]) =>
                        chaveCampo === 'contract_sign_code' ? (
                          <p key={chaveCampo} className="detalhe-cliente-campo-extra detalhe-cliente-campo-copiar">
                            {rotulo}: {valor}
                            <button
                              type="button"
                              className="botao-icone botao-icone-fantasma"
                              onClick={() => copiar(valor, 'Código')}
                              aria-label="Copiar código"
                            >
                              <LuCopy size={16} />
                            </button>
                          </p>
                        ) : (
                          <p key={chaveCampo} className="detalhe-cliente-campo-extra">
                            {rotulo}: {valor}
                          </p>
                        ),
                      )}
                      {contrato.itens && contrato.itens.length > 0 && (
                        <div className="detalhe-cliente-itens">
                          <span className="detalhe-cliente-itens-titulo">Itens do contrato</span>
                          {contrato.itens.map((item, indiceItem) => (
                            <div key={item.item_pk ?? indiceItem} className="detalhe-cliente-itens-linha">
                              <span>{item.item_name ?? item.plan_name ?? 'Item'}</span>
                              {item.item_amount && <strong>R$ {item.item_amount}</strong>}
                            </div>
                          ))}
                        </div>
                      )}
                      {contrato.equipamentos && contrato.equipamentos.length > 0 && (
                        <div className="detalhe-cliente-itens">
                          <span className="detalhe-cliente-itens-titulo">Equipamentos</span>
                          {contrato.equipamentos.map((equip, indiceEquip) => {
                            const mac = equip.equipment_mac || equip.contract_item_tag
                            return (
                              <div key={equip.contract_item_pk ?? indiceEquip} className="detalhe-cliente-equip">
                                <span className="detalhe-cliente-equip-nome">
                                  {equip.equipment_name || equip.contract_item_description || 'Equipamento'}
                                </span>
                                {(mac || equip.equipment_number || equip.contract_item_rent) && (
                                  <span className="detalhe-cliente-equip-info">
                                    {[
                                      mac && `MAC ${mac}`,
                                      equip.equipment_number && `Nº ${equip.equipment_number}`,
                                      equip.contract_item_rent && 'Comodato',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </span>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                      {/* Contrato ainda não assinado: destaca a assinatura como
                          ação principal — é o que o técnico faz na visita,
                          entregando o aparelho para o cliente assinar ali mesmo
                          nesse link. Já assinado, "Ver contrato" some para um
                          chip discreto (só consulta). */}
                      {!contrato.contract_sign_date && contrato.contract_sign_doc_link && (
                        <a
                          href={linkAssinaturaPreenchido(contrato.contract_sign_doc_link, doc, contrato.contract_sign_code)}
                          target="_blank"
                          rel="noreferrer"
                          className="detalhe-cliente-btn-assinar"
                        >
                          <LuFileText size={20} /> Assinar contrato agora
                        </a>
                      )}
                      {!contrato.contract_sign_date && !contrato.contract_sign_doc_link && (
                        <p className="detalhe-cliente-campo-extra">Link de assinatura ainda não disponível para este contrato.</p>
                      )}
                      {contrato.contract_sign_date && contrato.contract_sign_doc_link && (
                        <div className="detalhe-cliente-item-acoes">
                          <a
                            href={contrato.contract_sign_doc_link}
                            target="_blank"
                            rel="noreferrer"
                            className="botao botao-secundario botao-pequeno botao-largo"
                          >
                            <LuFileText size={16} /> Ver contrato assinado
                          </a>
                        </div>
                      )}
                    </div>
                  )
                })}
              </section>
            )}

            {aba === 'contato' && (
              <>
                <section className="detalhe-cliente-secao">
                  <h2>Telefones</h2>
                  {telefones.length === 0 && <p className="detalhe-cliente-vazio">Nenhum telefone cadastrado.</p>}
                  {telefones.map((tel) => (
                    <div key={tel.phone_pk} className="detalhe-cliente-item">
                      <strong>{tel.phone_identification ?? 'Telefone'}</strong>
                      <p>{tel.phone_number ? formatarTelefone(tel.phone_number) : 'Número não informado'}</p>
                      <AcoesContato
                        numero={tel.phone_number}
                        extra={
                          <button type="button" className="acoes-contato-botao acoes-contato-editar acao-registro" onClick={() => setTelefoneEditando(tel)}>
                            <LuPencil size={16} /> Editar
                          </button>
                        }
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    className="botao botao-secundario botao-pequeno botao-largo"
                    onClick={() => setAdicionandoTelefone(true)}
                  >
                    <LuPlus size={16} /> Adicionar telefone
                  </button>
                </section>

                <section className="detalhe-cliente-secao">
                  <h2>Endereços</h2>
                  {enderecos.length === 0 && <p className="detalhe-cliente-vazio">Nenhum endereço cadastrado.</p>}
                  {enderecos.map((endereco) => (
                    <div key={endereco.address_pk} className="detalhe-cliente-item">
                      <strong>{endereco.address_identification ?? 'Endereço'}</strong>
                      <p>
                        {[endereco.address, endereco.address_number, endereco.address_neighborhood]
                          .filter(Boolean)
                          .join(', ') || 'Endereço não informado'}
                      </p>
                      {endereco.address_completation?.trim() && <p>Complemento: {endereco.address_completation.trim()}</p>}
                      {(endereco.address_province || endereco.address_state) && (
                        <p>{[endereco.address_province, endereco.address_state].filter(Boolean).join(' - ')}</p>
                      )}
                      {endereco.address_zipcode && <p>CEP: {formatarCep(endereco.address_zipcode)}</p>}
                      {/* Cartão grande: "Editar" com texto, lado a lado com a ação do mapa. */}
                      <div className="acoes-cartao">
                        <button
                          type="button"
                          className="botao botao-secundario botao-pequeno acao-registro"
                          onClick={() => abrirEndereco(endereco, 'endereco')}
                        >
                          <LuPencil size={16} /> Editar
                        </button>
                        {endereco.address_latitude && endereco.address_longitude ? (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${endereco.address_latitude},${endereco.address_longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="botao botao-secundario botao-pequeno acao-ir"
                          >
                            <LuMapPin size={16} /> Ver no mapa
                          </a>
                        ) : (
                          <button
                            type="button"
                            className="botao botao-secundario botao-pequeno acao-ir"
                            onClick={() => abrirEndereco(endereco, 'localizacao')}
                          >
                            <LuLocateFixed size={16} /> Marcar local
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              </>
            )}
          </>
        )}

        {enderecoEditando && (
          <ModalEditarEndereco
            endereco={enderecoEditando}
            abaInicial={abaEnderecoInicial}
            onFechar={() => setEnderecoEditando(null)}
            onSalvo={(atualizado) => {
              setEnderecos((atual) => atual.map((e) => (e.address_pk === atualizado.address_pk ? atualizado : e)))
              setEnderecoEditando(null)
              toast('Endereço atualizado com sucesso.', 'sucesso')
            }}
          />
        )}

        {telefoneEditando && (
          <ModalEditarTelefone
            telefone={telefoneEditando}
            onFechar={() => setTelefoneEditando(null)}
            onSalvo={(atualizado) => {
              setTelefones((atual) => atual.map((t) => (t.phone_pk === atualizado.phone_pk ? atualizado : t)))
              setTelefoneEditando(null)
              toast('Telefone atualizado com sucesso.', 'sucesso')
            }}
          />
        )}

        {adicionandoTelefone && (
          <ModalAdicionarTelefone
            clientPk={pk}
            onFechar={() => setAdicionandoTelefone(false)}
            onSalvo={() => {
              setAdicionandoTelefone(false)
              toast('Telefone adicionado com sucesso.', 'sucesso')
              // Recarrega para pegar o phone_pk real.
              carregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}

function ModalEditarTelefone({
  telefone,
  onFechar,
  onSalvo,
}: {
  telefone: TelefoneDto
  onFechar: () => void
  onSalvo: (telefone: TelefoneDto) => void
}) {
  // "Voltar" do celular fecha a janela.
  useFecharComVoltar(true, onFechar)
  const [identificacao, setIdentificacao] = useState(telefone.phone_identification ?? '')
  const [numero, setNumero] = useState(telefone.phone_number ?? '')
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  async function salvar() {
    if (!telefone.phone_pk) return
    if (!identificacao.trim() || !numero.trim()) {
      toast('Preencha identificação e número.')
      return
    }
    setSalvando(true)
    try {
      // phone/update exige o registro completo.
      const atualizado = { ...telefone, phone_identification: identificacao.trim(), phone_number: numero.trim() }
      await atualizarTelefone(telefone.phone_pk, atualizado)
      onSalvo(atualizado)
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível salvar o telefone.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="detalhe-cliente-modal-fundo folha-fundo" onClick={onFechar}>
      <div className="detalhe-cliente-modal folha" onClick={(e) => e.stopPropagation()}>
        <h2>Editar telefone</h2>

        <label>Identificação</label>
        <input value={identificacao} onChange={(e) => setIdentificacao(e.target.value)} placeholder="ex.: Celular, WhatsApp" />

        <label>Número</label>
        <input type="tel" inputMode="tel" autoComplete="off" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="ex.: 11912345678" />

        <div className="detalhe-cliente-modal-acoes">
          <button className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
          <button aria-busy={salvando}
            className="botao botao-primario"
            disabled={salvando}
            onClick={salvar}
          >
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ModalAdicionarTelefone({
  clientPk,
  onFechar,
  onSalvo,
}: {
  clientPk: number
  onFechar: () => void
  onSalvo: () => void
}) {
  // "Voltar" do celular fecha a janela.
  useFecharComVoltar(true, onFechar)
  const [identificacao, setIdentificacao] = useState('')
  const [numero, setNumero] = useState('')
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  async function salvar() {
    if (!identificacao.trim() || !numero.trim()) {
      toast('Preencha identificação e número.')
      return
    }
    setSalvando(true)
    try {
      await criarTelefone({ client_pk: clientPk, phone_identification: identificacao.trim(), phone_number: numero.trim() })
      onSalvo()
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível adicionar o telefone.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="detalhe-cliente-modal-fundo folha-fundo" onClick={onFechar}>
      <div className="detalhe-cliente-modal folha" onClick={(e) => e.stopPropagation()}>
        <h2>Adicionar telefone</h2>

        <label>Identificação</label>
        <input value={identificacao} onChange={(e) => setIdentificacao(e.target.value)} placeholder="ex.: Celular, WhatsApp" />

        <label>Número</label>
        <input type="tel" inputMode="tel" autoComplete="off" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="ex.: 11912345678" />

        <div className="detalhe-cliente-modal-acoes">
          <button className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
          <button aria-busy={salvando}
            className="botao botao-primario"
            disabled={salvando}
            onClick={salvar}
          >
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** key por cliente: trocar de cliente recomeça o estado. */
export default function DetalheCliente() {
  const { clientPk } = useParams<{ clientPk: string }>()
  return <DetalheClienteConteudo key={clientPk} />
}
