import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './CamadaProjeto.css'

export interface LinhaMapa {
  coords: [number, number][]
  cor: string
  espessura: number
}

export interface PontoMapa {
  lat: number
  lng: number
  // Número da parada; sem ele, o alvo do rompimento.
  rotulo?: string
}

const URL_SATELITE = 'https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}'

/** Mapa de consulta: linhas e pontos, enquadrado nos pontos e no trecho em destaque. */
export default function MapaPontos({ linhas = [], pontos, descricao }: { linhas?: LinhaMapa[]; pontos: PontoMapa[]; descricao: string }) {
  const divRef = useRef<HTMLDivElement>(null)
  const chave = JSON.stringify([linhas, pontos])

  useEffect(() => {
    if (!divRef.current || pontos.length === 0) return
    // Um dedo rola a página; o mapa se move com dois.
    const mapa = L.map(divRef.current, { zoomControl: false, dragging: !L.Browser.mobile, scrollWheelZoom: false })
    L.tileLayer(URL_SATELITE, { subdomains: ['mt0', 'mt1', 'mt2', 'mt3'], maxNativeZoom: 20, maxZoom: 21, attribution: 'Imagens © Google' }).addTo(mapa)
    for (const { coords, cor, espessura } of linhas) {
      L.polyline(coords, { color: '#ffffff', weight: espessura + 4, opacity: 0.9, interactive: false }).addTo(mapa)
      L.polyline(coords, { color: cor, weight: espessura, interactive: false }).addTo(mapa)
    }
    for (const { lat, lng, rotulo } of pontos) {
      const simbolo = document.createElement('span')
      simbolo.className = rotulo ? 'campo-pino' : 'projeto-rompimento'
      simbolo.textContent = rotulo ?? ''
      L.marker([lat, lng], { icon: L.divIcon({ className: '', html: simbolo, iconSize: [28, 28] }), interactive: false, keyboard: false }).addTo(mapa)
    }
    mapa.fitBounds(L.latLngBounds(pontos.map((p): [number, number] => [p.lat, p.lng])), { padding: [36, 36], maxZoom: 18 })
    return () => {
      mapa.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  return <div ref={divRef} className="campo-mapa" role="img" aria-label={descricao} data-sem-arrastar />
}
