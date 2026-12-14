export interface Coordenada {
  lat: number
  lng: number
}

const PAR = /(-?\d{1,3}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/

/**
 * Lê "lat, lng" colado do Google Maps, do KMZ ou de mensagem.
 * Aceita link com @lat,lng ou q=lat,lng e decimal com vírgula ("-9,64; -36,68").
 */
export function lerCoordenadas(texto: string): Coordenada | null {
  let t = texto.trim()
  if (!t) return null
  if (!t.includes('.')) t = t.replace(/(\d),(\d)/g, '$1.$2')
  const achado = t.match(PAR)
  if (!achado) return null
  const lat = Number(achado[1])
  const lng = Number(achado[2])
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  if (lat === 0 && lng === 0) return null
  return { lat, lng }
}
