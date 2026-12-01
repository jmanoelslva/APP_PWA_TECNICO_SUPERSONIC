import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LuMap, LuPencil, LuUserPlus } from 'react-icons/lu'
import { buscarCpe, buscarHistoricoSinal, type HistoricoSinalDto, type OnuDto } from '../../api/client'
import IpComAcesso from '../../components/IpComAcesso'
import { motivoQueda as rotuloQueda } from '../../utils/historicoSinal'
import { formatarDuracao, formatarUltimaQueda } from './formato'

/** Cliente, nome, serial, modelo, estado, OLT/CTO etc. da ONU. */
export default function CardDetalhesOnu({
  onu,
  ocupado,
  onRegistrarCliente,
  onRenomear,
  templateNome,
  onAlterarTemplate,
}: {
  onu: OnuDto
  // Relendo a ONU antes de uma ação: botões de ação ficam desativados.
  ocupado: boolean
  onRegistrarCliente: () => void
  onRenomear: () => void
  // null = sem template; undefined = OLT sem template (VSOL), sem a linha.
  templateNome?: string | null
  onAlterarTemplate: () => void
}) {
  // Subida, falta de energia e tempo online só vêm do Coletor (lidos na OLT). Sem Coletor: some.
  const [ident, setIdent] = useState<HistoricoSinalDto['identificacao'] | null>(null)
  useEffect(() => {
    setIdent(null)
    if (!onu.sn) return
    let ativo = true
    buscarHistoricoSinal(onu.sn, 1)
      .then((r) => ativo && setIdent(r?.identificacao ?? null))
      .catch(() => {})
    return () => {
      ativo = false
    }
  }, [onu.sn])
  const motivoQueda = onu.last_down_reason || ident?.last_down_cause
  const ultimaQueda = formatarUltimaQueda(onu.last_down_time) ?? formatarUltimaQueda(ident?.last_down ?? undefined)
  const ultimaSubida = formatarUltimaQueda(ident?.last_up ?? undefined)
  const faltaEnergia = formatarUltimaQueda(ident?.last_dying_gasp ?? undefined)
  const tempoOnline = ident?.online ? formatarDuracao(ident.online_seg) : null
  // A ONU não traz a porta do acesso ao roteador: vem do CPE vinculado.
  const [portaRoteador, setPortaRoteador] = useState<number | undefined>()
  useEffect(() => {
    setPortaRoteador(undefined)
    if (onu.cpe_pk == null || !onu.cpe_v4_ip_last) return
    let ativo = true
    buscarCpe({ cpe_pk: onu.cpe_pk })
      .then((r) => ativo && setPortaRoteador(r.results[0]?.access_port))
      .catch(() => {})
    return () => {
      ativo = false
    }
  }, [onu.cpe_pk, onu.cpe_v4_ip_last])
  return (
    <>
    <div className="onu-card">
      <div className="onu-linha">
        <span>Cliente</span>
        {/* Abrir o cliente: barra do atendimento, no topo. */}
        {onu.client_pk ? (
          <strong>{onu.client_name ?? '—'}</strong>
        ) : (
          <button type="button" className="onu-btn-registrar-cliente" onClick={onRegistrarCliente} disabled={ocupado}>
            <LuUserPlus size={16} /> Registrar cliente
          </button>
        )}
      </div>
      {(onu.contract_number ?? onu.contract_pk) != null && (
        <div className="onu-linha">
          <span>Contrato</span>
          <strong>{onu.contract_number ?? onu.contract_pk}</strong>
        </div>
      )}
      <div className="onu-linha">
        <span>Nome</span>
        <div className="onu-campo-valor">
          <strong>{onu.name ?? '—'}</strong>
          <button type="button" onClick={onRenomear} disabled={ocupado} aria-label="Renomear ONU">
            <LuPencil size={16} />
          </button>
        </div>
      </div>
      {templateNome !== undefined && (
        <div className="onu-linha">
          <span>Template</span>
          <div className="onu-campo-valor">
            <strong>{templateNome ?? 'Nenhum'}</strong>
            <button type="button" onClick={onAlterarTemplate} disabled={ocupado} aria-label="Alterar template de WAN">
              <LuPencil size={16} />
            </button>
          </div>
        </div>
      )}
      <div className="onu-linha">
        <span>Serial</span>
        <strong>{onu.sn ?? '—'}</strong>
      </div>
      <div className="onu-linha">
        <span>Modelo</span>
        <strong>{onu.model ?? '—'}</strong>
      </div>
      <div className="onu-linha">
        <span>Fabricante</span>
        <strong>{onu.vendor ?? '—'}</strong>
      </div>
      <div className="onu-linha">
        <span>Estado</span>
        <strong>{onu.state ?? '—'}</strong>
      </div>
      {motivoQueda && (
        <div className="onu-linha">
          <span>Motivo da última queda</span>
          <strong>{motivoQueda}</strong>
        </div>
      )}
      {ultimaQueda && (
        <div className="onu-linha">
          <span>Última queda</span>
          <strong>{ultimaQueda}</strong>
        </div>
      )}
      {ultimaSubida && (
        <div className="onu-linha">
          <span>Última subida</span>
          <strong>{ultimaSubida}</strong>
        </div>
      )}
      {faltaEnergia && (
        <div className="onu-linha">
          <span>Última falta de energia</span>
          <strong>{faltaEnergia}</strong>
        </div>
      )}
      {tempoOnline && (
        <div className="onu-linha">
          <span>Tempo online</span>
          <strong>{tempoOnline}</strong>
        </div>
      )}
      <div className="onu-linha">
        {/* onu_distance vem em km, não metros (exemplo "0.931" da doc
            oficial só faz sentido como km para alcance de GPON). */}
        <span>Distância</span>
        <strong>
          {onu.distance != null
            ? `${onu.distance} km`
            : ident?.distancia_m != null
              ? `${(ident.distancia_m / 1000).toFixed(3)} km`
              : '—'}
        </strong>
      </div>
      <div className="onu-linha">
        <span>Temperatura</span>
        <strong>{onu.omddm_temperature != null ? `${onu.omddm_temperature} °C` : '—'}</strong>
      </div>
      <div className="onu-linha">
        <span>IP</span>
        <strong>
          <IpComAcesso ip={onu.cpe_v4_ip_last} porta={portaRoteador} />
        </strong>
      </div>
      <div className="onu-linha">
        <span>OLT</span>
        <strong>{onu.olt_name ?? '—'}</strong>
      </div>
      <div className="onu-linha">
        <span>Splitter (DP)</span>
        {onu.dp_name && onu.client_pk ? (
          // Abre o Mapa de CTOs com o cliente e o traçado até esta CTO.
          <Link to={`/mapa?cliente=${onu.client_pk}`} className="onu-link" viewTransition>
            <LuMap size={16} /> {onu.dp_name}
          </Link>
        ) : (
          <strong>{onu.dp_name ?? '—'}</strong>
        )}
      </div>
      <div className="onu-linha">
        <span>Porta da CTO</span>
        <strong>{onu.cpe_dp_port ?? '—'}</strong>
      </div>
    </div>
    {/* Tabela que a própria OLT guarda (ZTE: 10 últimas), sem limite de período. */}
    {ident?.historico_olt && ident.historico_olt.length > 0 && (
      <section className="onu-card" aria-label="Últimas entradas e saídas na OLT">
        <h2>Últimas entradas e saídas na OLT</h2>
        {ident.historico_olt.map((h, i) => (
          <div className="onu-linha" key={i}>
            <span>{h.saiu ? `Caiu ${formatarUltimaQueda(h.saiu)}` : 'Online'}</span>
            <strong>
              {h.saiu ? rotuloQueda([], h.causa).titulo : ''}
              {h.entrou ? `${h.saiu ? ' · ' : ''}subiu ${formatarUltimaQueda(h.entrou)}` : ''}
            </strong>
          </div>
        ))}
      </section>
    )}
    </>
  )
}
