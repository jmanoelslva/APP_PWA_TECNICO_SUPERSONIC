export interface PaginaBuscada<T> {
  results: T[]
  // Total bruto da origem (antes de filtros do backend). Sem ele, para na 1ª página.
  totalBruto?: number
}

// Páginas buscadas ao mesmo tempo depois da 1ª (não sobrecarregar o Controllr).
const PARALELO = 4

/** 1ª página dá o total; as demais vêm em paralelo, na ordem. O backend filtra, a página pode vir menor. maxPaginas evita laço. */
export async function buscarTodasPaginas<T>(
  buscar: (start: number, limit: number) => Promise<PaginaBuscada<T>>,
  tamanho: number,
  maxPaginas = 20,
): Promise<T[]> {
  const primeira = await buscar(0, tamanho)
  const total = primeira.totalBruto
  if (typeof total !== 'number' || tamanho >= total) return [...primeira.results]
  const paginas = Math.min(maxPaginas, Math.ceil(total / tamanho))
  const resto: T[][] = new Array(paginas - 1)
  let proxima = 1
  const trabalhador = async () => {
    while (proxima < paginas) {
      const pagina = proxima++
      resto[pagina - 1] = (await buscar(pagina * tamanho, tamanho)).results
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALELO, paginas - 1) }, trabalhador))
  return [...primeira.results, ...resto.flat()]
}
