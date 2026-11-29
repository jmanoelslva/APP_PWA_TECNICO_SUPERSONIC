import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LuLocateFixed, LuMaximize2, LuMinimize2 } from 'react-icons/lu'
import { corMaisProxima, textoSobre } from '../../utils/coresFibra'
import { raioBolha, type ClienteNoMapa, type CtoNoMapa, type PontoMapa } from '../../utils/mapaOffline'
import '../Conexao.css'
import './MapaOffline.css'

// Mesmas imagens do mapa do painel do Controllr (Google satélite, sem chave).
const URL_SATELITE = 'https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}'
const COR_OFFLINE = '#d9463c'
const COR_PADRAO_CTO = '#555555'
// Vista inicial antes de enquadrar os pontos.
const CENTRO_PADRAO: [number, number] = [-9.6, -36.5]

export type Escolha = { tipo: 'cto'; dpPk: number } | { tipo: 'cliente'; cpePk: number }

function texto(conteudo: string): HTMLElement {
  const span = document.createElement('span')
  span.textContent = conteudo
  return span
}

/** Offline no mapa: CTO na cor da fibra com a contagem, bolinha vermelha no cliente e tracejado até a CTO dele. */
export default function MapaOffline({
  ctos,
  clientes,
  minhaLocalizacao,
  precisaoM,
  onEscolher,
  onSemLocalizacao,
}: {
  ctos: CtoNoMapa[]
  clientes: ClienteNoMapa[]
  minhaLocalizacao: PontoMapa | null
  precisaoM: number | null
  onEscolher: (escolha: Escolha) => void
  onSemLocalizacao: () => void
}) {
  const divRef = useRef<HTMLDivElement>(null)
  const mapaRef = useRef<L.Map | null>(null)
  const camadaRef = useRef<L.LayerGroup | null>(null)
  const vocePontoRef = useRef<L.CircleMarker | null>(null)
  const voceCirculoRef = useRef<L.Circle | null>(null)
  const onEscolherRef = useRef(onEscolher)
  const enquadradoRef = useRef('')
  const [ampliado, setAmpliado] = useState(false)

  useEffect(() => {
    onEscolherRef.current = onEscolher
  }, [onEscolher])

  useEffect(() => {
    if (!divRef.current) return
    const mapa = L.map(divRef.current, { zoomControl: true, attributionControl: true }).setView(CENTRO_PADRAO, 8)
    L.tileLayer(URL_SATELITE, {
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      maxNativeZoom: 20,
      maxZoom: 21,
      attribution: 'Imagens © Google',
    }).addTo(mapa)
    camadaRef.current = L.layerGroup().addTo(mapa)
    mapaRef.current = mapa
    return () => {
      mapa.remove()
      mapaRef.current = null
      camadaRef.current = null
      vocePontoRef.current = null
      voceCirculoRef.current = null
      enquadradoRef.current = ''
    }
  }, [])

  useEffect(() => {
    mapaRef.current?.invalidateSize()
  }, [ampliado])

  // Redesenha quando muda o conjunto (busca, período, lista chegando).
  const chave = `${ctos.map((c) => `${c.dp.pk}:${c.cpes.length}`).join(',')}|${clientes.map((c) => c.cpe.pk).join(',')}`
  useEffect(() => {
    const camada = camadaRef.current
    const mapa = mapaRef.current
    if (!camada || !mapa) return
    camada.clearLayers()
    const ctoPorPk = new Map(ctos.map((c) => [c.dp.pk, c]))

    for (const cliente of clientes) {
      const cto = cliente.cpe.dp_pk != null ? ctoPorPk.get(cliente.cpe.dp_pk) : undefined
      if (cto) {
        L.polyline(
          [
            [cliente.lat, cliente.lng],
            [cto.lat, cto.lng],
          ],
          { color: COR_OFFLINE, weight: 2, opacity: 0.85, dashArray: '6 6', interactive: false },
        ).addTo(camada)
      }
      L.circleMarker([cliente.lat, cliente.lng], { radius: 6, color: '#ffffff', weight: 2, fillColor: COR_OFFLINE, fillOpacity: 1 })
        .bindTooltip(texto(cliente.cpe.client_complete_name || cliente.cpe.username || 'Cliente'), { direction: 'top', offset: [0, -8] })
        .on('click', () => onEscolherRef.current({ tipo: 'cliente', cpePk: cliente.cpe.pk! }))
        .addTo(camada)
    }

    for (const cto of ctos) {
      const tamanho = raioBolha(cto.cpes.length) * 2
      // Cor da fibra da CTO (ABNT mais próxima); número em preto ou branco conforme o fundo.
      const fundo = corMaisProxima(cto.dp.cor)?.hex ?? COR_PADRAO_CTO
      // Estilo pelo DOM: a CSP (style-src 'self') descarta style="" vindo de HTML em texto.
      const bolha = document.createElement('span')
      bolha.textContent = String(cto.cpes.length)
      Object.assign(bolha.style, {
        width: `${tamanho}px`,
        height: `${tamanho}px`,
        background: fundo,
        color: textoSobre(fundo),
      })
      L.marker([cto.lat, cto.lng], {
        icon: L.divIcon({
          className: 'mapa-offline-bolha',
          html: bolha,
          iconSize: [tamanho, tamanho],
          iconAnchor: [tamanho / 2, tamanho / 2],
        }),
        keyboard: true,
        title: `${cto.dp.name}: ${cto.cpes.length} offline`,
        zIndexOffset: 1000 + cto.cpes.length,
      })
        .on('click', () => onEscolherRef.current({ tipo: 'cto', dpPk: cto.dp.pk }))
        .addTo(camada)
    }

    // Enquadra uma vez por conjunto; atualizar a lista sem mudar o conjunto não mexe no zoom.
    if (enquadradoRef.current !== chave) {
      enquadradoRef.current = chave
      const pontos: [number, number][] = [...ctos.map((c): [number, number] => [c.lat, c.lng]), ...clientes.map((c): [number, number] => [c.lat, c.lng])]
      if (pontos.length > 0) mapa.fitBounds(L.latLngBounds(pontos), { padding: [40, 40], maxZoom: 17 })
    }
    vocePontoRef.current?.bringToFront()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  // "Você": só muda de lugar.
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    if (!minhaLocalizacao) {
      vocePontoRef.current?.remove()
      voceCirculoRef.current?.remove()
      vocePontoRef.current = null
      voceCirculoRef.current = null
      return
    }
    const posicao: [number, number] = [minhaLocalizacao.lat, minhaLocalizacao.lng]
    if (precisaoM == null) {
      voceCirculoRef.current?.remove()
      voceCirculoRef.current = null
    } else if (voceCirculoRef.current) {
      voceCirculoRef.current.setLatLng(posicao).setRadius(precisaoM)
    } else {
      voceCirculoRef.current = L.circle(posicao, {
        radius: precisaoM,
        color: '#1a73e8',
        weight: 1,
        fillColor: '#1a73e8',
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(mapa)
    }
    if (vocePontoRef.current) {
      vocePontoRef.current.setLatLng(posicao)
    } else {
      vocePontoRef.current = L.circleMarker(posicao, { radius: 7, color: '#ffffff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1 })
        .bindTooltip('Você', { direction: 'top', offset: [0, -8] })
        .addTo(mapa)
    }
  }, [minhaLocalizacao?.lat, minhaLocalizacao?.lng, precisaoM])

  function irParaMinhaLocalizacao() {
    if (!minhaLocalizacao) {
      onSemLocalizacao()
      return
    }
    mapaRef.current?.setView([minhaLocalizacao.lat, minhaLocalizacao.lng], 17)
  }

  return (
    <div className={`mapa-cto-moldura${ampliado ? ' mapa-cto-tela-cheia' : ''}`}>
      <div ref={divRef} className="mapa-cto-mapa mapa-offline-mapa" data-sem-arrastar />
      <button
        type="button"
        className="mapa-cto-localizar"
        onClick={irParaMinhaLocalizacao}
        aria-label="Centralizar o mapa na minha localização"
        title="Minha localização"
      >
        <LuLocateFixed size={20} />
      </button>
      <button
        type="button"
        className="mapa-cto-controle mapa-cto-google"
        onClick={() => setAmpliado((v) => !v)}
        aria-label={ampliado ? 'Reduzir o mapa' : 'Ampliar o mapa'}
        title={ampliado ? 'Reduzir' : 'Ampliar'}
      >
        {ampliado ? <LuMinimize2 size={18} /> : <LuMaximize2 size={18} />}
      </button>
      <div className="mapa-cto-legenda">
        <span>
          <i className="mapa-offline-legenda-cto" /> CTO: nº de offline
        </span>
        <span>
          <i style={{ background: COR_OFFLINE }} /> Cliente
        </span>
        <span>
          <i style={{ background: '#1a73e8' }} /> Você
        </span>
      </div>
    </div>
  )
}
