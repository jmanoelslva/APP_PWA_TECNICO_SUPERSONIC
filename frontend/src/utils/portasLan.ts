import type { PortaLanDto } from '../api/client'

/** Porta Gigabit abaixo de 1000 ou em half duplex: cabo ou equipamento do cliente limitando. */
export function portaLimitada(p: PortaLanDto): boolean {
  if (p.link !== 'up') return false
  return p.duplex === 'half' || (p.tipo === 'GE' && p.velocidade_mbps != null && p.velocidade_mbps < 1000)
}
