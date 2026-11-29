// 12 cores ABNT, na ordem da norma; o servidor só aceita estas.

export interface CorFibra {
  numero: number
  nome: string
  hex: string
}

export const CORES_FIBRA: CorFibra[] = [
  { numero: 1, nome: 'Verde', hex: '#00FF00' },
  { numero: 2, nome: 'Amarelo', hex: '#FFFF00' },
  { numero: 3, nome: 'Branco', hex: '#FFFFFF' },
  { numero: 4, nome: 'Azul', hex: '#0000FF' },
  { numero: 5, nome: 'Vermelho', hex: '#FF0000' },
  { numero: 6, nome: 'Violeta', hex: '#AA00FF' },
  { numero: 7, nome: 'Marrom', hex: '#AA5500' },
  { numero: 8, nome: 'Rosa', hex: '#FF55FF' },
  { numero: 9, nome: 'Preto', hex: '#000000' },
  { numero: 10, nome: 'Cinza', hex: '#808080' },
  { numero: 11, nome: 'Laranja', hex: '#FF8000' },
  { numero: 12, nome: 'Aqua', hex: '#00FFFF' },
]

function rgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Texto legível sobre a cor: preto em cor clara, branco em cor escura. */
export function textoSobre(hex: string): '#000000' | '#ffffff' {
  const c = rgb(hex)
  if (!c) return '#ffffff'
  const [r, g, b] = c.map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff'
}

/** Cor ABNT mais próxima pelo matiz; cinza pelo brilho; laranja e marrom pelo brilho. */
export function corMaisProxima(hex: string | null | undefined): CorFibra | null {
  const alvo = hex ? rgb(hex) : null
  if (!alvo) return null
  const [r, g, b] = alvo.map((c) => c / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const v = max
  const s = max === 0 ? 0 : (max - min) / max
  const pelaCor = (nome: string) => CORES_FIBRA.find((c) => c.nome === nome) as CorFibra
  if (s < 0.2 || v < 0.2) return pelaCor(v < 0.25 ? 'Preto' : v > 0.85 ? 'Branco' : 'Cinza')
  const d = max - min
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  const matizes: [string, number][] = [
    ['Vermelho', 0], ['Laranja', 30], ['Amarelo', 60], ['Verde', 120], ['Aqua', 180],
    ['Azul', 240], ['Violeta', 280], ['Rosa', 310], ['Vermelho', 360],
  ]
  let nome = 'Vermelho'
  let menor = Infinity
  for (const [n, m] of matizes) {
    const dist = Math.abs(h - m)
    if (dist < menor) {
      menor = dist
      nome = n
    }
  }
  if (nome === 'Laranja' && v < 0.75) nome = 'Marrom'
  return pelaCor(nome)
}
