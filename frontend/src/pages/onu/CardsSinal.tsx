import { useEffect, useState, type ReactNode } from 'react'
import { buscarHistoricoSinal, type OnuDto } from '../../api/client'
import FaixaSinal, { ROTULO } from '../../components/FaixaSinal'
import { formatarDbm, limiteCriticoOnu, nivelSinalOnu, SINAL_BOM_ONU, type NivelSinal } from '../../utils/formatacao'
import { nivelSinalOlt, SINAL_OLT_BOM, SINAL_OLT_CRITICO, TEXTO_SINAL } from './formato'

/** Sinal da ONU e da OLT lado a lado (ONU: limite do servidor/−22; OLT −29/−27); `children` = rodapé (Atualizar agora).
 *  TX da OLT: Controllr; sem ele, o TX da PON lido pelo Coletor. */
export default function CardsSinal({ onu, children }: { onu: OnuDto; children?: ReactNode }) {
  const [txColetor, setTxColetor] = useState<number | null>(null)
  const semTxControllr = onu.olt_omddm_tx_power == null
  useEffect(() => {
    setTxColetor(null)
    if (!semTxControllr || !onu.sn) return
    let ativo = true
    buscarHistoricoSinal(onu.sn, 1)
      .then((r) => ativo && setTxColetor(r?.pon?.tx ?? null))
      .catch(() => {})
    return () => {
      ativo = false
    }
  }, [onu.sn, semTxControllr])
  const txOlt = onu.olt_omddm_tx_power ?? txColetor
  const temOlt = onu.olt_omddm_rx_power != null || txOlt != null
  return (
    <div className="onu-card">
      <h2>Sinal óptico</h2>
      <div className={`onu-sinal-colunas${temOlt ? ' duas' : ''}`}>
        <ColunaSinal
          titulo="ONU"
          rx={onu.omddm_rx_power}
          tx={onu.omddm_tx_power}
          nivel={nivelSinalOnu(onu.omddm_rx_power)}
          corteCritico={limiteCriticoOnu()}
          corteBom={SINAL_BOM_ONU}
        />
        {temOlt && (
          <ColunaSinal
            titulo="OLT"
            rx={onu.olt_omddm_rx_power}
            tx={txOlt}
            nivel={nivelSinalOlt(onu.olt_omddm_rx_power)}
            corteCritico={SINAL_OLT_CRITICO}
            corteBom={SINAL_OLT_BOM}
          />
        )}
      </div>
      {children && <div className="onu-sinal-rodape">{children}</div>}
    </div>
  )
}

function ColunaSinal({
  titulo,
  rx,
  tx,
  nivel,
  corteCritico,
  corteBom,
}: {
  titulo: string
  rx: number | null | undefined
  tx: number | null | undefined
  nivel: NivelSinal
  corteCritico: number
  corteBom: number
}) {
  return (
    <section className="onu-sinal-coluna">
      {/* Selo na linha do título: o valor fica sozinho na linha de baixo
          e não quebra em tela estreita. */}
      <div className="onu-sinal-coluna-topo">
        <h3>
          {titulo} <small>RX</small>
        </h3>
        {rx != null && nivel !== 'desconhecida' && (
          <span className={`faixa-sinal-selo faixa-sinal-selo-${nivel}`}>{ROTULO[nivel]}</span>
        )}
      </div>
      {rx != null ? (
        <FaixaSinal compacta rx={rx} nivel={nivel} corteCritico={corteCritico} corteBom={corteBom} />
      ) : (
        <p className="onu-sinal-sem">{TEXTO_SINAL.desconhecida}</p>
      )}
      <p className="onu-sinal-tx">
        TX <strong>{tx != null ? `${formatarDbm(tx)} dBm` : '—'}</strong>
      </p>
    </section>
  )
}
