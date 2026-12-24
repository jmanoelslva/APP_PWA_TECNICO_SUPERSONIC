// Medidas sobre os cabos do projeto: posição no cabo, rompimento pelo OTDR e trecho em comum de uma queda.

import type { ItemProjetoDto } from '../api/client'
import { distanciaMetros } from '../pages/conexao/localizacao'
import { camadaDe, ramalDe, type Coordenada } from './projetoRede'

type Par = [number, number]

// Caixa até esta distância do traçado está no cabo.
const CAIXA_NO_CABO_M = 20
// Folga para ligar cabos do mesmo ramal e CTO ao cabo.
const LIGACAO_M = 40
// Acima disso o nome do cabo não descreve o traçado (trecho dividido, metragem antiga).
const FATOR_MAXIMO = 1.3

export function comprimento(coords: Par[]): number {
  let total = 0
  for (let i = 1; i < coords.length; i++) total += distanciaMetros(...coords[i - 1], ...coords[i])
  return total
}

/** Ponto do cabo mais perto de `p`: distância até ele e metros desde o começo do traçado. */
function projetarNoCabo(p: Par, coords: Par[]): { distancia: number; posicao: number } {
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
function pontoNaPosicao(coords: Par[], metros: number): Par {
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
  if (!pontos.length || pontos[0].posicao > CAIXA_NO_CABO_M) pontos.unshift({ nome: 'Início do cabo', posicao: 0 })
  if (total - pontos[pontos.length - 1].posicao > CAIXA_NO_CABO_M) pontos.push({ nome: 'Fim do cabo', posicao: total })
  return pontos
}

/** Metros de cabo por metro de desenho (sobras e reservas), pela metragem do nome. */
export function fatorDoCabo(cabo: ItemProjetoDto): number {
  const metros = /-(\d+)M(?:-|$)/i.exec(cabo.nome)
  const desenho = comprimento(cabo.coords)
  if (!metros || desenho === 0) return 1
  const fator = Number(metros[1]) / desenho
  return fator > 1 && fator <= FATOR_MAXIMO ? fator : 1
}

export type Rompimento =
  | { ponto: Coordenada; perto: string; pertoM: number; excede?: undefined }
  // Metros que passam do fim do cabo nesse sentido.
  | { excede: number }

/** Local do evento do OTDR: `metros` de fibra a partir de um ponto do cabo, no sentido escolhido. */
export function localizarRompimento(
  cabo: ItemProjetoDto,
  pontos: PontoNoCabo[],
  origem: PontoNoCabo,
  paraOFim: boolean,
  metros: number,
): Rompimento {
  const total = comprimento(cabo.coords)
  const fator = fatorDoCabo(cabo)
  const disponivel = (paraOFim ? total - origem.posicao : origem.posicao) * fator
  if (metros > disponivel + 1) return { excede: Math.round(metros - disponivel) }
  const posicao = origem.posicao + (paraOFim ? 1 : -1) * (metros / fator)
  const [lat, lng] = pontoNaPosicao(cabo.coords, posicao)
  const perto = pontos.reduce((a, b) => (Math.abs(b.posicao - posicao) < Math.abs(a.posicao - posicao) ? b : a))
  return { ponto: { lat, lng }, perto: perto.nome, pertoM: Math.abs(perto.posicao - posicao) }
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
