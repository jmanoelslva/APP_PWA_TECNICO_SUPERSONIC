// Área livre acima do teclado em --teclado e --teclado-topo (px). O Chrome do Android abre o
// teclado por cima da página, sem encolher a tela: as folhas usam essas variáveis para não ficar atrás dele.

// Abaixo disto é barra do navegador, não teclado.
const MINIMO_TECLADO = 80

export function areaTeclado(alturaJanela: number, alturaVisivel: number, topoVisivel: number): { teclado: number; topo: number } {
  const teclado = Math.round(alturaJanela - alturaVisivel - topoVisivel)
  if (teclado < MINIMO_TECLADO) return { teclado: 0, topo: 0 }
  return { teclado, topo: Math.max(0, Math.round(topoVisivel)) }
}

export function iniciarTeclado(): void {
  const vv = window.visualViewport
  if (!vv) return
  const raiz = document.documentElement.style
  const atualizar = () => {
    const { teclado, topo } = areaTeclado(window.innerHeight, vv.height, vv.offsetTop)
    raiz.setProperty('--teclado', `${teclado}px`)
    raiz.setProperty('--teclado-topo', `${topo}px`)
  }
  atualizar()
  vv.addEventListener('resize', atualizar)
  vv.addEventListener('scroll', atualizar)
}
