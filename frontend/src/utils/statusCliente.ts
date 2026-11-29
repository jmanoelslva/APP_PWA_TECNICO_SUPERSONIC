/** Selo de status do cliente e "há X min". */

export type StatusCliente = 'verificando' | 'online' | 'offline' | 'bloqueado' | 'sem-cpe'

// contract_status 0 = Desativado, 4 = Bloqueado (ver ROTULOS_STATUS_CONTRATO em formatacao.ts).
const CONTRATO_DESATIVADO = 0
const CONTRATO_BLOQUEADO = 4

/** Cadastro do cliente sem contratos desativados nem as conexões ligadas a eles. */
export function semDesativados<
  C extends { contract_pk?: number | null; contract_status?: number | string | null },
  P extends { contract_pk?: number | null },
>(contratos: C[], cpes: P[]): { contratos: C[]; cpes: P[] } {
  const desativados = new Set(
    contratos.filter((c) => Number(c.contract_status) === CONTRATO_DESATIVADO).map((c) => c.contract_pk),
  )
  return {
    contratos: contratos.filter((c) => !desativados.has(c.contract_pk)),
    cpes: cpes.filter((cpe) => cpe.contract_pk == null || !desativados.has(cpe.contract_pk)),
  }
}

/** Bloqueado primeiro; online se alguma conexão tem sessão. null = consultando ou falhou. */
export function statusDoCliente(entrada: {
  contratos: Array<{ contract_status?: number | string | null }>
  sessoes: Array<boolean | null>
  carregando?: boolean
}): StatusCliente {
  if (entrada.contratos.some((c) => Number(c.contract_status) === CONTRATO_BLOQUEADO)) return 'bloqueado'
  if (entrada.sessoes.length === 0) return entrada.carregando ? 'verificando' : 'sem-cpe'
  if (entrada.sessoes.some((s) => s === true)) return 'online'
  if (entrada.sessoes.every((s) => s === false)) return 'offline'
  return 'verificando'
}

export const TEXTO_STATUS_CLIENTE: Record<StatusCliente, string> = {
  verificando: 'Verificando…',
  online: 'Online',
  offline: 'Offline',
  bloqueado: 'Bloqueado',
  'sem-cpe': 'Sem conexão',
}

/** "agora", "há 40s", "há 2 min", "há 1 h" — tempo desde uma leitura feita pelo app. */
export function tempoDesde(momento: number, agora: number = Date.now()): string {
  const segundos = Math.max(0, Math.floor((agora - momento) / 1000))
  if (segundos < 10) return 'agora'
  if (segundos < 60) return `há ${segundos}s`
  const minutos = Math.floor(segundos / 60)
  if (minutos < 60) return `há ${minutos} min`
  return `há ${Math.floor(minutos / 60)} h`
}
