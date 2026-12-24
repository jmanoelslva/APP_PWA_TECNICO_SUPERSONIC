/** Carimbo na foto tirada pela câmera: número da OS, data, hora e GPS, com a foto já reduzida. */
import { registrarLeituraLocal } from './localizacaoAuditoria'
import { dimensoesReduzidas } from './imagem'

const TIPOS = ['image/jpeg', 'image/png', 'image/webp']
// Leitura de até 1 min vale; sem GPS nesse prazo, a foto segue sem a posição.
const IDADE_MAXIMA_MS = 60_000
const ESPERA_GPS_MS = 10_000

export interface PosicaoFoto {
  lat: number
  lng: number
  precisao: number
}

/** numeroOs é o op_number; sem OS, só data e hora na primeira linha. */
export function linhasCarimbo(quando: Date, posicao: PosicaoFoto | null, numeroOs?: string | number | null): string[] {
  const dois = (n: number) => String(n).padStart(2, '0')
  const data = `${dois(quando.getDate())}/${dois(quando.getMonth() + 1)}/${quando.getFullYear()}`
  const hora = `${dois(quando.getHours())}:${dois(quando.getMinutes())}:${dois(quando.getSeconds())}`
  return [
    `${numeroOs ? `OS ${numeroOs} · ` : ''}${data} ${hora}`,
    posicao
      ? `${posicao.lat.toFixed(6)}, ${posicao.lng.toFixed(6)} (±${Math.round(posicao.precisao)} m)`
      : 'Localização indisponível',
  ]
}

/** Posição atual, ou null sem GPS, sem permissão ou fora do prazo. */
export function posicaoDaFoto(): Promise<PosicaoFoto | null> {
  return new Promise((resolver) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolver(null)
    // Pedido de permissão sem resposta não conta no timeout do navegador.
    const relogio = setTimeout(() => resolver(null), ESPERA_GPS_MS + 5_000)
    const fim = (posicao: PosicaoFoto | null) => {
      clearTimeout(relogio)
      resolver(posicao)
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        registrarLeituraLocal(p)
        fim({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy })
      },
      () => fim(null),
      { enableHighAccuracy: true, timeout: ESPERA_GPS_MS, maximumAge: IDADE_MAXIMA_MS },
    )
  })
}

/** Foto com o carimbo no rodapé; null se o aparelho não conseguir (quem chama envia sem carimbo). */
export async function carimbarFoto(arquivo: File, linhas: string[]): Promise<File | null> {
  if (!TIPOS.includes(arquivo.type) || typeof createImageBitmap !== 'function') return null
  try {
    // from-image: respeita a rotação gravada pela câmera (EXIF).
    const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' })
    const { largura, altura } = dimensoesReduzidas(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = largura
    canvas.height = altura
    const contexto = canvas.getContext('2d')
    if (!contexto) return null
    contexto.drawImage(bitmap, 0, 0, largura, altura)
    bitmap.close()

    // Faixa escura no rodapé e texto branco proporcional à foto.
    const fonte = Math.max(14, Math.round(Math.min(largura, altura) * 0.035))
    const margem = Math.round(fonte * 0.6)
    const linha = fonte * 1.3
    const topo = altura - linhas.length * linha - margem * 2
    contexto.fillStyle = 'rgba(0, 0, 0, 0.6)'
    contexto.fillRect(0, topo, largura, altura - topo)
    contexto.fillStyle = '#fff'
    contexto.font = `600 ${fonte}px sans-serif`
    contexto.textBaseline = 'top'
    linhas.forEach((texto, i) => contexto.fillText(texto, margem, topo + margem + i * linha, largura - margem * 2))

    const blob = await new Promise<Blob | null>((resolver) => canvas.toBlob(resolver, 'image/jpeg', 0.85))
    if (!blob) return null
    const nome = arquivo.name.replace(/\.[^.]+$/, '') + '.jpg'
    return new File([blob], nome, { type: 'image/jpeg', lastModified: arquivo.lastModified })
  } catch {
    return null
  }
}

/** Foto da câmera: a hora é a da captura, antes de esperar o GPS. */
export async function prepararFotoDaCamera(arquivo: File, numeroOs?: string | number | null, quando = new Date()): Promise<File | null> {
  return carimbarFoto(arquivo, linhasCarimbo(quando, await posicaoDaFoto(), numeroOs))
}
