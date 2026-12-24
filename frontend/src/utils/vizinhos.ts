// O defeito é do cliente ou da CTO?

import type { Vizinho } from '../api/campo'

/** null: cliente online ou sem vizinho para comparar. */
export function lerVizinhos(vizinhos: Vizinho[], cpePk: number): { soEste: boolean; titulo: string; texto: string } | null {
  const eu = vizinhos.find((v) => v.cpe_pk === cpePk)
  const outros = vizinhos.filter((v) => v !== eu)
  if (!eu || eu.online || outros.length === 0) return null
  const fora = outros.filter((v) => !v.online).length
  if (fora === 0) {
    return { soEste: true, titulo: 'Só este cliente está offline', texto: `A CTO está normal. Verificar o drop${eu.porta ? ` e a porta ${eu.porta}` : ''}.` }
  }
  if (fora === outros.length) {
    return { soEste: false, titulo: 'Todos os clientes da CTO estão offline', texto: 'Verificar a CTO e o cabo antes de ir à casa.' }
  }
  return {
    soEste: false,
    titulo: `${fora + 1} de ${vizinhos.length} clientes da CTO estão offline`,
    texto: 'Verificar primeiro o drop e a porta. Se o sinal estiver ruim na porta, verificar a CTO.',
  }
}
