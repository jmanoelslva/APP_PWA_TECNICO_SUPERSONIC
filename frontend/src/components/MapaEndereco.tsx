import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// Mesmas imagens de satélite do mapa do bloco CTO (conexao/MapaCto.tsx).
const URL_SATELITE = 'https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}'
const COR_PONTO = '#0d3bd8'

/**
 * Miniatura do endereço no satélite; círculo = precisão da captura feita agora.
 * Com aoEscolher, o toque marca o ponto e o mapa só centraliza na abertura.
 */
export default function MapaEndereco({
  lat,
  lng,
  precisaoM,
  mostrarPonto = true,
  aoEscolher,
  className = 'mapa-endereco',
}: {
  lat: number
  lng: number
  precisaoM: number | null
  mostrarPonto?: boolean
  aoEscolher?: (lat: number, lng: number) => void
  className?: string
}) {
  const divRef = useRef<HTMLDivElement>(null)
  const aoEscolherRef = useRef(aoEscolher)
  aoEscolherRef.current = aoEscolher
  const centralizadoRef = useRef(false)
  const mapaRef = useRef<L.Map | null>(null)
  const pontoRef = useRef<L.CircleMarker | null>(null)
  const circuloRef = useRef<L.Circle | null>(null)

  useEffect(() => {
    if (!divRef.current) return
    const mapa = L.map(divRef.current, { zoomControl: false, attributionControl: true })
    L.tileLayer(URL_SATELITE, {
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      maxNativeZoom: 20,
      maxZoom: 21,
      attribution: 'Imagens © Google',
    }).addTo(mapa)
    mapaRef.current = mapa
    mapa.on('click', (e: L.LeafletMouseEvent) => aoEscolherRef.current?.(e.latlng.lat, e.latlng.lng))
    // O mapa ocupa o espaço livre da aba (muda com teclado/rotação).
    const observador = new ResizeObserver(() => mapa.invalidateSize())
    observador.observe(divRef.current)
    return () => {
      observador.disconnect()
      mapa.remove()
      mapaRef.current = null
      pontoRef.current = null
      circuloRef.current = null
      centralizadoRef.current = false
    }
  }, [])

  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    const posicao = L.latLng(lat, lng)

    if (precisaoM !== null) {
      if (circuloRef.current) circuloRef.current.setLatLng(posicao).setRadius(precisaoM)
      else
        circuloRef.current = L.circle(posicao, {
          radius: precisaoM,
          color: COR_PONTO,
          weight: 1,
          fillOpacity: 0.15,
          interactive: false,
        }).addTo(mapa)
    } else if (circuloRef.current) {
      circuloRef.current.remove()
      circuloRef.current = null
    }

    if (!mostrarPonto) {
      pontoRef.current?.remove()
      pontoRef.current = null
    } else if (pontoRef.current) pontoRef.current.setLatLng(posicao)
    else
      pontoRef.current = L.circleMarker(posicao, {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: COR_PONTO,
        fillOpacity: 1,
        interactive: false,
      }).addTo(mapa)

    // Ao marcar pelo toque, não recentraliza: o técnico continua de onde parou.
    if (!aoEscolher || !centralizadoRef.current) mapa.setView(posicao, aoEscolher && !mostrarPonto ? 17 : 19)
    centralizadoRef.current = true
  }, [lat, lng, precisaoM, mostrarPonto, aoEscolher])

  return aoEscolher ? (
    <div ref={divRef} className={className} aria-label="Toque no mapa para marcar o ponto" data-sem-arrastar />
  ) : (
    <div ref={divRef} className={className} role="img" aria-label="Posição do endereço no mapa" data-sem-arrastar />
  )
}
