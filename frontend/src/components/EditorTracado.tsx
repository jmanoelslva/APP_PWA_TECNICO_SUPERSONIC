import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LuTrash2, LuUndo2 } from 'react-icons/lu'
import type { ItemProjetoDto } from '../api/client'
import type { Tracado } from '../utils/edicaoCabo'
import { camadaDe } from '../utils/projetoRede'
import './EditorTracado.css'

// Mesmas imagens de satélite do mapa do bloco CTO (conexao/MapaCto.tsx).
const URL_SATELITE = 'https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}'
// Alça de ponto novo: só com espaço para o dedo entre os vizinhos.
const ESPACO_PONTO_NOVO = 80
const LADO_ALCA = 36

function alca(classe: string): L.DivIcon {
  return L.divIcon({ className: `tracado-alca ${classe}`, iconSize: [LADO_ALCA, LADO_ALCA], html: '<i></i>' })
}

/** Mapa para arrastar, incluir e retirar pontos do cabo. */
export default function EditorTracado({
  coords,
  cor,
  itens,
  onMudar,
}: {
  coords: Tracado
  cor: string
  // Referência: caixas e os outros cabos, sem o que está em edição.
  itens: ItemProjetoDto[]
  onMudar: (coords: Tracado) => void
}) {
  const divRef = useRef<HTMLDivElement>(null)
  const mapaRef = useRef<L.Map | null>(null)
  const [passos, setPassos] = useState<Tracado[]>([])
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const [vista, setVista] = useState(0)
  const inicial = useRef({ coords, itens })

  useEffect(() => {
    if (!divRef.current) return
    // Sem teclado: o foco no mapa rolaria a folha no meio do toque.
    const mapa = L.map(divRef.current, { zoomControl: true, attributionControl: true, keyboard: false })
    L.tileLayer(URL_SATELITE, { subdomains: ['mt0', 'mt1', 'mt2', 'mt3'], maxNativeZoom: 20, maxZoom: 21, attribution: 'Imagens © Google' }).addTo(mapa)
    mapaRef.current = mapa
    const limites = L.latLngBounds(inicial.current.coords)
    mapa.fitBounds(limites, { padding: [30, 30], maxZoom: 19 })
    // Só o que está perto do cabo.
    const perto = limites.pad(0.3)
    for (const item of inicial.current.itens) {
      const camada = camadaDe(item)
      if (item.tipo === 'linha') {
        if (perto.intersects(L.latLngBounds(item.coords)))
          L.polyline(item.coords, { color: item.cor ?? '#ffcc00', weight: 2, opacity: 0.45, interactive: false }).addTo(mapa)
      } else if (item.tipo === 'ponto' && ['ctos', 'emendas', 'splitters', 'pop'].includes(camada) && perto.contains(item.coords[0])) {
        L.circleMarker(item.coords[0], { radius: 6, color: '#ffffff', weight: 2, fillColor: camada === 'ctos' ? '#1e88e5' : '#8e24aa', fillOpacity: 1, interactive: false })
          .bindTooltip(item.nome, { permanent: true, direction: 'right', offset: [6, 0], className: 'tracado-nome' })
          .addTo(mapa)
      }
    }
    const nomes = () => {
      divRef.current?.classList.toggle('sem-nomes', mapa.getZoom() < 17)
      setVista((v) => v + 1)
    }
    mapa.on('zoomend moveend', nomes)
    mapa.on('click', () => setEscolhido(null))
    nomes()
    const observador = new ResizeObserver(() => mapa.invalidateSize())
    observador.observe(divRef.current)
    return () => {
      observador.disconnect()
      mapa.remove()
      mapaRef.current = null
    }
  }, [])

  function mudar(novo: Tracado) {
    setPassos((p) => [...p, coords])
    onMudar(novo)
  }
  const mudarRef = useRef(mudar)
  useEffect(() => {
    mudarRef.current = mudar
  })

  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    const grupo = L.layerGroup().addTo(mapa)
    const borda = L.polyline(coords, { color: '#000000', weight: 7, opacity: 0.6, interactive: false }).addTo(grupo)
    const linha = L.polyline(coords, { color: cor, weight: 4, interactive: false }).addTo(grupo)
    const desenhar = (c: Tracado) => {
      borda.setLatLngs(c)
      linha.setLatLngs(c)
    }
    const visivel = mapa.getBounds().pad(0.1)
    const arrastavel = (ponto: L.LatLngExpression, classe: string, aoMover: (p: [number, number]) => Tracado) => {
      const m = L.marker(ponto, { icon: alca(classe), draggable: true, keyboard: false }).addTo(grupo)
      const posicao = (): [number, number] => [Number(m.getLatLng().lat.toFixed(7)), Number(m.getLatLng().lng.toFixed(7))]
      m.on('drag', () => desenhar(aoMover(posicao())))
      m.on('dragend', () => mudarRef.current(aoMover(posicao())))
      return m
    }
    coords.forEach((ponto, i) => {
      const seguinte = coords[i + 1]
      if (seguinte && mapa.latLngToContainerPoint(ponto).distanceTo(mapa.latLngToContainerPoint(seguinte)) >= ESPACO_PONTO_NOVO) {
        const meio: [number, number] = [(ponto[0] + seguinte[0]) / 2, (ponto[1] + seguinte[1]) / 2]
        const comNovo = (p: [number, number]): Tracado => [...coords.slice(0, i + 1), p, ...coords.slice(i + 1)]
        if (visivel.contains(meio))
          arrastavel(meio, 'nova', comNovo).on('click', () => {
            mudarRef.current(comNovo(meio))
            setEscolhido(i + 1)
          })
      }
      if (!visivel.contains(ponto)) return
      const classe = `${i === 0 || i === coords.length - 1 ? 'ponta' : ''} ${i === escolhido ? 'escolhida' : ''}`
      arrastavel(ponto, classe, (p) => coords.map((c, j) => (j === i ? p : c)))
        .setZIndexOffset(1000)
        .on('click', () => setEscolhido(i))
    })
    return () => {
      grupo.remove()
    }
  }, [coords, cor, escolhido, vista])

  function desfazer() {
    onMudar(passos[passos.length - 1])
    setPassos(passos.slice(0, -1))
    setEscolhido(null)
  }

  return (
    <div>
      <div ref={divRef} className="tracado-mapa" aria-label="Traçado do cabo: arraste os pontos" data-sem-arrastar />
      <div className="folha-projeto-acoes tracado-acoes">
        <button type="button" className="botao botao-secundario" onClick={desfazer} disabled={passos.length === 0}>
          <LuUndo2 size={18} /> Desfazer
        </button>
        <button
          type="button"
          className="botao botao-secundario"
          disabled={escolhido === null || coords.length <= 2}
          onClick={() => {
            mudar(coords.filter((_, i) => i !== escolhido))
            setEscolhido(null)
          }}
        >
          <LuTrash2 size={18} /> Retirar ponto
        </button>
      </div>
    </div>
  )
}
