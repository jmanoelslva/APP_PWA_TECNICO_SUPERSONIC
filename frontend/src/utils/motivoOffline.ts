// Clientes Offline: motivo provável de cada PPPoE sem sessão (ONU do Controllr + última queda do Coletor).

import type { MotivoOfflineDto } from '../api/client'
import { QUEDAS_PON_GERAL, onuSemLink } from './diagnostico'
import { nivelSinalOnu } from './formatacao'
import { instanteOlt } from './historicoSinal'

// Queda geral só conta se esta ONU caiu junto (janela de 30 min).
const JANELA_PON_MS = 30 * 60_000

export type TipoMotivo = 'energia' | 'sinal' | 'omcc' | 'pon' | 'pppoe' | 'sem_onu' | 'outro'

export interface MotivoOffline {
  tipo: TipoMotivo
  titulo: string
  passo: string
  // Horário da queda informado pela OLT ("2026-12-09 09:24:20"), quando houver.
  desde?: string | null
}

export const ORDEM_MOTIVOS: TipoMotivo[] = ['pon', 'energia', 'sinal', 'omcc', 'pppoe', 'sem_onu', 'outro']

export const ROTULO_MOTIVO: Record<TipoMotivo, string> = {
  pon: 'Queda na PON',
  energia: 'Sem energia (DGI)',
  sinal: 'Sem sinal (LOS)',
  omcc: 'Falha de gerência (OMCC)',
  pppoe: 'ONU online, sem PPPoE',
  sem_onu: 'Sem ONU vinculada',
  outro: 'ONU offline',
}

// Botão do filtro (meia largura no celular).
export const ROTULO_CURTO_MOTIVO: Record<TipoMotivo, string> = {
  pon: 'Queda na PON',
  energia: 'Energia (DGI)',
  sinal: 'Sinal (LOS)',
  omcc: 'OMCC',
  pppoe: 'Sem PPPoE',
  sem_onu: 'Sem ONU',
  outro: 'Sem causa',
}

/** null = consulta pendente ou falhou (o cartão não mostra motivo). */
export function motivoOffline(d: MotivoOfflineDto | undefined, agora: number = Date.now()): MotivoOffline | null {
  if (!d || d.erro || d.onu === undefined) return null
  if (d.onu === null) {
    return {
      tipo: 'sem_onu',
      titulo: ROTULO_MOTIVO.sem_onu,
      passo: 'Causa: PPPoE sem ONU no Controllr. Verificar: registrar o cliente na ONU instalada.',
    }
  }
  // O Coletor lê a OLT com mais frequência; sem ele, vale o estado do Controllr.
  const online = d.coletor ? d.coletor.online : !onuSemLink(d.onu.state)
  if (online) {
    const critico = nivelSinalOnu(d.onu.rx ?? null) === 'critica'
    return {
      tipo: 'pppoe',
      titulo: critico ? 'ONU online, sinal crítico' : ROTULO_MOTIVO.pppoe,
      passo: critico
        ? 'Causa: sinal que não sustenta a conexão. Verificar conectores e drop até a CTO.'
        : 'Causa: roteador. Verificar energia do roteador, cabo da ONU e usuário/senha PPPoE.',
    }
  }
  const causa = `${d.coletor?.causa ?? ''} ${d.onu.last_down_reason ?? ''}`
  const desde = d.coletor?.em || d.onu.last_down_time || null
  const caiu = instanteOlt(desde)
  if ((d.coletor?.pon?.caidas15min ?? 0) >= QUEDAS_PON_GERAL && caiu != null && agora - caiu <= JANELA_PON_MS) {
    return {
      tipo: 'pon',
      titulo: ROTULO_MOTIVO.pon,
      passo: 'Causa: rede (fibra principal, splitter ou OLT). Verificar: avisar o escritório antes de ir ao cliente.',
      desde,
    }
  }
  if (/dying|\bdgi\b/i.test(causa)) {
    return { tipo: 'energia', titulo: ROTULO_MOTIVO.energia, passo: 'Causa: ONU sem energia. Verificar tomada e fonte.', desde }
  }
  if (/\blos[i]?\b|\blofi\b/i.test(causa)) {
    return { tipo: 'sinal', titulo: ROTULO_MOTIVO.sinal, passo: 'Causa: fibra. Verificar conectores, drop e porta na CTO.', desde }
  }
  if (/omcc/i.test(causa)) {
    return {
      tipo: 'omcc',
      titulo: 'Falha de gerência (OMCC)',
      passo: 'Causa: ONU travada ou incompatível. Verificar: desligar por 30 s; se continuar, trocar a ONU.',
      desde,
    }
  }
  return { tipo: 'outro', titulo: ROTULO_MOTIVO.outro, passo: 'Causa não informada pela OLT. Verificar energia e fibra.', desde }
}
