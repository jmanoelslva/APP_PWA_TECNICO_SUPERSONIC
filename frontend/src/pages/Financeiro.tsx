import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LuFilePlus, LuLock, LuReceipt, LuWallet } from 'react-icons/lu'
import { usePermissao } from '../auth/usePermissao'
import { ApiError, criarObservacaoFatura, listarFaturas, type FaturaDto } from '../api/client'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoVazio from '../components/EstadoVazio'
import EstadoErro from '../components/EstadoErro'
import FiltroSegmentado from '../components/FiltroSegmentado'
import LidoHa from '../components/LidoHa'
import PullToRefresh from '../components/PullToRefresh'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import { CORES } from '../utils/cores'
import { formatarData, formatarMoeda } from '../utils/formatacao'
import { FILTROS_FATURA, ordenarFaturas, resumoFaturas, statusFatura, type FiltroFatura } from '../utils/faturas'
import './Financeiro.css'
import BarraAtendimento from '../components/BarraAtendimento'
import DescartarAlteracoes, { useFecharComDescarte } from '../components/DescartarAlteracoes'

const ROTULO_STATUS = {
  paga: 'Paga',
  atrasada: 'Atrasada',
  aberta: 'A vencer',
} as const

// Teto de páginas: carnê longo não esconde as atrasadas (vêm por último na ordem do Controllr).
const POR_PAGINA = 100
const MAXIMO_FATURAS = 300

export default function Financeiro() {
  const { pode, bloquear } = usePermissao()
  const [params] = useSearchParams()
  // Sem o parâmetro, Number(null) daria 0.
  const clientPk = Number(params.get('client_pk') || NaN)
  const contractPk = params.get('contract_pk') ? Number(params.get('contract_pk')) : null
  const { toast } = useToast()

  const [faturas, setFaturas] = useState<FaturaDto[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null)
  // 403 = sem ACL do financeiro (não é erro).
  const [naoPermitido, setNaoPermitido] = useState(false)
  const [faturaObservando, setFaturaObservando] = useState<FaturaDto | null>(null)
  const [filtro, setFiltro] = useState<FiltroFatura>('todas')

  useEffect(() => {
    if (!Number.isFinite(clientPk)) return
    setFaturas([])
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientPk])

  async function carregar() {
    setCarregando(true)
    setErro(null)
    setNaoPermitido(false)
    try {
      const todas: FaturaDto[] = []
      for (let start = 0; start < MAXIMO_FATURAS; start += POR_PAGINA) {
        const resposta = await listarFaturas(clientPk, { start, limit: POR_PAGINA })
        todas.push(...resposta.results)
        if (resposta.results.length < POR_PAGINA || todas.length >= resposta.total) break
      }
      setFaturas(ordenarFaturas(todas))
      setAtualizadoEm(Date.now())
    } catch (excecao) {
      if (excecao instanceof ApiError && excecao.status === 403) {
        setNaoPermitido(true)
      } else {
        setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar as faturas.')
      }
    } finally {
      setCarregando(false)
    }
  }

  const resumo = resumoFaturas(faturas)
  const visiveis = filtro === 'todas' ? faturas : faturas.filter((f) => statusFatura(f) === filtro)

  if (!Number.isFinite(clientPk)) {
    return (
      <div className="financeiro-tela tela-entrada">
        <CabecalhoTela icone={LuWallet} cor={CORES.financeiro} titulo="Financeiro" />
        <EstadoVazio icone={LuReceipt} titulo="Cliente não informado" />
      </div>
    )
  }

  return (
    <>
    <PullToRefresh aoAtualizar={carregar}>
      <div className="financeiro-tela tela-entrada">
        <BarraAtendimento tela="financeiro" dados={{ clientPk }} />

        {carregando && faturas.length === 0 && (
          <ul className="financeiro-lista">
            {[0, 1, 2].map((i) => (
              <li key={i} className="fatura-card">
                <Skeleton width="50%" height={15} />
                <Skeleton width="30%" height={12} />
              </li>
            ))}
          </ul>
        )}

        {!carregando && naoPermitido && (
          <EstadoVazio icone={LuLock} titulo="Você não tem permissão para acessar o financeiro." />
        )}

        {!carregando && !naoPermitido && erro && faturas.length === 0 && (
          <EstadoErro mensagem={erro} onTentarDeNovo={carregar} />
        )}

        {!carregando && !naoPermitido && !erro && faturas.length === 0 && (
          <EstadoVazio icone={LuReceipt} titulo="Nenhuma fatura encontrada" />
        )}

        {!naoPermitido && faturas.length > 0 && (
          <>
            <FiltroSegmentado
              opcoes={FILTROS_FATURA.map((f) => ({
                chave: f.chave,
                rotulo: f.rotulo,
                quantidade: resumo.quantidade[f.chave],
                alerta: f.chave === 'atrasada' && resumo.quantidade.atrasada > 0,
              }))}
              ativa={filtro}
              onEscolher={setFiltro}
              rotulo="Situação das faturas"
              cor={CORES.financeiro}
            />
            <p className="lista-atualizada financeiro-resumo">
              {resumo.quantidade.atrasada > 0 && (
                <b className="financeiro-resumo-atraso">R$ {formatarMoeda(resumo.totalAtrasado)} em atraso · </b>
              )}
              <LidoHa momento={atualizadoEm} prefixo="Atualizado" />
            </p>
            {/* Falha ao atualizar mantém a última lista lida. */}
            {erro && (
              <p className="lista-atualizada" role="alert">
                Não foi possível atualizar. Lista da última leitura.
              </p>
            )}
          </>
        )}

        {!naoPermitido && faturas.length > 0 && visiveis.length === 0 && (
          <EstadoVazio icone={LuReceipt} titulo="Nenhuma fatura nesta situação" />
        )}

        {!naoPermitido && visiveis.length > 0 && (
          <ul className="financeiro-lista">
            {visiveis.map((fatura) => {
              const status = statusFatura(fatura)
              const emObservacao = fatura.obs_pk != null
              return (
                <li key={fatura.invoice_pk} className="fatura-card">
                  <div className="fatura-topo">
                    <span className="fatura-valor">R$ {formatarMoeda(fatura.invoice_amount_document)}</span>
                    <span className={`fatura-status-badge fatura-status-${status}`}>{ROTULO_STATUS[status]}</span>
                  </div>
                  <p className="fatura-info">Contrato {fatura.contract_number ?? fatura.contract_pk ?? '—'}</p>
                  <p className="fatura-info">Vencimento: {formatarData(fatura.invoice_date_due) ?? '—'}</p>
                  {status === 'paga' && (
                    <p className="fatura-info">Pago em {formatarData(fatura.invoice_date_credit) ?? '—'}</p>
                  )}
                  {emObservacao && (
                    <p className="fatura-observacao-ativa">
                      Em observação{fatura.obs_date_end ? ` até ${formatarData(fatura.obs_date_end)}` : ''}
                    </p>
                  )}
                  {status !== 'paga' && (
                    <div className="fatura-acoes">
                      <button
                        type="button"
                        className="fatura-chip-botao"
                        onClick={() => !bloquear('fin_liberar') && setFaturaObservando(fatura)}
                        aria-disabled={!pode('fin_liberar') || undefined}
                      >
                        {pode('fin_liberar') ? <LuFilePlus size={16} /> : <LuLock size={16} aria-label="Bloqueado" />} Adicionar
                        observação
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </PullToRefresh>

    {faturaObservando && (
      <ModalObservacao
        clientPk={clientPk}
        contractPk={contractPk ?? faturaObservando.contract_pk ?? 0}
        fatura={faturaObservando}
        onFechar={() => setFaturaObservando(null)}
        onSalvo={() => {
          setFaturaObservando(null)
          toast('Observação registrada com sucesso.', 'sucesso')
          carregar()
        }}
      />
    )}
    </>
  )
}

function ModalObservacao({
  clientPk,
  contractPk,
  fatura,
  onFechar,
  onSalvo,
}: {
  clientPk: number
  contractPk: number
  fatura: FaturaDto
  onFechar: () => void
  onSalvo: () => void
}) {
  const [tipo, setTipo] = useState<'data' | 'periodo'>('data')
  const [data, setData] = useState('')
  const [dias, setDias] = useState('7')
  const [texto, setTexto] = useState('')
  const janelaRef = useRef<HTMLDivElement>(null)
  const { confirmando, tentarFechar, continuar } = useFecharComDescarte(!!texto.trim() || !!data, onFechar, janelaRef)
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  async function salvar() {
    if (!fatura.invoice_pk || !contractPk) {
      toast('Fatura sem contrato identificado — não é possível registrar a observação.')
      return
    }
    if (!texto.trim()) {
      toast('Descreva o motivo da observação.', 'info')
      return
    }
    if (tipo === 'data' && !data) {
      toast('Informe até quando o pagamento fica em observação.', 'info')
      return
    }
    setSalvando(true)
    try {
      await criarObservacaoFatura({
        client_pk: clientPk,
        contract_pk: contractPk,
        invoice_pk: fatura.invoice_pk,
        obs_text: texto.trim(),
        obs_release_date: tipo === 'data' ? `${data} 23:59:59` : undefined,
        obs_period_dias: tipo === 'periodo' ? Number(dias) : undefined,
      })
      onSalvo()
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível registrar a observação.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="financeiro-modal-fundo folha-fundo" onClick={tentarFechar}>
      <div ref={janelaRef} className="financeiro-modal folha" onClick={(e) => e.stopPropagation()}>
        <h2>Adicionar observação</h2>
        <p className="financeiro-modal-subtitulo">
          Contrato {fatura.contract_number ?? fatura.contract_pk ?? '—'} — R$ {formatarMoeda(fatura.invoice_amount_document)}
        </p>

        <label htmlFor="obs-tipo">Liberar por</label>
        <select id="obs-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as 'data' | 'periodo')}>
          <option value="data">Data</option>
          <option value="periodo">Período (dias)</option>
        </select>

        {tipo === 'data' ? (
          <>
            <label htmlFor="obs-ate">Liberar até</label>
            <input id="obs-ate" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </>
        ) : (
          <>
            <label htmlFor="obs-dias">Período (dias)</label>
            <input id="obs-dias" type="number" inputMode="numeric" pattern="[0-9]*" min={1} value={dias} onChange={(e) => setDias(e.target.value)} />
          </>
        )}

        <label htmlFor="obs-descricao">Descrição</label>
        <textarea id="obs-descricao" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="ex.: cliente combinou pagar em 3 dias" rows={3} />

        {confirmando ? (
          <DescartarAlteracoes
            pergunta="Descartar esta observação?"
            classe="financeiro-modal-acoes"
            onContinuar={continuar}
            onDescartar={onFechar}
          />
        ) : (
        <div className="financeiro-modal-acoes">
          <button className="botao botao-secundario" onClick={tentarFechar}>Cancelar</button>
          <button aria-busy={salvando}
            className="botao botao-primario"
            disabled={salvando}
            onClick={salvar}
          >
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
        )}
      </div>
    </div>
  )
}
