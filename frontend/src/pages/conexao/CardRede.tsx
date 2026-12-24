import { useEffect, useRef, useState } from 'react'
import { LuChevronDown } from 'react-icons/lu'
import { ApiError, buscarHistoricoSessoesCpe, type CpeDto, type SessaoHistoricoDto } from '../../api/client'
import Skeleton from '../../components/Skeleton'
import IpComAcesso from '../../components/IpComAcesso'
import { useToast } from '../../components/Toast/useToast'
import { formatarDataHoraSegundos, quandoFoi } from '../../utils/formatacao'
import { calcularPeriodo, OPCOES_PERIODO, type PeriodoPreset } from '../../utils/periodos'
import { formatarBytes, formatarDuracaoSegundos, rotuloEncerramento } from './sessao'

const LIMITE_HISTORICO = 10

/** Aba Histórico: IP, MAC, autenticação e sessões. Período padrão "Este mês". */
export default function CardRede({ cpe }: { cpe: CpeDto }) {
  const { toast } = useToast()
  const [periodoPreset, setPeriodoPreset] = useState<PeriodoPreset>('esse_mes')
  const [intervaloInicio, setIntervaloInicio] = useState('')
  const [intervaloFim, setIntervaloFim] = useState('')
  const [historico, setHistorico] = useState<SessaoHistoricoDto[]>([])
  const [carregandoHistorico, setCarregandoHistorico] = useState(false)
  const [temMaisHistorico, setTemMaisHistorico] = useState(false)
  const [falhou, setFalhou] = useState(false)
  // Só a última consulta entra na tela (troca rápida de período).
  const consultaRef = useRef(0)

  // "desde_o_inicio" = sem faixa; "personalizado" exige as duas datas.
  function periodoAtual(): { inicio: string; fim: string } | null {
    if (periodoPreset === 'personalizado') {
      if (!intervaloInicio || !intervaloFim) return null
      return { inicio: `${intervaloInicio} 00:00:00`, fim: `${intervaloFim} 23:59:59` }
    }
    return calcularPeriodo(periodoPreset)
  }

  async function carregarHistorico(pagina: number) {
    if (!cpe.pk) return
    const consulta = ++consultaRef.current
    setCarregandoHistorico(true)
    setFalhou(false)
    if (pagina === 1) setHistorico([])
    try {
      const periodo = periodoAtual()
      const resposta = await buscarHistoricoSessoesCpe(cpe.pk, {
        username: cpe.username,
        dataInicio: periodo?.inicio,
        dataFim: periodo?.fim,
        page: pagina,
        limit: LIMITE_HISTORICO,
      })
      if (consulta !== consultaRef.current) return
      setHistorico((atual) => (pagina === 1 ? resposta.results : [...atual, ...resposta.results]))
      setTemMaisHistorico(resposta.results.length === LIMITE_HISTORICO)
    } catch (excecao) {
      if (consulta !== consultaRef.current) return
      if (pagina === 1) {
        setFalhou(true)
        setTemMaisHistorico(false)
        return
      }
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível consultar o histórico de conexão.')
    } finally {
      if (consulta === consultaRef.current) setCarregandoHistorico(false)
    }
  }

  useEffect(() => {
    if (!cpe.pk) return
    if (periodoPreset === 'personalizado' && (!intervaloInicio || !intervaloFim)) return
    carregarHistorico(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpe.pk, periodoPreset, intervaloInicio, intervaloFim])

  return (
    <div className="conexao-card">
      <h2>Rede</h2>
      <div className="conexao-linha">
        <span>IP</span>
        <strong>
          <IpComAcesso ip={cpe.v4_ip ?? cpe.v4_ip_last} porta={cpe.access_port} />
        </strong>
      </div>
      <div className="conexao-linha">
        <span>MAC</span>
        <strong>{cpe.mac ?? cpe.mac_last ?? '—'}</strong>
      </div>
      {/* Última conexão = último accounting da sessão (é a hora da queda
          quando o cliente está offline); autenticação só muda ao reconectar. */}
      <div className="conexao-linha">
        <span>Última conexão</span>
        <strong>{quandoFoi(cpe.date_acct) || '—'}</strong>
      </div>
      <div className="conexao-linha">
        <span>Última autenticação</span>
        <strong>{quandoFoi(cpe.date_auth) || '—'}</strong>
      </div>

      <h3 className="conexao-historico-titulo">Histórico de conexão</h3>
      <div className="conexao-campo">
        <span>Período</span>
        <select
          className="conexao-input"
          value={periodoPreset}
          onChange={(e) => setPeriodoPreset(e.target.value as PeriodoPreset)}
        >
          {OPCOES_PERIODO.map((opcao) => (
            <option key={opcao.valor} value={opcao.valor}>
              {opcao.rotulo}
            </option>
          ))}
        </select>
      </div>
      {periodoPreset === 'personalizado' && (
        <div className="conexao-historico-intervalo">
          <input
            className="conexao-input"
            type="date"
            value={intervaloInicio}
            onChange={(e) => setIntervaloInicio(e.target.value)}
          />
          <input
            className="conexao-input"
            type="date"
            value={intervaloFim}
            onChange={(e) => setIntervaloFim(e.target.value)}
          />
        </div>
      )}
      {carregandoHistorico && historico.length === 0 && <Skeleton width="60%" height={14} />}
      {falhou && (
        <>
          <p className="conexao-sessao-vazio" role="alert">Não foi possível consultar o histórico.</p>
          <button type="button" className="botao botao-secundario botao-pequeno botao-largo" onClick={() => carregarHistorico(1)}>
            Tentar novamente
          </button>
        </>
      )}
      {!carregandoHistorico && !falhou && historico.length === 0 && (
        <p className="conexao-sessao-vazio">Nenhuma sessão encontrada no período.</p>
      )}
      {historico.map((sessao, indice) => (
        <div className="conexao-historico-item" key={`${sessao.session_date_close ?? ''}-${indice}`}>
          <div className="conexao-linha">
            <span>Início</span>
            <strong>{sessao.session_date_start ? formatarDataHoraSegundos(sessao.session_date_start) : '—'}</strong>
          </div>
          <div className="conexao-linha">
            <span>Fim</span>
            <strong>{sessao.session_date_close ? formatarDataHoraSegundos(sessao.session_date_close) : 'Em andamento'}</strong>
          </div>
          <div className="conexao-linha">
            <span>Duração</span>
            <strong>{sessao.session_acct_time != null ? formatarDuracaoSegundos(sessao.session_acct_time) : '—'}</strong>
          </div>
          <div className="conexao-linha">
            <span>Consumo (download / upload)</span>
            <strong>
              {sessao.session_tx_byte != null && sessao.session_rx_byte != null
                ? `${formatarBytes(sessao.session_tx_byte * 1024)} / ${formatarBytes(sessao.session_rx_byte * 1024)}`
                : '—'}
            </strong>
          </div>
          <div className="conexao-linha">
            <span>IPv4</span>
            <strong>{sessao.session_v4_ip ?? '—'}</strong>
          </div>
          <div className="conexao-linha">
            <span>IPv6 PX</span>
            <strong>{sessao.session_v6_px || '—'}</strong>
          </div>
          <div className="conexao-linha">
            <span>IPv6 PD</span>
            <strong>{sessao.session_v6_pd || '—'}</strong>
          </div>
          <div className="conexao-linha">
            <span>NAS Port ID</span>
            <strong>{sessao.session_nas_port_id ?? '—'}</strong>
          </div>
          <div className="conexao-linha">
            <span>Encerrada por</span>
            <strong>{rotuloEncerramento(sessao.session_terminate_cause)}</strong>
          </div>
        </div>
      ))}
      {temMaisHistorico && (
        <button
          className="botao botao-secundario botao-pequeno botao-largo"
          onClick={() => carregarHistorico(Math.floor(historico.length / LIMITE_HISTORICO) + 1)}
          disabled={carregandoHistorico}
        >
          <LuChevronDown size={16} /> {carregandoHistorico ? 'Carregando…' : 'Carregar mais'}
        </button>
      )}
    </div>
  )
}
