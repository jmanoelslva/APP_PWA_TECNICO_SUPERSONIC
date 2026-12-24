/** Fotos da OS por Tarefa, dispensas e linhas da descrição, salvas no aparelho por OS. */

/** Leitura do sinal da ONU para a descrição; vazio sem leitura. */
export function textoSinal(rx?: number | null): string {
  return rx != null ? `Sinal da ONU: ${rx.toLocaleString('pt-BR')} dBm.` : ''
}

/** Fotos por Tarefa (task_pk): fibra e mudança exigem as 7; desinstalação, os equipamentos; demais, opcionais. Sem obrigatória, só com dispensa e motivo. */
export interface FotoObrigatoria {
  // Nome do arquivo no chamado; fixo para não perder fotos já marcadas.
  chave: string
  rotulo: string
  // O que precisa aparecer na foto.
  dica: string
  local: 'cto' | 'cliente'
  // Motivos de "Não foi possível" que fazem sentido para esta foto.
  motivos: string[]
}

export const LOCAIS_FOTO: Record<FotoObrigatoria['local'], string> = { cto: 'Na CTO', cliente: 'No cliente' }

const MOTIVOS_CTO = ['CTO sem acesso', 'Sem escada ou altura', 'Chuva', 'Outro']
const MOTIVOS_EQUIPAMENTO = ['Equipamento do cliente', 'Etiqueta ilegível', 'Outro']
const MOTIVOS_RECOLHIMENTO = ['Cliente ausente', 'Sem equipamento no local', 'Outro']

// Na ordem do serviço: tudo na CTO primeiro, depois no cliente.
export const FOTOS_FIBRA: FotoObrigatoria[] = [
  { chave: 'cto-aberta', rotulo: 'CTO aberta', dica: 'Porta usada e o cabo drop ligado', local: 'cto', motivos: MOTIVOS_CTO },
  { chave: 'atenuacao-cto', rotulo: 'Sinal na CTO', dica: 'Medidor mostrando a leitura na porta', local: 'cto', motivos: MOTIVOS_CTO },
  { chave: 'cto-fechada', rotulo: 'CTO fechada', dica: 'Tampa fechada e cabo preso', local: 'cto', motivos: MOTIVOS_CTO },
  {
    chave: 'atenuacao-onu',
    rotulo: 'Sinal na ONU',
    dica: 'Leitura do medidor ou da ONU',
    local: 'cliente',
    motivos: ['Sem medidor', 'Outro'],
  },
  { chave: 'mac-onu', rotulo: 'Etiqueta da ONU', dica: 'Serial e MAC legíveis', local: 'cliente', motivos: MOTIVOS_EQUIPAMENTO },
  { chave: 'mac-roteador', rotulo: 'Etiqueta do roteador', dica: 'MAC legível', local: 'cliente', motivos: MOTIVOS_EQUIPAMENTO },
  {
    chave: 'instalacao',
    rotulo: 'Instalação pronta',
    dica: 'ONU e roteador fixados, com as luzes acesas',
    local: 'cliente',
    motivos: ['Cliente não autorizou', 'Outro'],
  },
]

export const FOTOS_DESINSTALACAO: FotoObrigatoria[] = [
  { chave: 'onu-recolhida', rotulo: 'ONU recolhida', dica: 'Etiqueta legível', local: 'cliente', motivos: MOTIVOS_RECOLHIMENTO },
  {
    chave: 'roteador-recolhido',
    rotulo: 'Roteador recolhido',
    dica: 'Etiqueta legível',
    local: 'cliente',
    motivos: MOTIVOS_RECOLHIMENTO,
  },
]

// task_pk: 2.2 Instalação Fibra, 3.1 e Mudança de Endereço; 5.1 e 5.2 Desinstalação. 2.1 Rádio sem exigência.
const TAREFAS_FIBRA = [22, 31, 54]
const TAREFAS_DESINSTALACAO = [51, 52]

export function fotosDaTarefa(taskPk?: number | null): { fotos: FotoObrigatoria[]; obrigatorias: boolean } {
  if (taskPk != null && TAREFAS_FIBRA.includes(taskPk)) return { fotos: FOTOS_FIBRA, obrigatorias: true }
  if (taskPk != null && TAREFAS_DESINSTALACAO.includes(taskPk)) return { fotos: FOTOS_DESINSTALACAO, obrigatorias: true }
  return { fotos: FOTOS_FIBRA, obrigatorias: false }
}

/** Foto obrigatória que o técnico não conseguiu tirar: chave → motivo. */
export type FotosDispensadas = Record<string, string>

const PREFIXO_DISPENSAS = 'supersonic-tecnico-fotos-dispensadas-'

export function lerDispensas(osPk: number): FotosDispensadas {
  try {
    const dados = JSON.parse(localStorage.getItem(PREFIXO_DISPENSAS + osPk) ?? '{}') as unknown
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return {}
    return Object.fromEntries(Object.entries(dados).filter(([, motivo]) => typeof motivo === 'string' && motivo.trim()))
  } catch {
    return {}
  }
}

export function salvarDispensas(osPk: number, dispensas: FotosDispensadas): void {
  try {
    if (Object.keys(dispensas).length) localStorage.setItem(PREFIXO_DISPENSAS + osPk, JSON.stringify(dispensas))
    else localStorage.removeItem(PREFIXO_DISPENSAS + osPk)
  } catch {
    // sem armazenamento: vale só nesta tela
  }
}

/** Linha para a descrição da finalização com as fotos dispensadas e o motivo. */
export function textoDispensas(lista: FotoObrigatoria[], dispensas: FotosDispensadas): string {
  const partes = lista.filter((foto) => dispensas[foto.chave]).map((foto) => `${foto.rotulo} (${dispensas[foto.chave]})`)
  return partes.length ? `Fotos não tiradas: ${partes.join('; ')}.` : ''
}

/** Foto anexada: chave → id na fila de anexos, nome do arquivo no chamado ou null (enviada, nome desconhecido). */
export type FotosAnexadas = Record<string, number | string | null>

const PREFIXO_FOTOS = 'supersonic-tecnico-fotos-'

export function lerFotos(osPk: number): FotosAnexadas {
  try {
    const dados = JSON.parse(localStorage.getItem(PREFIXO_FOTOS + osPk) ?? '{}') as unknown
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return {}
    const fotos: FotosAnexadas = {}
    for (const [chave, valor] of Object.entries(dados)) {
      if (valor === null || typeof valor === 'number' || typeof valor === 'string') fotos[chave] = valor
    }
    return fotos
  } catch {
    return {}
  }
}

export function salvarFotos(osPk: number, fotos: FotosAnexadas): void {
  try {
    if (Object.keys(fotos).length) localStorage.setItem(PREFIXO_FOTOS + osPk, JSON.stringify(fotos))
    else localStorage.removeItem(PREFIXO_FOTOS + osPk)
  } catch {
    // sem armazenamento: vale só nesta tela
  }
}

/** Foto da fila saiu: grava o nome no chamado, ou volta a faltar se foi recusada. Só se a etapa ainda espera este item. */
export function concluirFotoDaFila(osPk: number, chave: string, filaId: number, enviada: boolean, arquivo?: string | null): void {
  const fotos = lerFotos(osPk)
  if (fotos[chave] !== filaId) return
  if (enviada) fotos[chave] = arquivo ?? null
  else delete fotos[chave]
  salvarFotos(osPk, fotos)
}

/** Etapas cuja foto não está mais no chamado. `antes`: marcação lida antes da consulta (envio no meio dela não conta). */
export function fotosExcluidas(antes: FotosAnexadas, agora: FotosAnexadas, arquivosNoChamado: ReadonlySet<string>): string[] {
  return Object.keys(agora).filter((chave) => {
    const nome = agora[chave]
    return typeof nome === 'string' && antes[chave] === nome && !arquivosNoChamado.has(nome)
  })
}

/** Miniaturas por OS (data URL); somem ao finalizar ou após MINIATURA_VALIDADE_MS. */
export type Miniaturas = Record<string, string>

const PREFIXO_MINIATURAS = 'supersonic-tecnico-fotos-mini-'
const MINIATURA_VALIDADE_MS = 3 * 24 * 60 * 60 * 1000

export function lerMiniaturas(osPk: number): Miniaturas {
  try {
    const dados = JSON.parse(localStorage.getItem(PREFIXO_MINIATURAS + osPk) ?? '{}') as { em?: unknown; fotos?: unknown }
    if (!dados.fotos || typeof dados.fotos !== 'object' || Array.isArray(dados.fotos)) return {}
    return Object.fromEntries(
      Object.entries(dados.fotos).filter(([, url]) => typeof url === 'string' && url.startsWith('data:image/')),
    ) as Miniaturas
  } catch {
    return {}
  }
}

export function salvarMiniaturas(osPk: number, miniaturas: Miniaturas, agora = Date.now()): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const chave = localStorage.key(i)
      if (!chave?.startsWith(PREFIXO_MINIATURAS) || chave === PREFIXO_MINIATURAS + osPk) continue
      try {
        const em = (JSON.parse(localStorage.getItem(chave) ?? '{}') as { em?: unknown }).em
        if (typeof em !== 'number' || agora - em > MINIATURA_VALIDADE_MS) localStorage.removeItem(chave)
      } catch {
        localStorage.removeItem(chave)
      }
    }
    if (Object.keys(miniaturas).length)
      localStorage.setItem(PREFIXO_MINIATURAS + osPk, JSON.stringify({ em: agora, fotos: miniaturas }))
    else localStorage.removeItem(PREFIXO_MINIATURAS + osPk)
  } catch {
    // sem armazenamento (ou cheio): a miniatura vale só nesta tela
  }
}

/** Fotos da lista sem anexo nem dispensa, na ordem da lista. */
export function fotosFaltando(
  lista: FotoObrigatoria[],
  fotos: FotosAnexadas,
  dispensas: FotosDispensadas = {},
): FotoObrigatoria[] {
  return lista.filter((foto) => !(foto.chave in fotos) && !dispensas[foto.chave])
}

/** Nome do arquivo no chamado: etapa + número da OS, com a extensão original. */
export function nomeArquivoFoto(chave: string, numeroOs: string | number, nomeOriginal: string): string {
  const extensao = /\.[a-z0-9]{2,5}$/i.exec(nomeOriginal)?.[0].toLowerCase() ?? '.jpg'
  return `${chave}-${numeroOs}${extensao}`
}

// Passos do roteiro (utils/registroOs.ts) já cobertos pelas fotos obrigatórias.
const FOTOS_REPETIDAS = ['foto_cto', 'foto_onu', 'foto_equipamento']

/** Roteiro sem as fotos que o cartão de fotos obrigatórias já pede. */
export function roteiroSemFotosRepetidas<T extends { itens: { chave: string }[] }>(roteiro: T | null, obrigatorias: boolean): T | null {
  return roteiro && obrigatorias ? { ...roteiro, itens: roteiro.itens.filter((i) => !FOTOS_REPETIDAS.includes(i.chave)) } : roteiro
}
