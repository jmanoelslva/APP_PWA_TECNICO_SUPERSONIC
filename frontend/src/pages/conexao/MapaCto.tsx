import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LuExternalLink, LuLocateFixed, LuMaximize2, LuMinimize2 } from 'react-icons/lu'
import type { DpDto, ItemProjetoDto } from '../../api/client'
import CamadaProjeto, { DataProjeto, type Coordenadas, type FocoProjeto } from '../../components/CamadaProjeto'
import type { CamadaRede } from '../../utils/projetoRede'
import { distanciaMetros, formatarDistancia } from './localizacao'
import { corMaisProxima } from '../../utils/coresFibra'

export interface Ponto {
  lat: number
  lng: number
}

// Linha do endereço do cliente até uma CTO ligada a ele.
export interface Ligacao extends Ponto {
  rotulo: string
}

const COR_LIGACAO = '#ffffff'
const SEM_LIGACOES: Ligacao[] = []

// Conexão gravada numa CTO, no endereço do cliente (Mapa de CTOs).
export interface Conectado extends Ponto {
  rotulo: string
  online: boolean
}

// Traçado da CTO até os clientes ligados nela.
export interface ConectadosDaCto {
  origem: Ponto
  pontos: Conectado[]
}

const COR_CONECTADO_ONLINE = '#2e9e44'
const COR_CONECTADO_OFFLINE = '#d9463c'

// Mesmas imagens do mapa do painel do Controllr (Google satélite, sem chave).
const URL_SATELITE = 'https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}'
// Cor das CTOs sem dp_color.
const COR_PADRAO_CTO = '#555555'
const CAMADAS_OCULTAS: CamadaRede[] = []

// De longe, bolinhas menores para não virar uma mancha.
function raioCto(zoom: number, selecionada: boolean): number {
  if (selecionada) return 10
  return zoom < 14 ? 3 : zoom < 16 ? 5 : 7
}

// Tooltip como texto, nunca HTML.
function texto(conteudo: string): HTMLElement {
  const span = document.createElement('span')
  span.textContent = conteudo
  return span
}

function ocupacao(dp: DpDto): string {
  if (dp.ativos == null) return ''
  return dp.limite ? ` — ${dp.ativos}/${dp.limite}` : ` — ${dp.ativos} ativo(s)`
}

/** Mapa da CTO: CTOs do Controllr, técnico, endereço do cliente e o projeto (KMZ). Tocar só escolhe; gravar é no Salvar. */
export default function MapaCto({
  centro,
  dps,
  selecionadaPk,
  minhaLocalizacao,
  precisaoM,
  cliente,
  ligacoes = SEM_LIGACOES,
  conectados = null,
  onSelecionar,
  onSemLocalizacao,
  telaCheia = false,
  aoAmpliar,
  rede = false,
  foco = null,
  trechos,
  onEditarCeo,
  onEditarCabo,
}: {
  centro: Ponto
  dps: DpDto[]
  selecionadaPk: number | null
  minhaLocalizacao: Ponto | null
  precisaoM: number | null
  cliente: Ponto | null
  // Traçado (linha reta tracejada) do endereço do cliente até as CTOs dele.
  ligacoes?: Ligacao[]
  // Traçado (tracejado) da CTO tocada até os clientes gravados nela.
  conectados?: ConectadosDaCto | null
  onSelecionar: (dp: DpDto) => void
  // Botão "minha localização" tocado antes de o GPS responder.
  onSemLocalizacao: () => void
  // Mapa de CTOs: tela inteira; na Conexão só aumenta a altura.
  telaCheia?: boolean
  aoAmpliar?: (ampliado: boolean) => void
  // Rede óptica: projeto completo, com camadas e detalhes.
  rede?: boolean
  // Item do projeto escolhido na busca (Rede óptica).
  foco?: FocoProjeto | null
  // Trecho suspeito da queda escolhida (Rede óptica).
  trechos?: Coordenadas[]
  // Sem ele, a caixa de emenda só é consultada (Rede óptica).
  onEditarCeo?: (ceo: ItemProjetoDto) => void
  onEditarCabo?: (cabo: ItemProjetoDto) => void
}) {
  const divRef = useRef<HTMLDivElement>(null)
  const mapaRef = useRef<L.Map | null>(null)
  const camadasRef = useRef<{
    ctos: L.LayerGroup
    conectados: L.LayerGroup
    posicoes: L.LayerGroup
  } | null>(null)
  const vocePontoRef = useRef<L.CircleMarker | null>(null)
  const voceCirculoRef = useRef<L.Circle | null>(null)
  const onSelecionarRef = useRef(onSelecionar)
  const rendererCtosRef = useRef<L.Canvas | null>(null)
  const [mapaPronto, setMapaPronto] = useState<L.Map | null>(null)
  const [ampliado, setAmpliado] = useState(false)

  useEffect(() => {
    onSelecionarRef.current = onSelecionar
  }, [onSelecionar])

  useEffect(() => {
    if (!divRef.current) return
    const mapa = L.map(divRef.current, { zoomControl: true, attributionControl: true })
    L.tileLayer(URL_SATELITE, {
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      maxNativeZoom: 20,
      maxZoom: 21,
      attribution: 'Imagens © Google',
    }).addTo(mapa)
    mapa.createPane('ctos').style.zIndex = '410'
    camadasRef.current = {
      ctos: L.layerGroup().addTo(mapa),
      conectados: L.layerGroup().addTo(mapa),
      posicoes: L.layerGroup().addTo(mapa),
    }
    rendererCtosRef.current = L.canvas({ pane: 'ctos' })
    mapaRef.current = mapa
    setMapaPronto(mapa)
    return () => {
      mapa.remove()
      mapaRef.current = null
      camadasRef.current = null
      vocePontoRef.current = null
      voceCirculoRef.current = null
      rendererCtosRef.current = null
      setMapaPronto(null)
    }
  }, [])

  useEffect(() => {
    mapaRef.current?.setView([centro.lat, centro.lng], 18)
  }, [centro.lat, centro.lng])

  useEffect(() => {
    mapaRef.current?.invalidateSize()
    aoAmpliar?.(ampliado)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ampliado])

  // CTOs do Controllr
  useEffect(() => {
    const camadas = camadasRef.current
    const mapa = mapaRef.current
    const renderer = rendererCtosRef.current
    if (!camadas || !mapa || !renderer) return
    camadas.ctos.clearLayers()
    const marcadores: { marcador: L.CircleMarker; eSelecionada: boolean }[] = []
    let selecionada: L.CircleMarker | null = null
    for (const dp of dps) {
      if (dp.lat == null || dp.lng == null) continue
      const eSelecionada = dp.pk === selecionadaPk
      // Cor da fibra da CTO (tom ABNT mais próximo do cadastro).
      const marcador = L.circleMarker([dp.lat, dp.lng], {
        renderer,
        // O toque na CTO não segue para o projeto embaixo dela.
        bubblingMouseEvents: false,
        radius: raioCto(mapa.getZoom(), eSelecionada),
        color: eSelecionada ? '#ffffff' : '#000000',
        weight: eSelecionada ? 3 : 1,
        fillColor: corMaisProxima(dp.cor)?.hex ?? COR_PADRAO_CTO,
        fillOpacity: 0.95,
      })
      marcador.bindTooltip(texto(`${dp.name}${ocupacao(dp)}`), {
        permanent: eSelecionada,
        direction: 'top',
        offset: [0, -8],
      })
      marcador.on('click', () => onSelecionarRef.current(dp))
      marcador.addTo(camadas.ctos)
      marcadores.push({ marcador, eSelecionada })
      if (eSelecionada) selecionada = marcador
    }
    selecionada?.bringToFront()
    const aoMudarZoom = () => {
      for (const m of marcadores) m.marcador.setRadius(raioCto(mapa.getZoom(), m.eSelecionada))
    }
    mapa.on('zoomend', aoMudarZoom)
    return () => {
      mapa.off('zoomend', aoMudarZoom)
    }
  }, [dps, selecionadaPk])

  // Chave por valor: objetos recriados a cada render não redesenham.
  const chaveLigacoes = cliente
    ? `${cliente.lat},${cliente.lng}|${ligacoes.map((l) => `${l.lat},${l.lng},${l.rotulo}`).join(';')}`
    : ''

  // Redesenha só quando o cliente ou as CTOs mudam.
  useEffect(() => {
    const camadas = camadasRef.current
    if (!camadas) return
    camadas.posicoes.clearLayers()
    if (cliente) {
      for (const ligacao of ligacoes) {
        const metros = distanciaMetros(cliente.lat, cliente.lng, ligacao.lat, ligacao.lng)
        // Rótulo ao lado da linha, conforme a inclinação.
        const dx = Math.abs(ligacao.lng - cliente.lng) * Math.cos((cliente.lat * Math.PI) / 180)
        const dy = Math.abs(ligacao.lat - cliente.lat)
        const deitada = dx >= dy
        L.polyline(
          [
            [cliente.lat, cliente.lng],
            [ligacao.lat, ligacao.lng],
          ],
          { color: COR_LIGACAO, weight: 3, opacity: 0.95, dashArray: '8 6', interactive: false },
        )
          .bindTooltip(texto(`${ligacao.rotulo} · ${formatarDistancia(metros)}`), {
            permanent: true,
            direction: deitada ? 'top' : 'right',
            offset: deitada ? [0, -6] : [8, 0],
            className: 'mapa-cto-ligacao',
          })
          .addTo(camadas.posicoes)
      }
      L.circleMarker([cliente.lat, cliente.lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#2e9e44',
        fillOpacity: 1,
      })
        .bindTooltip('Endereço do cliente', { direction: 'top', offset: [0, -8] })
        .addTo(camadas.posicoes)
    }
    // "Você" continua por cima do cliente.
    vocePontoRef.current?.bringToFront()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveLigacoes])

  // Conexões da CTO tocada: verde online, vermelho offline.
  const chaveConectados = conectados
    ? `${conectados.origem.lat},${conectados.origem.lng}|${conectados.pontos
        .map((p) => `${p.lat},${p.lng},${p.rotulo},${p.online}`)
        .join(';')}`
    : ''
  useEffect(() => {
    const camadas = camadasRef.current
    const mapa = mapaRef.current
    if (!camadas || !mapa) return
    camadas.conectados.clearLayers()
    if (!conectados || conectados.pontos.length === 0) return
    const { origem } = conectados
    for (const ponto of conectados.pontos) {
      const cor = ponto.online ? COR_CONECTADO_ONLINE : COR_CONECTADO_OFFLINE
      const metros = distanciaMetros(origem.lat, origem.lng, ponto.lat, ponto.lng)
      L.polyline(
        [
          [origem.lat, origem.lng],
          [ponto.lat, ponto.lng],
        ],
        { color: cor, weight: 2, opacity: 0.9, dashArray: '6 6', interactive: false },
      ).addTo(camadas.conectados)
      L.circleMarker([ponto.lat, ponto.lng], { radius: 6, color: '#ffffff', weight: 2, fillColor: cor, fillOpacity: 1 })
        .bindTooltip(texto(`${ponto.rotulo} · ${ponto.online ? 'online' : 'offline'} · ${formatarDistancia(metros)}`), {
          direction: 'top',
          offset: [0, -8],
        })
        .addTo(camadas.conectados)
    }
    // Enquadra a CTO e os clientes uma vez por CTO/lista.
    mapa.fitBounds(
      L.latLngBounds([[origem.lat, origem.lng], ...conectados.pontos.map((p): [number, number] => [p.lat, p.lng])]),
      { padding: [40, 40], maxZoom: 19 },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveConectados])

  // Marcadores do técnico só mudam de lugar.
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
    // Círculo de incerteza do GPS, como no Google Maps.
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
      vocePontoRef.current = L.circleMarker(posicao, {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#1a73e8',
        fillOpacity: 1,
      })
        .bindTooltip('Você', { direction: 'top', offset: [0, -8] })
        .addTo(mapa)
    }
  }, [minhaLocalizacao?.lat, minhaLocalizacao?.lng, precisaoM])

  // Enquadra o traçado uma vez por cliente/CTO.
  const chaveEnquadrar = cliente ? `${cliente.lat},${cliente.lng}|${ligacoes.map((l) => `${l.lat},${l.lng}`).join(';')}` : ''
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa || !cliente || ligacoes.length === 0) return
    const limites = L.latLngBounds([[cliente.lat, cliente.lng], ...ligacoes.map((l): [number, number] => [l.lat, l.lng])])
    mapa.fitBounds(limites, { padding: [40, 40], maxZoom: 19 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveEnquadrar])

  function irParaMinhaLocalizacao() {
    if (!minhaLocalizacao) {
      onSemLocalizacao()
      return
    }
    mapaRef.current?.setView([minhaLocalizacao.lat, minhaLocalizacao.lng], 19)
  }

  const linkGoogleMaps = `https://www.google.com/maps/search/?api=1&query=${centro.lat},${centro.lng}`

  return (
    <div className="mapa-cto">
      <div className={`mapa-cto-moldura${telaCheia && ampliado ? ' mapa-cto-tela-cheia' : ''}`}>
        <div ref={divRef} className={`mapa-cto-mapa${ampliado ? ' mapa-cto-mapa-ampliado' : ''}`} data-sem-arrastar />
        <button
          type="button"
          className="mapa-cto-localizar"
          onClick={irParaMinhaLocalizacao}
          aria-label="Centralizar o mapa na minha localização"
          title="Minha localização"
        >
          <LuLocateFixed size={20} />
        </button>
        {/* Ampliar e Google Maps dentro do mapa (canto superior direito), no
            estilo do botão de localização — embaixo do mapa fica só o que é
            da tela (ex.: "Salvar CTO" na Conexão). */}
        <a
          href={linkGoogleMaps}
          target="_blank"
          rel="noopener noreferrer"
          className="mapa-cto-controle mapa-cto-google"
          aria-label="Abrir no Google Maps"
          title="Abrir no Google Maps"
        >
          <LuExternalLink size={20} />
        </a>
        <button
          type="button"
          className="mapa-cto-controle mapa-cto-ampliar"
          onClick={() => setAmpliado((valor) => !valor)}
          aria-label={ampliado ? 'Reduzir o mapa' : 'Ampliar o mapa'}
          title={ampliado ? 'Reduzir' : 'Ampliar'}
        >
          {ampliado ? <LuMinimize2 size={20} /> : <LuMaximize2 size={20} />}
        </button>
        {/* Legenda dentro do mapa, no canto inferior esquerdo (como no
            Google Maps); cada item com o marcador e o nome juntos. */}
        <div className="mapa-cto-legenda">
          <span>
            <i style={{ background: '#1a73e8' }} /> Você
          </span>
          {cliente && (
            <span>
              <i style={{ background: '#2e9e44' }} /> Cliente
            </span>
          )}
          {cliente && ligacoes.length > 0 && (
            <span>
              <i className="mapa-cto-legenda-ligacao" /> Até a CTO
            </span>
          )}
          {rede && <DataProjeto />}
        </div>
        {rede && mapaPronto && (
          <CamadaProjeto
            mapa={mapaPronto}
            dps={dps}
            ctoSelecionada={dps.find((dp) => dp.pk === selecionadaPk)?.name ?? null}
            minhaLocalizacao={minhaLocalizacao}
            precisaoM={precisaoM}
            foco={foco}
            trechos={trechos}
            onSelecionarCto={onSelecionar}
            onEditarCeo={onEditarCeo}
            onEditarCabo={onEditarCabo}
            chavePreferencia="supersonic-mapa-camadas-ocultas"
            ocultasPadrao={CAMADAS_OCULTAS}
          />
        )}
      </div>
    </div>
  )
}
