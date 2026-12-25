// Medidas sobre os cabos do projeto: posição no cabo, rompimento pelo OTDR e trecho em comum de uma queda.

import type { ItemProjetoDto } from '../api/client'
import { distanciaMetros } from '../pages/conexao/localizacao'
import { camadaDe, ramalDe, type Coordenada } from './projetoRede'

type Par = [number, number]

// Caixa até esta distância do traçado está no cabo.
const CAIXA_NO_CABO_M = 20
// Folga para ligar cabos do mesmo ramal e CTO ao cabo.
const LIGACAO_M = 40
// Fora destes limites, a metragem do nome é avisada: antiga ou com muita reserva.
const FATOR_MINIMO = 0.97
const FATOR_MAXIMO = 1.3
// Folga do próprio desenho, para cada lado do local.
const MARGEM_M = 10

export function comprimento(coords: Par[]): number {
  let total = 0
  for (let i = 1; i < coords.length; i++) total += distanciaMetros(...coords[i - 1], ...coords[i])
  return total
}

/** Ponto do cabo mais perto de `p`: distância até ele e metros desde o começo do traçado. */
export function projetarNoCabo(p: Par, coords: Par[]): { distancia: number; posicao: number } {
  let melhor = { distancia: Infinity, posicao: 0 }
  let acumulado = 0
  const escala = Math.cos((p[0] * Math.PI) / 180)
  for (let i = 1; i < coords.length; i++) {
    const [a, b] = [coords[i - 1], coords[i]]
    const [ax, ay] = [(a[1] - p[1]) * escala, a[0] - p[0]]
    const [dx, dy] = [(b[1] - a[1]) * escala, b[0] - a[0]]
    const l2 = dx * dx + dy * dy
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2))
    const distancia = distanciaMetros(...p, a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))
    const trecho = distanciaMetros(...a, ...b)
    if (distancia < melhor.distancia) melhor = { distancia, posicao: acumulado + t * trecho }
    acumulado += trecho
  }
  return melhor
}

/** Coordenada a `metros` do começo do traçado. */
export function pontoNaPosicao(coords: Par[], metros: number): Par {
  let resta = Math.max(0, metros)
  for (let i = 1; i < coords.length; i++) {
    const [a, b] = [coords[i - 1], coords[i]]
    const trecho = distanciaMetros(...a, ...b)
    if (trecho > 0 && resta <= trecho) {
      const t = resta / trecho
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    }
    resta -= trecho
  }
  return coords[coords.length - 1]
}

function trechoDoCabo(coords: Par[], de: number, ate: number): Par[] {
  const saida: Par[] = [pontoNaPosicao(coords, de)]
  let acumulado = 0
  for (let i = 1; i < coords.length; i++) {
    acumulado += distanciaMetros(...coords[i - 1], ...coords[i])
    if (acumulado > de && acumulado < ate) saida.push(coords[i])
  }
  return [...saida, pontoNaPosicao(coords, ate)]
}

export interface PontoNoCabo {
  nome: string
  posicao: number
  semCaixa?: boolean
}

/** CTOs, emendas, splitters e POP sobre o cabo, na ordem do traçado; pontas sem caixa entram sem nome próprio. */
export function pontosDoCabo(cabo: ItemProjetoDto, itens: ItemProjetoDto[]): PontoNoCabo[] {
  const total = comprimento(cabo.coords)
  const ramal = ramalDe(cabo.nome)
  const pontos: PontoNoCabo[] = []
  for (const item of itens) {
    const camada = camadaDe(item)
    if (item.tipo !== 'ponto' || !['ctos', 'emendas', 'splitters', 'pop'].includes(camada)) continue
    // CTO de outro ramal no mesmo poste não está neste cabo.
    if (camada === 'ctos' && ramalDe(item.nome) !== ramal) continue
    const { distancia, posicao } = projetarNoCabo(item.coords[0], cabo.coords)
    if (distancia <= CAIXA_NO_CABO_M) pontos.push({ nome: item.nome || 'Caixa sem nome', posicao })
  }
  pontos.sort((a, b) => a.posicao - b.posicao)
  if (!pontos.length || pontos[0].posicao > CAIXA_NO_CABO_M) pontos.unshift({ nome: 'Início do cabo', posicao: 0, semCaixa: true })
  if (total - pontos[pontos.length - 1].posicao > CAIXA_NO_CABO_M) pontos.push({ nome: 'Fim do cabo', posicao: total, semCaixa: true })
  return pontos
}

/** Caixa ou ponta mais perto da posição, em metros de desenho. */
export function pontoMaisPerto(pontos: PontoNoCabo[], posicao: number): { nome: string; metros: number } {
  return pontos
    .map((p) => ({ nome: p.nome, metros: Math.abs(p.posicao - posicao) }))
    .reduce((a, b) => (b.metros < a.metros ? b : a))
}

/** Metragem do nome do cabo; inclui as reservas. */
function metragemDoNome(cabo: ItemProjetoDto): number | null {
  const metros = /-(\d+)M(?:-|$)/i.exec(cabo.nome)
  return metros ? Number(metros[1]) : null
}

/** Metros de cabo além do desenho (reservas e sobras). Nome menor que o desenho: vale o desenho. */
function sobraDoCabo(cabo: ItemProjetoDto): number {
  return Math.max(0, (metragemDoNome(cabo) ?? 0) - comprimento(cabo.coords))
}

/** Metragem do nome distante do desenho; null = compatível. */
export function metragemDivergente(cabo: ItemProjetoDto): { nome: number; desenho: number } | null {
  const nome = metragemDoNome(cabo)
  const desenho = comprimento(cabo.coords)
  if (nome === null || desenho === 0) return null
  const fator = nome / desenho
  return fator < FATOR_MINIMO || fator > FATOR_MAXIMO ? { nome, desenho } : null
}

/** Parte do caminho do OTDR: de uma posição do cabo até a ponta escolhida. */
export interface TrechoOtdr {
  cabo: ItemProjetoDto
  de: number
  paraOFim: boolean
  // Posição onde o trecho acaba; sem ela, na ponta do cabo.
  ate?: number
  // Começo ou fim fora de caixa: nome para os textos.
  nomeDe?: string
  nomeAte?: string
}

const tamanhoDoTrecho = (t: TrechoOtdr) => (t.paraOFim ? (t.ate ?? comprimento(t.cabo.coords)) - t.de : t.de - (t.ate ?? 0))

/** Local da medição fora de caixa, na rota do cabo. */
export const LOCAL_DA_MEDICAO = 'Local da medição'

/** O caminho visto de uma caixa dele de volta para a origem. */
export function caminhoInverso(caminho: TrechoOtdr[], distancia: number): TrechoOtdr[] {
  const inverso: TrechoOtdr[] = []
  let antes = 0
  for (const t of caminho) {
    if (inverso.length > 0 && antes >= distancia) break
    const tamanho = tamanhoDoTrecho(t)
    const anda = Math.min(tamanho, distancia - antes)
    inverso.unshift({ cabo: t.cabo, de: t.paraOFim ? t.de + anda : t.de - anda, paraOFim: !t.paraOFim, ate: t.de, nomeAte: t.nomeDe })
    antes += tamanho
  }
  return inverso
}

export interface CaixaNoCaminho {
  nome: string
  // Metros de desenho desde a origem.
  distancia: number
}

/** Caixas do caminho, da origem em diante. Ponta sem caixa só entra no começo e no fim do caminho. */
export function caixasDoCaminho(caminho: TrechoOtdr[], itens: ItemProjetoDto[]): CaixaNoCaminho[] {
  const caixas: CaixaNoCaminho[] = []
  let antes = 0
  caminho.forEach((t, i) => {
    const tamanho = tamanhoDoTrecho(t)
    const doCabo = pontosDoCabo(t.cabo, itens)
      .map((p) => ({ ...p, distancia: t.paraOFim ? p.posicao - t.de : t.de - p.posicao }))
      .filter((p) => p.distancia >= -1 && p.distancia <= tamanho + 1)
      .sort((a, b) => a.distancia - b.distancia)
    if (t.nomeDe && !(doCabo[0]?.distancia < 1)) caixas.push({ nome: t.nomeDe, distancia: antes })
    for (const { nome, distancia, semCaixa } of doCabo) {
      const naPonta = distancia < 1 ? i === 0 : i === caminho.length - 1 && tamanho - distancia < 1
      if (semCaixa && !naPonta) continue
      if (!caixas.some((c) => c.nome === nome)) caixas.push({ nome, distancia: antes + Math.max(0, distancia) })
    }
    if (t.nomeAte && !caixas.some((c) => Math.abs(c.distancia - antes - tamanho) < 1)) caixas.push({ nome: t.nomeAte, distancia: antes + tamanho })
    antes += tamanho
  })
  return caixas
}

export interface CaboSeguinte {
  trecho: TrechoOtdr
  destino: string
}

/** Cabos que passam na ponta do caminho; quem começa nela e é do mesmo ramal vem primeiro. A fusão é o técnico que confirma. */
export function cabosSeguintes(caminho: TrechoOtdr[], itens: ItemProjetoDto[]): CaboSeguinte[] {
  const ultimo = caminho[caminho.length - 1]
  const coords = ultimo.cabo.coords
  const ponta = ultimo.paraOFim ? coords[coords.length - 1] : coords[0]
  const opcoes: (CaboSeguinte & { ordem: number })[] = []
  for (const cabo of itens) {
    if (cabo.tipo !== 'linha' || !['backbone', 'derivacao'].includes(camadaDe(cabo)) || caminho.some((t) => t.cabo === cabo)) continue
    const { distancia, posicao } = projetarNoCabo(ponta, cabo.coords)
    if (distancia > CAIXA_NO_CABO_M) continue
    const total = comprimento(cabo.coords)
    const pontos = pontosDoCabo(cabo, itens)
    const noMeio = posicao > CAIXA_NO_CABO_M && total - posicao > CAIXA_NO_CABO_M
    const outroRamal = ramalDe(cabo.nome) !== ramalDe(ultimo.cabo.nome)
    for (const paraOFim of noMeio ? [true, false] : [posicao < total / 2]) {
      const de = noMeio ? posicao : paraOFim ? 0 : total
      const destino = (paraOFim ? pontos[pontos.length - 1] : pontos[0]).nome
      opcoes.push({ trecho: { cabo, de, paraOFim }, destino, ordem: (noMeio ? 2 : 0) + (outroRamal ? 1 : 0) })
    }
  }
  return opcoes
    .sort((a, b) => a.ordem - b.ordem || a.trecho.cabo.nome.localeCompare(b.trecho.cabo.nome, 'pt-BR', { numeric: true }))
    .map(({ trecho, destino }) => ({ trecho, destino }))
}

/** Caixa do caminho com a distância em fibra conhecida: vista no traço, ou soma das leituras dos dois lados. */
export interface ReferenciaOtdr {
  distancia: number
  metros: number
}

export type Rompimento =
  | {
      ponto: Coordenada
      cabo: string
      perto: string
      pertoM: number
      // Onde o evento pode estar, conforme a posição das reservas.
      faixa: Par[][]
      faixaM: number
      entre: [string, string]
      // Fim da faixa e começo dela, em metros de desenho desde a origem.
      minimo: number
      maximo: number
      excede?: undefined
    }
  // Metros que passam do fim do caminho; `cabe`: a reserva do cabo ainda explica a diferença.
  | { excede: number; cabe: boolean }

/** Reserva dos cabos até a caixa, pela metragem do nome; null = algum cabo sem metragem. */
export function reservaAte(caminho: TrechoOtdr[], distancia: number): number | null {
  let [antes, reserva] = [0, 0]
  for (const t of caminho) {
    if (antes >= distancia) break
    if (metragemDoNome(t.cabo) === null) return null
    reserva += sobraDoCabo(t.cabo)
    antes += tamanhoDoTrecho(t)
  }
  return reserva
}

/** Local do evento do OTDR: `metros` de fibra desde o começo do caminho; `incerteza` é a da posição da origem (GPS).
    `noFim`: leitura que passa do fim mas cabe na reserva é marcada no fim. */
export function localizarRompimento(
  caminho: TrechoOtdr[],
  itens: ItemProjetoDto[],
  metros: number,
  referencia: ReferenciaOtdr | null = null,
  incerteza = 0,
  noFim = false,
): Rompimento {
  const partes: { inicio: number; tamanho: number; sobra: number; esperada: number }[] = []
  let total = 0
  for (const t of caminho) {
    const tamanho = tamanhoDoTrecho(t)
    const sobra = sobraDoCabo(t.cabo)
    partes.push({ inicio: total, tamanho, sobra, esperada: (sobra * tamanho) / (comprimento(t.cabo.coords) || 1) })
    total += tamanho
  }

  let [centro, minimo, maximo] = [0, 0, 0]
  if (referencia && metros <= referencia.metros) {
    // Antes da caixa conhecida: a sobra do trecho é a diferença medida.
    const sobra = Math.max(0, referencia.metros - referencia.distancia)
    centro = referencia.metros === 0 ? 0 : (metros * referencia.distancia) / referencia.metros
    minimo = metros - sobra
    maximo = Math.min(metros, referencia.distancia)
  } else {
    const base = referencia?.distancia ?? 0
    const fibra = metros - (referencia?.metros ?? 0)
    // Sobra já gasta até a caixa conhecida não conta de novo.
    let gasta = Math.max(0, (referencia?.metros ?? 0) - base)
    let [ateEsperado, ateMaior] = [0, 0]
    let [achouCentro, achouMinimo] = [false, false]
    for (const p of partes) {
      const fim = p.inicio + p.tamanho
      const sobra = Math.max(0, p.sobra - gasta)
      gasta = Math.max(0, gasta - p.sobra)
      if (fim <= base) continue
      const inicio = Math.max(base, p.inicio)
      const tamanho = fim - inicio
      const esperada = Math.min(sobra, (p.esperada * tamanho) / p.tamanho)
      if (!achouCentro && fibra <= ateEsperado + tamanho + esperada) {
        centro = inicio + ((fibra - ateEsperado) * tamanho) / (tamanho + esperada)
        achouCentro = true
      }
      if (!achouMinimo && fibra <= ateMaior + tamanho + sobra) {
        minimo = inicio + Math.max(0, fibra - ateMaior - sobra)
        achouMinimo = true
      }
      ateEsperado += tamanho + esperada
      ateMaior += tamanho + sobra
    }
    const cabe = fibra <= ateMaior + 1 + incerteza
    if (fibra > ateEsperado + 1 + incerteza && !(noFim && cabe)) return { excede: Math.round(fibra - ateEsperado), cabe }
    if (!achouCentro) centro = total
    if (!achouMinimo) minimo = total
    maximo = base + fibra
  }
  centro = Math.max(0, Math.min(total, centro))
  minimo = Math.max(0, Math.min(minimo, centro) - MARGEM_M - incerteza)
  maximo = Math.min(total, Math.max(maximo, centro) + MARGEM_M + incerteza)

  const naParte = (i: number, distancia: number) => {
    const t = caminho[i]
    const d = Math.max(0, Math.min(partes[i].tamanho, distancia - partes[i].inicio))
    return t.paraOFim ? t.de + d : t.de - d
  }
  const faixa = caminho.flatMap((t, i) => {
    const [a, b] = [naParte(i, minimo), naParte(i, maximo)]
    return Math.abs(b - a) < 0.5 ? [] : [trechoDoCabo(t.cabo.coords, Math.min(a, b), Math.max(a, b))]
  })
  const doPonto = Math.max(0, partes.findIndex((p) => centro <= p.inicio + p.tamanho))
  const [lat, lng] = pontoNaPosicao(caminho[doPonto].cabo.coords, naParte(doPonto, centro))
  const caixas = caixasDoCaminho(caminho, itens)
  const deReferencia = caixas.filter((c) => c.nome !== LOCAL_DA_MEDICAO)
  const perto = (deReferencia.length > 0 ? deReferencia : caixas).reduce((a, b) => (Math.abs(b.distancia - centro) < Math.abs(a.distancia - centro) ? b : a))
  const antes = caixas.filter((c) => c.distancia <= minimo).pop() ?? caixas[0]
  const depois = caixas.find((c) => c.distancia >= maximo) ?? caixas[caixas.length - 1]
  return {
    ponto: { lat, lng },
    cabo: caminho[doPonto].cabo.nome,
    perto: perto.nome,
    pertoM: Math.abs(perto.distancia - centro),
    faixa,
    faixaM: maximo - minimo,
    entre: [antes.nome, depois.nome],
    minimo,
    maximo,
  }
}

/** Metros digitados: "350", "350,5" e "1.234" (milhar, ou km com três casas: dá no mesmo). */
export function lerMetros(texto: string): number | null {
  const limpo = texto.trim()
  const valor = Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(limpo) ? limpo.replace(/\./g, '').replace(',', '.') : limpo.replace(',', '.'))
  return limpo && Number.isFinite(valor) && valor >= 0 ? valor : null
}

interface Passo {
  cabo: number
  entrada: number
  saida: number
}

/** Caminho do splitter até cada CTO do ramal, pelos cabos do próprio ramal. CTO sem ligação no desenho fica fora. */
function caminhosDoRamal(ramal: string, itens: ItemProjetoDto[]): { cabos: ItemProjetoDto[]; caminhos: Map<string, Passo[]> } {
  const doRamal = itens.filter((i) => ramalDe(i.nome) === ramal)
  const cabos = doRamal.filter((i) => i.tipo === 'linha')
  const caminhos = new Map<string, Passo[]>()
  const raiz = doRamal.find((i) => camadaDe(i) === 'splitters')
  if (!raiz) return { cabos, caminhos }
  // Entrada de cada cabo e o caminho até ela.
  const ligados = new Map<number, { entrada: number; antes: Passo[] }>()
  const soltos = new Set(cabos.keys())
  while (soltos.size > 0) {
    let melhor: { cabo: number; distancia: number; entrada: number; antes: Passo[] } | null = null
    for (const i of soltos) {
      const coords = cabos[i].coords
      const total = comprimento(coords)
      const daRaiz = projetarNoCabo(raiz.coords[0], coords)
      const opcoes = [{ cabo: i, distancia: daRaiz.distancia, entrada: daRaiz.posicao, antes: [] as Passo[] }]
      for (const [j, ligado] of ligados) {
        for (const [ponta, entrada] of [[coords[0], 0], [coords[coords.length - 1], total]] as [Par, number][]) {
          const p = projetarNoCabo(ponta, cabos[j].coords)
          opcoes.push({ cabo: i, distancia: p.distancia, entrada, antes: [...ligado.antes, { cabo: j, entrada: ligado.entrada, saida: p.posicao }] })
        }
      }
      for (const opcao of opcoes) if (!melhor || opcao.distancia < melhor.distancia) melhor = opcao
    }
    if (!melhor || melhor.distancia > LIGACAO_M) break
    ligados.set(melhor.cabo, { entrada: melhor.entrada, antes: melhor.antes })
    soltos.delete(melhor.cabo)
  }
  for (const cto of doRamal.filter((i) => camadaDe(i) === 'ctos')) {
    let melhor: { distancia: number; passos: Passo[] } | null = null
    for (const [i, ligado] of ligados) {
      const p = projetarNoCabo(cto.coords[0], cabos[i].coords)
      if (p.distancia <= LIGACAO_M && (!melhor || p.distancia < melhor.distancia)) {
        melhor = { distancia: p.distancia, passos: [...ligado.antes, { cabo: i, entrada: ligado.entrada, saida: p.posicao }] }
      }
    }
    if (melhor) caminhos.set(cto.nome, melhor.passos)
  }
  return { cabos, caminhos }
}

/** CTOs do ramal alimentadas depois do ponto do cabo, na ordem em que a fibra chega nelas. */
export function ctosDepoisDoPonto(cabo: ItemProjetoDto, ponto: Coordenada, itens: ItemProjetoDto[]): string[] {
  const ramal = ramalDe(cabo.nome)
  if (!ramal) return []
  const { cabos, caminhos } = caminhosDoRamal(ramal, itens)
  const alvo = cabos.indexOf(cabo)
  const { posicao } = projetarNoCabo([ponto.lat, ponto.lng], cabo.coords)
  const achadas: { nome: string; metros: number }[] = []
  for (const [nome, passos] of caminhos) {
    const passo = passos.find((p) => p.cabo === alvo)
    if (!passo || posicao < Math.min(passo.entrada, passo.saida) || posicao >= Math.max(passo.entrada, passo.saida)) continue
    achadas.push({ nome, metros: passos.reduce((soma, p) => soma + Math.abs(p.saida - p.entrada), 0) })
  }
  return achadas.sort((a, b) => a.metros - b.metros).map((c) => c.nome)
}

/** Partes de cabo por onde passam todas as CTOs sem sinal e nenhuma com sinal; vazio = não há trecho em comum. */
export function trechoEmComum(ramal: string, semSinal: string[], comSinal: string[], itens: ItemProjetoDto[]): Par[][] {
  const { cabos, caminhos } = caminhosDoRamal(ramal, itens)
  // CTO sem ligação no desenho não entra na conta.
  const afetados = semSinal.flatMap((nome) => (caminhos.has(nome) ? [caminhos.get(nome)!] : []))
  if (afetados.length === 0) return []
  const bons = comSinal.flatMap((nome) => caminhos.get(nome) ?? [])
  const partes: Par[][] = []
  for (const primeiro of afetados[0]) {
    const sentido = Math.sign(primeiro.saida - primeiro.entrada)
    const nesteCabo = (p: Passo) => p.cabo === primeiro.cabo && Math.sign(p.saida - p.entrada) === sentido
    const extensoes = afetados.map((c) => c.find(nesteCabo)).map((p) => (p ? Math.abs(p.saida - p.entrada) : 0))
    const fim = Math.min(...extensoes)
    const inicio = Math.max(0, ...bons.filter(nesteCabo).map((p) => Math.abs(p.saida - p.entrada)))
    if (fim - inicio < 1) continue
    const [a, b] = [primeiro.entrada + sentido * inicio, primeiro.entrada + sentido * fim]
    partes.push(trechoDoCabo(cabos[primeiro.cabo].coords, Math.min(a, b), Math.max(a, b)))
  }
  return partes
}
