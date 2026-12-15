import type { IconType } from 'react-icons'
import { LuCable, LuCircleAlert, LuCircleCheck, LuCpu, LuLink2Off, LuLock, LuNetwork, LuRouter, LuUnplug, LuZapOff } from 'react-icons/lu'
import type { TipoSituacao } from '../../utils/situacaoAgora'

// Energia, LOS e sem causa com os mesmos ícones do histórico de quedas da ONU.
export const ICONE_MOTIVO: Record<TipoSituacao, IconType> = {
  pon: LuNetwork,
  energia: LuZapOff,
  sinal: LuUnplug,
  omcc: LuCpu,
  pppoe: LuRouter,
  sem_onu: LuLink2Off,
  outro: LuCircleAlert,
  bloqueado: LuLock,
  conectado: LuCircleCheck,
  sinal_ruim: LuCable,
}
