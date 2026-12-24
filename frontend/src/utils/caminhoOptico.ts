// Dados do cliente ou da CTO para a calculadora de potência: sinal, distância, potência da PON e splitters.

import { buscarCpe, buscarHistoricoSinal, buscarOnu, listarDps, type CpeDto, type DpDto, type ItemProjetoDto, type OnuDto } from '../api/client'
import { PERDA_SPLITTER } from './potenciaOptica'
import { camadaDe, ramalDe } from './projetoRede'

export interface CaminhoLido {
  potenciaOlt: number | null
  splitter1: string | null
  splitter2: string | null
  distanciaKm: number | null
  lido: number | null
}

// Clientes consultados na CTO até achar um com distância medida.
const CLIENTES_POR_CTO = 3

/** 1º nível pelo splitter do ramal no projeto; 2º pela capacidade da CTO no Controllr. */
export function splittersDaCto(nome: string | null | undefined, dps: DpDto[], itens: ItemProjetoDto[]): Pick<CaminhoLido, 'splitter1' | 'splitter2'> {
  const valido = (razao: string | number | null | undefined) => (razao != null && `1:${razao}` in PERDA_SPLITTER ? `1:${razao}` : null)
  const ramal = ramalDe(nome)
  const primeiro = ramal == null ? undefined : itens.find((i) => camadaDe(i) === 'splitters' && ramalDe(i.nome) === ramal)
  return {
    splitter1: valido(/\b1:(\d+)/.exec(primeiro?.descricao ?? '')?.[1]),
    splitter2: valido(dps.find((d) => d.name === nome)?.limite),
  }
}

/** O que falta conferir à mão, na ordem dos campos da tela. */
export function camposSemDado(c: CaminhoLido, comSinal: boolean): string[] {
  return [
    c.potenciaOlt == null && 'potência da PON',
    c.splitter1 == null && 'splitter 1',
    c.splitter2 == null && 'splitter 2',
    c.distanciaKm == null && 'distância',
    comSinal && c.lido == null && 'sinal na ONU',
  ].filter((x): x is string => Boolean(x))
}

async function onuDe(cpe: CpeDto): Promise<OnuDto | null> {
  if (!cpe.username) return null
  return (await buscarOnu({ username: cpe.username })).results[0] ?? null
}

async function medidasDaOnu(onu: OnuDto | null): Promise<Pick<CaminhoLido, 'potenciaOlt' | 'distanciaKm' | 'lido'>> {
  let potenciaOlt = onu?.olt_omddm_tx_power ?? null
  // Sem o TX no Controllr, vale o da PON lido pelo Coletor.
  if (potenciaOlt == null && onu?.sn) potenciaOlt = (await buscarHistoricoSinal(onu.sn, 1).catch(() => null))?.pon?.tx ?? null
  return { potenciaOlt, distanciaKm: onu?.distance || null, lido: onu?.omddm_rx_power ?? null }
}

export async function caminhoDoCliente(cpePk: number, itens: Promise<ItemProjetoDto[]>): Promise<{ cto: string | null; caminho: CaminhoLido }> {
  const cpe = (await buscarCpe({ cpe_pk: cpePk })).results[0]
  if (!cpe) throw new Error('Conexão não encontrada.')
  const [medidas, dps, projeto] = await Promise.all([
    onuDe(cpe).then(medidasDaOnu),
    listarDps().then((r) => r.results).catch(() => []),
    itens.catch(() => []),
  ])
  return { cto: cpe.dp_name || null, caminho: { ...medidas, ...splittersDaCto(cpe.dp_name, dps, projeto) } }
}

export async function caminhoDaCto(dp: DpDto, itens: Promise<ItemProjetoDto[]>): Promise<CaminhoLido> {
  const [medidas, projeto] = await Promise.all([medidasNaCto(dp.pk), itens.catch(() => [])])
  // O sinal é do cliente consultado, não da CTO.
  return { ...medidas, lido: null, ...splittersDaCto(dp.name, [dp], projeto) }
}

async function medidasNaCto(dpPk: number) {
  const { results } = await buscarCpe({ dp_pk: dpPk })
  for (const cpe of results.filter((c) => c.username).slice(0, CLIENTES_POR_CTO)) {
    const onu = await onuDe(cpe).catch(() => null)
    if (onu?.distance) return medidasDaOnu(onu)
  }
  return medidasDaOnu(null)
}
