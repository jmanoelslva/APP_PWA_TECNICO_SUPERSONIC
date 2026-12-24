// Projeto da rede (KMZ do servidor): camadas, ramal e comparação com o Controllr.

import type { DpDto, ItemProjetoDto } from '../api/client'
import { distanciaMetros, formatarDistancia } from '../pages/conexao/localizacao'
import { corMaisProxima } from './coresFibra'

export type CamadaRede =
  | 'backbone' | 'derivacao' | 'emendas' | 'splitters' | 'reservas' | 'pop' | 'areas' | 'ctos' | 'outros'

export interface Coordenada {
  lat: number
  lng: number
}

// Ordem da janela de camadas. "ctos" não entra: valem as do Controllr.
export const CAMADAS_REDE: { chave: CamadaRede; rotulo: string; item: string }[] = [
  { chave: 'backbone', rotulo: 'Backbone', item: 'Cabo de backbone' },
  { chave: 'derivacao', rotulo: 'Derivação', item: 'Cabo de derivação' },
  { chave: 'emendas', rotulo: 'Emendas', item: 'Caixa de emenda' },
  { chave: 'splitters', rotulo: 'Splitters', item: 'Splitter de 1º nível' },
  { chave: 'reservas', rotulo: 'Reservas', item: 'Reserva de cabo' },
  { chave: 'pop', rotulo: 'POP', item: 'POP' },
  { chave: 'areas', rotulo: 'Áreas', item: 'Área de atendimento' },
  { chave: 'outros', rotulo: 'Outros', item: 'Outro item do projeto' },
]

const POR_PASTA: Record<string, CamadaRede> = {
  BACKBONE: 'backbone',
  DERIVACAO: 'derivacao',
  CEO: 'emendas',
  CAIXA_DE_EMENDA: 'emendas',
  SPLITTER_1_NIVEL: 'splitters',
  RESERVAS: 'reservas',
  POP: 'pop',
  AREA_DE_ATENDIMENTO: 'areas',
  CTO: 'ctos',
}

export function camadaDe(item: ItemProjetoDto): CamadaRede {
  return POR_PASTA[item.pasta.toUpperCase()] ?? 'outros'
}

/** Nome sem espaço, hífen ou ponto, em minúsculas: "vsj cto 1.3" acha VSJ-CTO-1.3. */
export function normalizarNome(texto: string): string {
  return texto.toLowerCase().replace(/[\s\-_.]/g, '')
}

/** Ramal pelo nome: SPE-CTO1.4, SPE-H01-12FO-1200M e SPE-SPL-H01 → "SPE-H1". */
export function ramalDe(nome: string | null | undefined): string | null {
  const m = /^([A-Z]+)-(?:CTO-?(\d+)\.|(?:SPL-)?H(\d+)(?![\d]))/i.exec(nome ?? '')
  return m ? `${m[1].toUpperCase()}-H${Number(m[2] ?? m[3])}` : null
}

/** "Cabo de derivação · 12 fibras · 1200 m", com o que o nome do cabo informa. */
export function resumoDoItem(item: ItemProjetoDto): string {
  const camada = camadaDe(item)
  const partes = [camada === 'ctos' ? 'CTO' : CAMADAS_REDE.find((c) => c.chave === camada)!.item]
  if (item.tipo === 'linha') {
    const fibras = /(\d+)FO\b/i.exec(item.nome)
    const metros = /-(\d+)M(?:-|$)/i.exec(item.nome)
    if (fibras) partes.push(`${Number(fibras[1])} fibras`)
    if (metros) partes.push(`${Number(metros[1])} m`)
  }
  return partes.join(' · ')
}

export interface Divergencias {
  soNoProjeto: ItemProjetoDto[]
  soNoControllr: DpDto[]
}

/** CTOs que existem em só um dos lados, pelo nome. Lista vazia do Controllr não compara nada. */
export function compararCtos(itens: ItemProjetoDto[], dps: DpDto[]): Divergencias {
  const ctos = itens.filter((i) => camadaDe(i) === 'ctos')
  if (dps.length === 0 || ctos.length === 0) return { soNoProjeto: [], soNoControllr: [] }
  const noControllr = new Set(dps.map((dp) => normalizarNome(dp.name)))
  const noProjeto = new Set(ctos.map((i) => normalizarNome(i.nome)))
  return {
    soNoProjeto: ctos.filter((i) => !noControllr.has(normalizarNome(i.nome))),
    soNoControllr: dps.filter((dp) => !noProjeto.has(normalizarNome(dp.name))),
  }
}

// Mesmo limite do servidor ao gravar a posição.
const POSICAO_DIFERENTE_M = 1
const MESMO_LUGAR_M = 20
const LONGE_DO_CABO_M = 20

export interface DiferencaCto {
  dp: DpDto
  textos: string[]
}

/** CTOs dos dois lados com posição, capacidade ou cor diferente. Sem cor no KMZ = branco. */
export function diferencasCtos(itens: ItemProjetoDto[], dps: DpDto[]): DiferencaCto[] {
  const projeto = new Map(itens.filter((i) => camadaDe(i) === 'ctos').map((i) => [normalizarNome(i.nome), i]))
  const saida: DiferencaCto[] = []
  for (const dp of dps) {
    const item = projeto.get(normalizarNome(dp.name))
    if (!item) continue
    const textos: string[] = []
    if (dp.lat == null || dp.lng == null) textos.push('Sem posição no Controllr')
    else {
      const metros = distanciaMetros(...item.coords[0], dp.lat, dp.lng)
      if (metros > POSICAO_DIFERENTE_M) textos.push(`Posição: ${formatarDistancia(metros)} de diferença`)
    }
    const capacidades = [...(item.descricao ?? '').matchAll(/SPL\s*1:(\d+)/gi)].map((m) => Number(m[1]))
    if (dp.limite != null && capacidades.length > 0 && !capacidades.includes(dp.limite)) {
      textos.push(`Portas: ${capacidades[0]} no projeto, ${dp.limite} no Controllr`)
    }
    const [corProjeto, corControllr] = [corMaisProxima(item.cor || '#ffffff'), corMaisProxima(dp.cor)]
    if (corControllr && corProjeto && corControllr.nome !== corProjeto.nome) {
      textos.push(`Fibra: ${corProjeto.nome} no projeto, ${corControllr.nome} no Controllr`)
    }
    if (textos.length > 0) saida.push({ dp, textos })
  }
  return saida.sort((a, b) => a.dp.name.localeCompare(b.dp.name, 'pt-BR', { numeric: true }))
}

/** Nome trocado no Controllr: uma CTO só de cada lado, no mesmo lugar, sem outra candidata por perto. */
export function ctosRenomeadas({ soNoProjeto, soNoControllr }: Divergencias): { item: ItemProjetoDto; dp: DpDto; metros: number }[] {
  const pares = soNoProjeto.flatMap((item) =>
    soNoControllr.flatMap((dp) => {
      if (dp.lat == null || dp.lng == null) return []
      const metros = distanciaMetros(...item.coords[0], dp.lat, dp.lng)
      return metros <= MESMO_LUGAR_M ? [{ item, dp, metros }] : []
    }),
  )
  return pares.filter((p) => pares.filter((o) => o.item === p.item || o.dp === p.dp).length === 1)
}

/** Metros do ponto até o cabo (plano local; os trechos são curtos). */
function metrosAteCabo(lat: number, lng: number, coords: [number, number][]): number {
  const escalaLng = 111320 * Math.cos((lat * Math.PI) / 180)
  const plano = coords.map(([a, b]) => [(b - lng) * escalaLng, (a - lat) * 111320])
  let menor = Infinity
  for (let i = 1; i < plano.length; i++) {
    const [x1, y1] = plano[i - 1]
    const [dx, dy] = [plano[i][0] - x1, plano[i][1] - y1]
    const tamanho = dx * dx + dy * dy
    const t = tamanho === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / tamanho))
    menor = Math.min(menor, Math.hypot(x1 + t * dx, y1 + t * dy))
  }
  return menor
}

/** CTOs do Controllr a mais de 20 m de qualquer cabo do projeto. */
export function ctosLongeDoCabo(itens: ItemProjetoDto[], dps: DpDto[]): { dp: DpDto; metros: number }[] {
  const cabos = itens.filter((i) => i.tipo === 'linha')
  if (cabos.length === 0) return []
  return dps.flatMap((dp) => {
    if (dp.lat == null || dp.lng == null) return []
    const metros = Math.min(...cabos.map((c) => metrosAteCabo(dp.lat!, dp.lng!, c.coords)))
    return metros > LONGE_DO_CABO_M ? [{ dp, metros }] : []
  })
}

const NOME_CEO = /^([A-Z]{2,6})-CEO-(\d{1,3})$/

/** "spe-ceo-18" → "SPE-CEO-18"; null fora do padrão. */
export function nomeCeoValido(texto: string): string | null {
  const nome = texto.trim().toUpperCase()
  return NOME_CEO.test(nome) ? nome : null
}

/** Próximo número livre na localidade da CEO mais perto do ponto. */
export function sugerirNomeCeo(itens: ItemProjetoDto[], perto: Coordenada | null): string {
  const ceos = itens.filter((i) => camadaDe(i) === 'emendas' && nomeCeoValido(i.nome))
  if (!perto || ceos.length === 0) return ''
  const vizinha = ceos.reduce((a, b) =>
    distanciaMetros(...a.coords[0], perto.lat, perto.lng) <= distanciaMetros(...b.coords[0], perto.lat, perto.lng) ? a : b,
  )
  const sigla = vizinha.nome.toUpperCase().split('-')[0]
  const numeros = ceos.map((i) => NOME_CEO.exec(i.nome.toUpperCase())!).filter((m) => m[1] === sigla).map((m) => Number(m[2]))
  return `${sigla}-CEO-${String(Math.max(...numeros) + 1).padStart(2, '0')}`
}

/** Itens do projeto pelo nome, sem as CTOs (a busca já traz as do Controllr). */
export function buscarNoProjeto(itens: ItemProjetoDto[], busca: string, limite = 5): ItemProjetoDto[] {
  const termo = normalizarNome(busca.trim())
  if (termo.length < 2) return []
  return itens.filter((i) => camadaDe(i) !== 'ctos' && normalizarNome(i.nome).includes(termo)).slice(0, limite)
}

/** Ponto do item para centralizar e traçar rota; no cabo, o vértice do meio. */
export function pontoDoItem(item: ItemProjetoDto): Coordenada {
  const [lat, lng] = item.coords[Math.floor((item.coords.length - 1) / 2)]
  return { lat, lng }
}

/** Nome corrido ("spe cto 3.7") ou só as partes ("spe 3.7"). */
export function nomeCombina(nome: string, busca: string): boolean {
  if (normalizarNome(nome).includes(normalizarNome(busca))) return true
  // "SPE-CTO1.1": o número também vale como parte.
  const partes = nome.toLowerCase().replace(/cto(?=\d)/, 'cto ').split(/[\s\-_]+/)
  return busca.trim().toLowerCase().split(/[\s\-_]+/).every((p) => partes.some((parte) => parte.startsWith(p)))
}
