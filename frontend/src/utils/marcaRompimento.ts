// Rompimento marcado no mapa: textos da janela e da mensagem.

import { distanciaMetros } from '../pages/conexao/localizacao'
import type { Rompimento } from './cabosRede'
import type { Coordenada } from './projetoRede'

export interface MarcaRompimento {
  ponto: Coordenada
  faixa: [number, number][][]
  cabo: string
  texto: string
  textoFaixa: string
  perto: string
  pertoM: number
  aviso?: string
  // Onde o técnico mediu, quando não foi numa caixa.
  medidoEm?: Coordenada
  // Registro criado a partir desta marca.
  registro?: number
}

const CHAVE_MARCAS = 'supersonic-rompimentos-marcados'
// Marca nova a menos disto de outra é a mesma, medida de novo.
const MESMO_LOCAL_M = 15

/** Marcas do mapa: ficam até apagar ou fechar o app, para achar o segundo rompimento depois de reparar o primeiro. */
export function lerMarcas(): MarcaRompimento[] {
  try {
    const salvas = JSON.parse(sessionStorage.getItem(CHAVE_MARCAS) ?? '[]')
    return Array.isArray(salvas) ? salvas : []
  } catch {
    return []
  }
}

export function guardarMarcas(marcas: MarcaRompimento[]): void {
  try {
    sessionStorage.setItem(CHAVE_MARCAS, JSON.stringify(marcas))
  } catch {
    // sem armazenamento: valem só nesta tela
  }
}

/** Registro concluído ou excluído: a marca sai do mapa. */
export function soltarMarca(registro: number): void {
  const marcas = lerMarcas()
  if (marcas.some((m) => m.registro === registro)) guardarMarcas(marcas.filter((m) => m.registro !== registro))
}

/** Junta as marcas novas às anteriores; a repetida no mesmo local do cabo substitui, salvo se já registrada. */
export function juntarMarcas(anteriores: MarcaRompimento[], novas: MarcaRompimento[]): MarcaRompimento[] {
  const mesmoLocal = (a: MarcaRompimento, b: MarcaRompimento) =>
    a.cabo === b.cabo && distanciaMetros(a.ponto.lat, a.ponto.lng, b.ponto.lat, b.ponto.lng) < MESMO_LOCAL_M
  return [...anteriores.filter((a) => a.registro !== undefined || !novas.some((n) => mesmoLocal(a, n))), ...novas]
}

/** Metros inteiros: "1.234 m". Em km a leitura do OTDR perderia precisão. */
export const metrosExatos = (metros: number) => `${Math.round(metros).toLocaleString('pt-BR')} m`

// Ponta sem caixa: "do fim do cabo", não "de Fim do cabo".
const PONTA = /^((Início|Fim) do cabo|Local da medição)$/
const semMaiuscula = (nome: string) => (PONTA.test(nome) ? `o ${nome.toLowerCase()}` : nome)
const de = (nome: string) => (PONTA.test(nome) ? `do ${nome.toLowerCase()}` : `de ${nome}`)
export const para = (nome: string) => (PONTA.test(nome) ? `Até o ${nome.toLowerCase()}` : `Para ${nome}`)

export function criarMarca(local: Extract<Rompimento, { ponto: Coordenada }>, metros: number, origem: string): MarcaRompimento {
  const [antes, depois] = local.entre
  return {
    perto: local.perto,
    pertoM: Math.round(local.pertoM),
    ponto: local.ponto,
    faixa: local.faixa,
    cabo: local.cabo,
    texto: `${metrosExatos(metros)} ${de(origem)} · a ${metrosExatos(local.pertoM)} ${de(local.perto)}`,
    textoFaixa: `Faixa provável: ${metrosExatos(local.faixaM)}, ${antes === depois ? `perto ${de(antes)}` : `entre ${semMaiuscula(antes)} e ${semMaiuscula(depois)}`}`,
  }
}

export function mensagemRompimento({ ponto, cabo, texto, textoFaixa, aviso }: MarcaRompimento): string {
  return ['Rompimento aproximado', `Cabo: ${cabo}`, texto, textoFaixa, ...(aviso ? [aviso] : []), `https://www.google.com/maps/search/?api=1&query=${ponto.lat.toFixed(6)},${ponto.lng.toFixed(6)}`].join('\n')
}
