// Rede óptica: CTOs do mesmo ramal que perderam sinal juntas e o trecho de cabo em comum.

import type { CpeDto, DpDto, ItemProjetoDto, MotivoOfflineDto } from '../api/client'
import { trechoEmComum } from './cabosRede'
import { motivoOffline } from './motivoOffline'
import { instanteDaQueda } from './offline'
import { ramalDe } from './projetoRede'

const JANELA_RECENTE_MS = 12 * 3600_000
// Quedas da mesma causa chegam juntas.
const JANELA_JUNTAS_MS = 30 * 60_000
// CTO caída: quase todos sem conexão (contrato parado conta como ativo no Controllr).
const PARTE_CAIDA = 0.7
const PARTE_COM_SINAL = 0.5
const MINIMO_CTOS = 2

export interface QuedaFibra {
  ramal: string
  ctos: string[]
  clientes: number
  desde: number
  // Todas as CTOs do ramal com cliente caíram: a falha pode estar antes do splitter.
  ramalInteiro: boolean
  trechos: [number, number][][]
}

interface CtoCaida {
  dp: DpDto
  cpes: CpeDto[]
}

function ctosCaidas(cpes: CpeDto[], dps: DpDto[], agora: number): Map<string, CtoCaida[]> {
  const porCto = new Map<number, CpeDto[]>()
  for (const cpe of cpes) if (cpe.dp_pk != null) porCto.set(cpe.dp_pk, [...(porCto.get(cpe.dp_pk) ?? []), cpe])
  const ramais = new Map<string, CtoCaida[]>()
  for (const dp of dps) {
    const offline = porCto.get(dp.pk) ?? []
    const ramal = ramalDe(dp.name)
    if (!ramal || !dp.ativos || offline.length < dp.ativos * PARTE_CAIDA) continue
    const recentes = offline.filter((c) => c.username && agora - (instanteDaQueda(c) ?? 0) <= JANELA_RECENTE_MS)
    if (recentes.length > 0) ramais.set(ramal, [...(ramais.get(ramal) ?? []), { dp, cpes: recentes }])
  }
  for (const [ramal, ctos] of ramais) if (ctos.length < MINIMO_CTOS) ramais.delete(ramal)
  return ramais
}

/** PPPoE que vale consultar: só os das CTOs caídas em ramal com mais de uma. */
export function usuariosParaConferir(cpes: CpeDto[], dps: DpDto[], agora: number = Date.now()): string[] {
  return [...ctosCaidas(cpes, dps, agora).values()].flat().flatMap((c) => c.cpes.map((cpe) => cpe.username!))
}

/** Perda de sinal óptico; ONU desligada (DGI) não conta. */
function perdeuSinal(dto: MotivoOfflineDto | undefined, agora: number): boolean {
  const causa = `${dto?.coletor?.causa ?? ''} ${dto?.onu?.last_down_reason ?? ''}`
  if (/dying|\bdgi\b/i.test(causa)) return false
  const tipo = motivoOffline(dto, agora)?.tipo
  return tipo === 'pon' || tipo === 'sinal'
}

export function quedasDeFibra(
  cpes: CpeDto[],
  dps: DpDto[],
  motivos: Map<string, MotivoOfflineDto>,
  itens: ItemProjetoDto[],
  agora: number = Date.now(),
): QuedaFibra[] {
  const offlinePorCto = new Map<number, number>()
  for (const c of cpes) if (c.dp_pk != null) offlinePorCto.set(c.dp_pk, (offlinePorCto.get(c.dp_pk) ?? 0) + 1)
  const quedas: QuedaFibra[] = []
  for (const [ramal, caidas] of ctosCaidas(cpes, dps, agora)) {
    const semSinal = caidas
      .map(({ dp, cpes: recentes }) => {
        const comPerda = recentes.filter((c) => perdeuSinal(motivos.get(c.username!), agora))
        const instantes = comPerda.map((c) => instanteDaQueda(c)!).sort((a, b) => a - b)
        return { dp, total: recentes.length, clientes: comPerda.length, desde: instantes[Math.floor(instantes.length / 2)] }
      })
      .filter((c) => c.clientes > 0 && c.clientes >= c.total / 2)
      .sort((a, b) => a.desde - b.desde)
    // Maior grupo que caiu dentro da mesma janela.
    let grupo: typeof semSinal = []
    for (const primeira of semSinal) {
      const juntas = semSinal.filter((c) => c.desde >= primeira.desde && c.desde - primeira.desde <= JANELA_JUNTAS_MS)
      if (juntas.length > grupo.length) grupo = juntas
    }
    if (grupo.length < MINIMO_CTOS) continue
    const doRamal = dps.filter((dp) => ramalDe(dp.name) === ramal && dp.ativos)
    const comSinal = doRamal.filter((dp) => (offlinePorCto.get(dp.pk) ?? 0) <= dp.ativos! * PARTE_COM_SINAL)
    const nomes = grupo.map((c) => c.dp.name).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
    quedas.push({
      ramal,
      ctos: nomes,
      clientes: grupo.reduce((soma, c) => soma + c.clientes, 0),
      desde: grupo[0].desde,
      ramalInteiro: grupo.length === doRamal.length,
      trechos: trechoEmComum(ramal, nomes, comSinal.map((dp) => dp.name), itens),
    })
  }
  return quedas.sort((a, b) => b.clientes - a.clientes)
}
