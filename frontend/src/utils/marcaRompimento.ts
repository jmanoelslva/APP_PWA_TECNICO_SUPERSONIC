// Rompimento marcado no mapa: textos da janela e da mensagem.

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
}

/** Metros inteiros: "1.234 m". Em km a leitura do OTDR perderia precisão. */
export const metrosExatos = (metros: number) => `${Math.round(metros).toLocaleString('pt-BR')} m`

// Ponta sem caixa: "do fim do cabo", não "de Fim do cabo".
const PONTA = /^(Início|Fim) do cabo$/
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

export function mensagemRompimento({ ponto, cabo, texto, textoFaixa }: MarcaRompimento): string {
  return ['Rompimento aproximado', `Cabo: ${cabo}`, texto, textoFaixa, `https://www.google.com/maps/search/?api=1&query=${ponto.lat.toFixed(6)},${ponto.lng.toFixed(6)}`].join('\n')
}
