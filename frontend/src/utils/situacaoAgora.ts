// OS: estado do cliente na hora (contrato, sessão PPPoE e ONU), no padrão do Clientes Offline.

import type { MotivoOfflineDto } from '../api/client'
import { nivelSinalOnu } from './formatacao'
import { motivoOffline, type MotivoOffline, type TipoMotivo } from './motivoOffline'

export type TipoSituacao = TipoMotivo | 'bloqueado' | 'conectado' | 'sinal_ruim'

export interface Situacao extends Omit<MotivoOffline, 'tipo'> {
  tipo: TipoSituacao
}

// contract_status do Controllr: 4 = Bloqueado.
const CONTRATO_BLOQUEADO = 4

/** null = leitura pendente (ou falhou, sem nada a mostrar). */
export function situacaoAgora(
  { contratoStatus, online, rx, motivo }: {
    contratoStatus?: number | string | null
    online: boolean | null
    rx?: number | null
    motivo?: MotivoOfflineDto
  },
  agora: number = Date.now(),
): Situacao | null {
  if (contratoStatus != null && Number(contratoStatus) === CONTRATO_BLOQUEADO) {
    return {
      tipo: 'bloqueado',
      titulo: 'Contrato bloqueado',
      passo: 'Causa: pendência financeira. Verificar com o escritório antes do atendimento.',
    }
  }
  if (online === null) return null
  if (online) {
    if (nivelSinalOnu(rx ?? null) === 'critica') {
      return {
        tipo: 'sinal_ruim',
        titulo: 'Conectado, sinal crítico',
        passo: 'Causa provável: fibra. Verificar conectores e drop até a CTO.',
      }
    }
    return {
      tipo: 'conectado',
      titulo: 'Conectado agora',
      passo: 'Internet no ar. Verificar com o cliente o problema relatado (Wi-Fi, lentidão, aparelho).',
    }
  }
  return motivoOffline(motivo, agora)
}
