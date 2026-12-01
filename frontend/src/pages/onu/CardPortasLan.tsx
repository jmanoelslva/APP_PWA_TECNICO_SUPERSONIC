import { useEffect, useState } from 'react'
import { lerPortasLan, type PortaLanDto, type PortasLanDto } from '../../api/client'
import { portaLimitada } from '../../utils/portasLan'

const NOME_TIPO: Record<string, string> = { GE: 'Gigabit', FE: '100 Mbps' }

function textoPorta(p: PortaLanDto): string {
  if (p.link === 'up') return `Conectada a ${p.velocidade_mbps ?? '?'} Mbps${p.duplex ? ` (${p.duplex})` : ''}`
  if (p.link === 'disabled') return 'Desativada na OLT'
  return 'Sem cabo conectado'
}

function lidoHa(iso: string | null): string {
  if (!iso) return ''
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
  if (s < 60) return 'agora'
  if (s < 3600) return `há ${Math.round(s / 60)} min`
  if (s < 86400) return `há ${Math.round(s / 3600)} h`
  return `há ${Math.round(s / 86400)} d`
}

/** Portas LAN lidas pelo Coletor ao abrir a ONU. Sem Coletor ou fabricante sem suporte: nada. Trocar de ONU remonta (key). */
export default function CardPortasLan({ sn, rodada = 0 }: { sn: string | null | undefined; rodada?: number }) {
  // undefined = lendo; null = sem dado para mostrar.
  const [dados, setDados] = useState<PortasLanDto | null | undefined>(undefined)
  // "Atualizar agora" (rodada) relê as portas; a leitura anterior fica na tela até chegar a nova.
  const [rodadaLida, setRodadaLida] = useState<number | null>(null)
  const atualizando = dados != null && rodadaLida !== rodada

  useEffect(() => {
    if (!sn) return
    let cancelado = false
    lerPortasLan(sn)
      .then((r) => !cancelado && setDados(r))
      .catch(() => !cancelado && setDados((atual) => (atual === undefined ? null : atual)))
      .finally(() => !cancelado && setRodadaLida(rodada))
    return () => {
      cancelado = true
    }
  }, [sn, rodada])

  if (!sn || dados === null) return null
  if (dados === undefined) {
    return (
      <section className="onu-card onu-portas" aria-busy="true">
        <h2>Portas LAN</h2>
        <p className="onu-portas-nota">Lendo as portas na OLT…</p>
      </section>
    )
  }
  const portas = dados.portas_lan
  if (!portas) return null
  const limitada = portas.some(portaLimitada)
  const semCabo = portas.length > 0 && portas.every((p) => p.link === 'down')

  return (
    <section className="onu-card onu-portas">
      <h2>Portas LAN</h2>
      {portas.length === 0 ? (
        <p className="onu-portas-nota">A ONU não informou o estado das portas.</p>
      ) : (
        portas.map((p) => (
          <div className="onu-linha" key={p.porta}>
            <span>
              <i className={`onu-portas-led ${p.link === 'up' ? (portaLimitada(p) ? 'atencao' : 'ok') : ''}`} aria-hidden />
              LAN {p.porta}
              {p.tipo && <small> · {NOME_TIPO[p.tipo] ?? p.tipo}</small>}
            </span>
            <strong>{textoPorta(p)}</strong>
          </div>
        ))
      )}
      {dados.lida && semCabo && (
        <p className="onu-portas-alerta">Causa: nenhum cabo com link na ONU. Verificar cabo de rede e roteador do cliente.</p>
      )}
      {dados.lida && limitada && (
        <p className="onu-portas-alerta">Causa: porta abaixo da velocidade da ONU. Verificar cabo de rede e porta do roteador do cliente.</p>
      )}
      <p className="onu-portas-nota" role="status">
        {atualizando ? 'Coletor lendo as portas na OLT…' : `Coletor de OLTs · lido ${lidoHa(dados.portas_lan_em)}${dados.lida ? '' : ', antes da ONU cair'}`}
      </p>
    </section>
  )
}
