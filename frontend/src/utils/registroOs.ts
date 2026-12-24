// Causa, solução, roteiro e material da OS, e o texto da finalização.

import type { ItemMaterial, OsAnterior, RegistroOs } from '../api/campo'
import type { ItemFechamento, SituacaoFechamento } from './fechamentoOs'
import { ehImagem, type AnexoDoChamado } from './anexos'
import { ehRetirada } from './fechamentoOs'
import { quandoOs } from './minhasOs'
import { textoRecolhidos } from './recolhidos'

export const REGISTRO_VAZIO: RegistroOs = { causa: null, solucao: null, material: [], roteiro: {}, conferencia: {} }

export const SOLUCOES: Record<string, string[]> = {
  'Drop rompido': ['Drop trocado', 'Drop emendado', 'Conector refeito'],
  Conector: ['Conector refeito', 'Conector limpo', 'Drop trocado'],
  ONU: ['ONU trocada', 'ONU reiniciada', 'ONU reconfigurada'],
  Fonte: ['Fonte trocada', 'Tomada trocada'],
  Roteador: ['Roteador configurado', 'Roteador trocado', 'Cabo de rede trocado'],
  CTO: ['Porta trocada', 'Adaptador limpo', 'Adaptador trocado'],
  Outra: ['Orientação ao cliente', 'Sem defeito encontrado', 'Encaminhado ao escritório'],
}
export const CAUSAS = Object.keys(SOLUCOES)

// O que verificar quando a mesma causa volta.
const VERIFICAR: Record<string, string> = {
  'Drop rompido': 'Verificar o percurso do drop.',
  Conector: 'Verificar o drop inteiro.',
  ONU: 'Verificar a fonte e a tomada.',
  Fonte: 'Verificar a rede elétrica da casa.',
  Roteador: 'Verificar o cabeamento e o sinal do Wi-Fi.',
  CTO: 'Verificar a CTO e o cabo.',
}

export type TipoServico = 'instalacao' | 'radio' | 'troca' | 'retirada' | 'viabilidade' | 'suporte'

export function tipoServico(servico?: string | null): TipoServico {
  const nome = servico ?? ''
  if (ehRetirada(nome)) return 'retirada'
  if (/viabilidade/i.test(nome)) return 'viabilidade'
  if (/instala/i.test(nome)) return /r[áa]dio/i.test(nome) ? 'radio' : 'instalacao'
  if (/troca de equip|troca de onu|troca de roteador/i.test(nome)) return 'troca'
  return 'suporte'
}

/** Só há causa onde há defeito. */
export const pedeCausa = (servico?: string | null) => ['suporte', 'troca'].includes(tipoServico(servico))

/** Material só onde se instala, troca ou conserta. */
export const usaMaterial = (servico?: string | null) => !['retirada', 'viabilidade'].includes(tipoServico(servico))

// ------------------------------------------------------------------ roteiro

interface PassoRoteiro {
  chave: string
  rotulo: string
  // Foto anexada ao chamado, consulta do app ou marcação do técnico.
  como: 'foto' | 'manual' | 'cto' | 'onu' | 'local'
}

const CTO: PassoRoteiro = { chave: 'cto', rotulo: 'CTO e porta gravadas', como: 'cto' }
const ONU: PassoRoteiro = { chave: 'onu', rotulo: 'ONU autorizada', como: 'onu' }
const LOCAL: PassoRoteiro = { chave: 'local', rotulo: 'Localização da casa', como: 'local' }
const WIFI: PassoRoteiro = { chave: 'wifi', rotulo: 'Wi-Fi configurado e testado', como: 'manual' }
const VELOCIDADE: PassoRoteiro = { chave: 'foto_velocidade', rotulo: 'Foto do teste de velocidade', como: 'foto' }

const ROTEIROS: Partial<Record<TipoServico, { titulo: string; obrigatorio: boolean; passos: PassoRoteiro[] }>> = {
  instalacao: {
    titulo: 'Roteiro da instalação',
    obrigatorio: true,
    passos: [
      CTO,
      { chave: 'foto_cto', rotulo: 'Foto da CTO com o drop', como: 'foto' },
      ONU,
      { chave: 'foto_onu', rotulo: 'Foto da ONU instalada', como: 'foto' },
      WIFI,
      VELOCIDADE,
      LOCAL,
    ],
  },
  radio: {
    titulo: 'Roteiro da instalação a rádio',
    obrigatorio: false,
    passos: [
      { chave: 'foto_antena', rotulo: 'Foto da antena instalada', como: 'foto' },
      { chave: 'alinhamento', rotulo: 'Antena alinhada e sinal conferido', como: 'manual' },
      WIFI,
      VELOCIDADE,
      LOCAL,
    ],
  },
  troca: {
    titulo: 'Roteiro da troca',
    obrigatorio: false,
    passos: [
      { chave: 'antigo', rotulo: 'Equipamento antigo recolhido', como: 'manual' },
      { chave: 'foto_onu', rotulo: 'Foto do equipamento novo', como: 'foto' },
      WIFI,
    ],
  },
  retirada: {
    titulo: 'Roteiro da retirada',
    obrigatorio: false,
    passos: [
      { chave: 'antigo', rotulo: 'Equipamento recolhido', como: 'manual' },
      { chave: 'foto_equipamento', rotulo: 'Foto do equipamento', como: 'foto' },
      { chave: 'drop', rotulo: 'Drop retirado da CTO', como: 'manual' },
    ],
  },
}

export interface ItemRoteiro extends PassoRoteiro {
  situacao: SituacaoFechamento
  detalhe: string
}

export interface Roteiro {
  titulo: string
  obrigatorio: boolean
  itens: ItemRoteiro[]
}

/** Roteiro do serviço; CTO, ONU e localização vêm das consultas do "Antes de finalizar". */
export function montarRoteiro(
  servico: string | null | undefined,
  feitos: RegistroOs['roteiro'],
  conferidos: ItemFechamento[],
  rx: number | null | undefined,
): Roteiro | null {
  const modelo = ROTEIROS[tipoServico(servico)]
  if (!modelo) return null
  const falta = modelo.obrigatorio ? 'Obrigatória para finalizar' : ''
  const itens = modelo.passos.map((passo): ItemRoteiro => {
    if (passo.como === 'foto' || passo.como === 'manual') {
      const feito = feitos[passo.chave]
      const obrigatorio = passo.como === 'manual' ? falta.replace('Obrigatória', 'Obrigatório') : falta
      return { ...passo, situacao: feito ? 'ok' : 'pendente', detalhe: quandoOs(feito?.em) ?? (obrigatorio || 'Não registrado') }
    }
    const item = conferidos.find((i) => i.chave === (passo.como === 'local' ? 'endereco' : passo.como))
    if (!item) return { ...passo, situacao: 'falha', detalhe: 'Não foi possível consultar' }
    if (passo.como === 'onu' && item.situacao === 'ok' && rx != null) {
      return { ...passo, situacao: 'ok', detalhe: `Sinal ${rx.toFixed(1).replace('.', ',').replace('-', '−')} dBm` }
    }
    return { ...passo, situacao: item.situacao, detalhe: passo.como === 'local' && item.situacao === 'pendente' && falta ? falta : item.detalhe }
  })
  return { titulo: modelo.titulo, obrigatorio: modelo.obrigatorio, itens }
}

/** Tira do roteiro a foto excluída do chamado. Foto sem anexo ligado (enviada pela fila) vale enquanto houver foto livre do
 *  mesmo dia em diante; `aguardando` são as que ainda não aparecem no chamado. */
export function semFotosExcluidas(feitos: RegistroOs['roteiro'], anexos: AnexoDoChamado[], aguardando: number): RegistroOs['roteiro'] {
  const fotos = anexos.filter((a) => ehImagem(a.nome))
  const ligados = new Set(Object.values(feitos).map((p) => p.anexo))
  const livres = fotos.filter((a) => !ligados.has(a.pk))
  let espera = aguardando
  return Object.fromEntries(
    Object.entries(feitos).filter(([chave, passo]) => {
      if (!chave.startsWith('foto_')) return true
      if (passo.anexo) return fotos.some((a) => a.pk === passo.anexo)
      const i = livres.findIndex((a) => !a.quando || a.quando.slice(0, 10) >= passo.em.slice(0, 10))
      if (i >= 0) return livres.splice(i, 1).length > 0
      return espera-- > 0
    }),
  )
}

/** O que impede de finalizar. Consulta que falhou não impede. */
export function faltaNoRoteiro(roteiro: Roteiro | null): ItemRoteiro[] {
  return roteiro?.obrigatorio ? roteiro.itens.filter((i) => i.situacao === 'pendente' || i.situacao === 'atencao') : []
}

// ------------------------------------------------------------------ material

export interface MaterialPadrao {
  nome: string
  detalhe: string
  unidade: string
  passo: number
}

export const MATERIAIS: MaterialPadrao[] = [
  { nome: 'Cabo drop', detalhe: '1 fibra', unidade: 'm', passo: 10 },
  { nome: 'Conector de campo', detalhe: 'SC/APC', unidade: '', passo: 1 },
  { nome: 'Alça para drop', detalhe: '', unidade: '', passo: 1 },
  { nome: 'ONU', detalhe: '', unidade: '', passo: 1 },
]

export function mudarQuantidade(itens: ItemMaterial[], nome: string, unidade: string, soma: number, produto?: number): ItemMaterial[] {
  const atual = itens.find((i) => i.nome === nome)
  const quantidade = Math.max(0, (atual?.quantidade ?? 0) + soma)
  if (quantidade === 0) return itens.filter((i) => i !== atual)
  if (atual) return itens.map((i) => (i === atual ? { ...i, quantidade } : i))
  return [...itens, { nome, quantidade, unidade, ...(produto ? { product_pk: produto } : {}) }]
}

export function textoMaterial(itens: ItemMaterial[]): string {
  return itens
    .map((i) => `${i.quantidade.toLocaleString('pt-BR')}${i.unidade ? ` ${i.unidade}` : ''} ${i.nome}${i.codigo ? ` (${i.codigo})` : ''}`)
    .join(', ')
}

/** Descrição enviada ao Controllr. */
export function textoFinalizacao(texto: string, registro: RegistroOs, comCausa: boolean, retirada = false): string {
  const material = retirada ? '' : textoMaterial(registro.material)
  return [
    comCausa && registro.causa ? `Causa: ${registro.causa}.${registro.solucao ? ` Solução: ${registro.solucao}.` : ''}` : '',
    texto.trim(),
    material ? `Material: ${material}.` : '',
    retirada ? textoRecolhidos(registro.material) : '',
  ]
    .filter(Boolean)
    .join('\n')
}

// ------------------------------------------------------------------ reincidente

/** Aviso do cabeçalho; null sem OS recente. */
export function avisoReincidente(anteriores: OsAnterior[], em60Dias: number): { titulo: string; texto: string } | null {
  if (em60Dias < 1) return null
  const recentes = anteriores.slice(0, em60Dias)
  const causa = recentes[0]?.causa
  const mesma = causa && VERIFICAR[causa] && recentes.every((o) => o.causa === causa)
  return {
    titulo: `${em60Dias + 1}ª OS em 60 dias`,
    texto: mesma
      ? `${recentes.length === 1 ? 'Causa da anterior' : 'Causa das anteriores'}: ${causa}. ${VERIFICAR[causa]}`
      : 'Verificar as OS anteriores antes de repetir a solução.',
  }
}
