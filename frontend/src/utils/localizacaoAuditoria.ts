// Última leitura do GPS no cabeçalho X-Localizacao. Não pede permissão; só a ação de campo sem leitura espera o GPS.

export interface LeituraLocal {
  lat: number
  lng: number
  precisao: number
  em: number // Date.now() da leitura
}

const IDADE_RENOVAR_MS = 2 * 60 * 1000
// Leitura mais velha que isso não vai: o técnico já pode estar longe.
const IDADE_MAXIMA_ENVIO_MS = 30 * 60 * 1000

// Ação de campo sem leitura espera o GPS até este limite (app recém-aberto).
const ESPERA_MAXIMA_MS = 8_000
// Rotas cujas ações gravam o local na auditoria (backend: audit.PREFIXOS_ACAO_CAMPO).
const ROTAS_CAMPO = /^(os|cpe|onu|dp|enderecos)\//
const ROTAS_CONSULTA = /^(cpe\/offline\/motivos|onu\/portas-lan\/atualizar|onu\/historico\/atualizar)$/

let ultima: LeituraLocal | null = null
let lendo = false
let permitido = false
// Estado da permissão no navegador; 'prompt' faz a ação de campo pedir a permissão.
let estadoPermissao: PermissionState | null = null
let ultimoErro: number | null = null
let aguardando: Array<() => void> = []

/** Guarda uma leitura (também usada pelas telas que já leem o GPS). */
export function registrarLeituraLocal(pos: GeolocationPosition): void {
  const nova: LeituraLocal = {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    precisao: pos.coords.accuracy,
    em: pos.timestamp || Date.now(),
  }
  // Mais recente vence; no mesmo minuto, a mais precisa.
  if (!ultima || nova.em - ultima.em > 60_000 || nova.precisao <= ultima.precisao) ultima = nova
  permitido = true
  ultimoErro = null
}

function renovar(pedir = false): void {
  if (lendo || (!permitido && !pedir) || typeof navigator === 'undefined' || !navigator.geolocation) return
  lendo = true
  const terminar = () => {
    lendo = false
    const fila = aguardando
    aguardando = []
    fila.forEach((f) => f())
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      registrarLeituraLocal(pos)
      terminar()
    },
    (erro) => {
      ultimoErro = erro.code
      terminar()
    },
    { enableHighAccuracy: true, maximumAge: 60_000, timeout: 20_000 },
  )
}

export function ehAcaoDeCampo(caminho: string): boolean {
  const rota = caminho.split('?')[0]
  return ROTAS_CAMPO.test(rota) && !ROTAS_CONSULTA.test(rota)
}

/** Cabeçalho para a ação; em ação de campo sem leitura válida, espera o GPS até ESPERA_MAXIMA_MS. */
export async function cabecalhoLocalizacaoAcao(caminho: string, esperaMs = ESPERA_MAXIMA_MS): Promise<string | null> {
  const agora = cabecalhoLocalizacao()
  // Sem permissão ainda ('prompt'): a ação de campo abre o pedido do navegador.
  const pedir = !permitido && estadoPermissao !== 'denied'
  if (agora || !ehAcaoDeCampo(caminho) || (!permitido && !pedir)) return agora
  if (!lendo) renovar(pedir)
  if (!lendo) return null
  await new Promise<void>((resolve) => {
    const fim = () => {
      clearTimeout(relogio)
      resolve()
    }
    const relogio = setTimeout(() => {
      aguardando = aguardando.filter((f) => f !== fim)
      resolve()
    }, esperaMs)
    aguardando.push(fim)
  })
  return cabecalhoLocalizacao()
}

/** Por que a ação de campo saiu sem local (cabeçalho X-Localizacao-Motivo). */
export function motivoSemLocal(): string {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'sem-suporte'
  if (estadoPermissao === 'denied' || ultimoErro === 1) return 'negada'
  if (!permitido) return 'nao-permitida'
  if (ultimoErro === 2) return 'gps-indisponivel'
  if (ultimoErro === 3) return 'gps-sem-sinal'
  return 'sem-leitura'
}

/** Valor do cabeçalho: "lat;lng;precisão_m;idade_s", ou null. */
export function cabecalhoLocalizacao(agora = Date.now(), leitura = ultima): string | null {
  if (leitura === ultima && (!ultima || agora - ultima.em > IDADE_RENOVAR_MS)) renovar()
  if (!leitura) return null
  const idade = Math.max(0, agora - leitura.em)
  if (idade > IDADE_MAXIMA_ENVIO_MS) return null
  return `${leitura.lat.toFixed(6)};${leitura.lng.toFixed(6)};${Math.round(leitura.precisao)};${Math.round(idade / 1000)}`
}

/** Na abertura: lê o GPS só se a permissão já foi dada; renova ao voltar ao app. */
export function iniciarLocalizacaoAuditoria(): void {
  if (typeof navigator === 'undefined' || !navigator.geolocation || !navigator.permissions?.query) return
  navigator.permissions
    .query({ name: 'geolocation' })
    .then((estado) => {
      const aplicar = () => {
        estadoPermissao = estado.state
        permitido = estado.state === 'granted'
        if (permitido) renovar()
      }
      aplicar()
      estado.onchange = aplicar
    })
    .catch(() => {})
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!ultima || Date.now() - ultima.em > IDADE_RENOVAR_MS)) renovar()
  })
}

export type EstadoLocalizacao = 'permitida' | 'negada' | 'perguntar' | 'sem-suporte'

/** Estado da permissão de localização (Configurações). */
export async function estadoLocalizacao(): Promise<EstadoLocalizacao> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'sem-suporte'
  if (!navigator.permissions?.query) return permitido ? 'permitida' : 'perguntar'
  try {
    const estado = await navigator.permissions.query({ name: 'geolocation' })
    return estado.state === 'granted' ? 'permitida' : estado.state === 'denied' ? 'negada' : 'perguntar'
  } catch {
    return 'perguntar'
  }
}

/** Abre o pedido de permissão do navegador (só por toque do técnico). */
export function pedirLocalizacao(): Promise<EstadoLocalizacao> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve('sem-suporte')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        registrarLeituraLocal(pos)
        resolve('permitida')
      },
      (erro) => resolve(erro.code === erro.PERMISSION_DENIED ? 'negada' : 'permitida'),
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 20_000 },
    )
  })
}
