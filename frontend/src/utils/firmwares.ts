import type { FirmwareItem } from '../api/client'

export interface ItemPasta extends FirmwareItem {
  nome: string
  /** Pasta onde o item está ("" = raiz). */
  pai: string
  /** Só pastas: quantos itens diretos ela tem. */
  qtd?: number
}

function nomeDe(caminho: string): string {
  return caminho.slice(caminho.lastIndexOf('/') + 1)
}

export function paiDe(caminho: string): string {
  const i = caminho.lastIndexOf('/')
  return i < 0 ? '' : caminho.slice(0, i)
}

function comNome(item: FirmwareItem, itens: FirmwareItem[]): ItemPasta {
  const extra = item.pasta ? { qtd: itens.filter((i) => paiDe(i.caminho) === item.caminho).length } : {}
  return { ...item, nome: nomeDe(item.caminho), pai: paiDe(item.caminho), ...extra }
}

/** Pastas primeiro, depois arquivos; cada grupo pelo nome (com números em ordem natural). */
function ordenar(a: ItemPasta, b: ItemPasta): number {
  if (a.pasta !== b.pasta) return a.pasta ? -1 : 1
  return a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' })
}

export function itensDaPasta(itens: FirmwareItem[], pasta: string): ItemPasta[] {
  return itens.filter((i) => paiDe(i.caminho) === pasta).map((i) => comNome(i, itens)).sort(ordenar)
}

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Todas as palavras, sem acento, em qualquer parte do caminho ("dm956 3.4" acha Datacom/DM956/v3.4.0.bin). */
export function buscarFirmwares(itens: FirmwareItem[], termo: string): ItemPasta[] {
  const palavras = normalizar(termo).split(/\s+/).filter(Boolean)
  if (palavras.length === 0) return []
  return itens
    .filter((i) => !i.pasta && palavras.every((p) => normalizar(i.caminho).includes(p)))
    .map((i) => comNome(i, itens))
    .sort(ordenar)
}

export function existePasta(itens: FirmwareItem[], pasta: string): boolean {
  return pasta === '' || itens.some((i) => i.pasta && i.caminho === pasta)
}

export function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const unidades = ['KB', 'MB', 'GB']
  let valor = bytes / 1024
  let u = 0
  while (valor >= 1024 && u < unidades.length - 1) {
    valor /= 1024
    u++
  }
  return `${valor.toLocaleString('pt-BR', { maximumFractionDigits: valor < 10 ? 1 : 0 })} ${unidades[u]}`
}

/** Mesma regra do servidor (app/firmwares.py validar_nome). */
export function nomeValido(nome: string): boolean {
  const n = nome.trim()
  return n.length > 0 && n.length <= 120 && !n.startsWith('.') && !/[/\\:*?"<>|\u0000-\u001f]/.test(n) && !n.endsWith('.parcial')
}
