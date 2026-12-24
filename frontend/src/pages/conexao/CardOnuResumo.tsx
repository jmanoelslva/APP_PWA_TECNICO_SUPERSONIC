import type { OnuDto } from '../../api/client'
import FaixaSinal from '../../components/FaixaSinal'
import Skeleton from '../../components/Skeleton'
import { estadoOnu, limiteCriticoOnu, nivelSinalOnu, SINAL_BOM_ONU } from '../../utils/formatacao'

/** ONU do cliente pelo PPPoE (cpe_pk é ambíguo em onu/list). */
export default function CardOnuResumo({
  onu,
  carregando,
  falhou,
}: {
  onu: OnuDto | null
  carregando: boolean
  falhou: boolean
}) {
  if (carregando) {
    return (
      <div className="conexao-card">
        <h2>ONU</h2>
        <Skeleton width="60%" height={14} />
      </div>
    )
  }
  if (!onu && falhou) {
    return (
      <div className="conexao-card">
        <h2>ONU</h2>
        <p className="conexao-sessao-vazio">Não foi possível consultar a ONU. Puxe a tela para atualizar.</p>
      </div>
    )
  }
  if (!onu) return null
  return (
    <div className="conexao-card">
      <div className="conexao-sessao-topo">
        {/* Detalhes da ONU: barra do atendimento, no topo. */}
        <h2>ONU</h2>
      </div>
      <div className="conexao-linha">
        <span>Estado</span>
        <strong>{estadoOnu(onu.state)}</strong>
      </div>
      {onu.omddm_rx_power != null ? (
        <FaixaSinal rx={onu.omddm_rx_power} nivel={nivelSinalOnu(onu.omddm_rx_power)} corteCritico={limiteCriticoOnu()} corteBom={SINAL_BOM_ONU} />
      ) : (
        <div className="conexao-linha">
          <span>Sinal RX</span>
          <strong>—</strong>
        </div>
      )}
      <div className="conexao-linha">
        <span>Modelo</span>
        <strong>{onu.model ?? '—'}</strong>
      </div>
    </div>
  )
}
