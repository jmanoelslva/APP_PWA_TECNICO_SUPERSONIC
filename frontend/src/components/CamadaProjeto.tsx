import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import { Link, useNavigate } from 'react-router-dom'
import { FaWhatsapp } from 'react-icons/fa'
import { LuCheck, LuClipboardList, LuDownload, LuGitCompareArrows, LuLayers, LuNavigation, LuPencil, LuUnplug, LuUpload, LuX } from 'react-icons/lu'
import { ApiError, baixarProjetoRede, enviarProjetoRede, type DpDto, type ItemProjetoDto } from '../api/client'
import { registrarRompimento } from '../api/campo'
import { useSessao } from '../auth/useSessao'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { carregarProjetoRede, useProjetoRede } from '../hooks/useProjetoRede'
import { distanciaMetros, formatarDistancia } from '../pages/conexao/localizacao'
import { baixarArquivo } from '../utils/auditoriaCsv'
import { fibrasDoCabo, type DestinoFibra } from '../utils/fibrasCabo'
import { formatarTamanho } from '../utils/firmwares'
import { formatarData } from '../utils/formatacao'
import { pontoMaisPerto, pontoNaPosicao, pontosDoCabo, projetarNoCabo } from '../utils/cabosRede'
import { guardarMarcas, juntarMarcas, lerMarcas, mensagemRompimento, metrosExatos, type MarcaRompimento } from '../utils/marcaRompimento'
import { CAMADAS_REDE, camadaDe, compararCtos, nomeCeoValido, pontoDoItem, ramalDe, resumoDoItem, type CamadaRede, type Coordenada } from '../utils/projetoRede'
import FibrasDoCabo from './FibrasDoCabo'
import FolhaConferencia from './FolhaConferencia'
import FormRompimento from './FormRompimento'
import { useToast } from './Toast/useToast'
import UltimaAlteracao from './UltimaAlteracao'
import './CamadaProjeto.css'

const COR_PADRAO = '#ffcc00'
const COR_DIVERGENCIA = '#ff9800'
const COR_FALHA = '#ff1744'
const SEM_TRECHOS: Coordenadas[] = []
const OPACIDADE_FORA_DO_RAMAL = 0.25
// Alcance do dedo, em pixels.
const TOQUE_PONTO = 20
const TOQUE_LINHA = 14
const MAXIMO_NO_TOQUE = 5
const COR_VOCE = '#1a73e8'
const SEM_DPS: DpDto[] = []

export type Coordenadas = [number, number][]

export interface FocoProjeto {
  item: ItemProjetoDto
}

/** Data do KMZ, na legenda do mapa. */
export function DataProjeto() {
  const { atualizadoEm } = useProjetoRede()
  return atualizadoEm ? <span>Projeto {formatarData(atualizadoEm)}</span> : null
}

function lerOcultas(chave: string, padrao: CamadaRede[]): Set<CamadaRede> {
  try {
    const salvo = JSON.parse(localStorage.getItem(chave) ?? 'null')
    return new Set(Array.isArray(salvo) ? salvo : padrao)
  } catch {
    return new Set(padrao)
  }
}

function Simbolo({ tipo }: { tipo: string }) {
  return (
    <span className="folha-projeto-marca" aria-hidden="true">
      <i className={`projeto-simbolo projeto-simbolo-${tipo}`} />
    </span>
  )
}

/** Projeto da rede sobre um mapa Leaflet: cabos, símbolos, ramal em destaque, detalhe ao tocar e camadas. */
export default function CamadaProjeto({
  mapa,
  dps = SEM_DPS,
  ctoSelecionada = null,
  minhaLocalizacao,
  precisaoM,
  foco = null,
  trechos = SEM_TRECHOS,
  onSelecionarCto,
  onEditarCeo,
  onEditarCabo,
  chavePreferencia,
  ocultasPadrao,
}: {
  mapa: L.Map
  // CTOs do Controllr para a comparação; vazio não compara.
  dps?: DpDto[]
  ctoSelecionada?: string | null
  minhaLocalizacao: Coordenada | null
  precisaoM: number | null
  // Item escolhido na busca: centraliza e abre o detalhe.
  foco?: FocoProjeto | null
  // Trecho suspeito da queda escolhida: destaca e enquadra.
  trechos?: Coordenadas[]
  onSelecionarCto: (dp: DpDto) => void
  onEditarCeo?: (ceo: ItemProjetoDto) => void
  onEditarCabo?: (cabo: ItemProjetoDto) => void
  chavePreferencia: string
  ocultasPadrao: CamadaRede[]
}) {
  const projeto = useProjetoRede()
  const { tecnico } = useSessao()
  const admin = tecnico?.admin === true
  const { itens } = projeto
  const [ocultas, setOcultas] = useState(() => lerOcultas(chavePreferencia, ocultasPadrao))
  const [camadasAbertas, setCamadasAbertas] = useState(false)
  // Itens do toque; o primeiro é o detalhado.
  const [tocados, setTocados] = useState<{ itens: ItemProjetoDto[]; ponto: Coordenada } | null>(null)
  const [destaque, setDestaque] = useState<ItemProjetoDto | null>(null)
  const [conferindo, setConferindo] = useState(false)
  const [rompimentos, setRompimentos] = useState(lerMarcas)
  const [rompimentoAberto, setRompimentoAberto] = useState<MarcaRompimento | null>(null)
  // Escolha do ponto da medição: a janela do cabo fica escondida até confirmar.
  const [pedido, setPedido] = useState<{ cabo: ItemProjetoDto; inicio: Coordenada; concluir: (ponto: Coordenada) => void } | null>(null)

  const divergencias = useMemo(() => compararCtos(itens, dps), [itens, dps])
  const presentes = useMemo(() => new Set(itens.map(camadaDe)), [itens])
  const visiveis = useMemo(
    () => [...itens.filter((i) => camadaDe(i) !== 'ctos' && !ocultas.has(camadaDe(i))), ...divergencias.soNoProjeto],
    [itens, ocultas, divergencias],
  )
  const ramalPedido = ramalDe(ctoSelecionada)
  // Sem cabo desse ramal no projeto, nada é apagado.
  const ramal = useMemo(
    () => (ramalPedido && itens.some((i) => i.tipo === 'linha' && ramalDe(i.nome) === ramalPedido) ? ramalPedido : null),
    [ramalPedido, itens],
  )

  // Panes abaixo das CTOs e um só canvas por mapa.
  const desenho = useMemo(() => {
    if (!mapa.getPane('projeto')) mapa.createPane('projeto').style.zIndex = '390'
    if (!mapa.getPane('projeto-simbolos')) mapa.createPane('projeto-simbolos').style.zIndex = '395'
    return { renderer: L.canvas({ pane: 'projeto' }), itens: L.layerGroup(), destaque: L.layerGroup() }
  }, [mapa])

  useEffect(() => {
    desenho.itens.addTo(mapa)
    desenho.destaque.addTo(mapa)
    const aoMudarZoom = () => {
      const zoom = mapa.getZoom()
      mapa.getContainer().classList.toggle('projeto-longe', zoom < 16)
      mapa.getContainer().classList.toggle('projeto-muito-longe', zoom < 14)
    }
    aoMudarZoom()
    mapa.on('zoomend', aoMudarZoom)
    return () => {
      mapa.off('zoomend', aoMudarZoom)
      desenho.itens.remove()
      desenho.destaque.remove()
    }
  }, [mapa, desenho])

  useEffect(() => {
    const grupo = desenho.itens
    grupo.clearLayers()
    const comum = { renderer: desenho.renderer, pane: 'projeto', interactive: false }
    const linhas: { item: ItemProjetoDto; backbone: boolean; opacidade: number }[] = []
    for (const item of visiveis) {
      const camada = camadaDe(item)
      const opacidade = ramal && ramalDe(item.nome) !== ramal ? OPACIDADE_FORA_DO_RAMAL : 1
      const cor = item.cor || COR_PADRAO
      if (item.tipo === 'linha') {
        linhas.push({ item, backbone: camada === 'backbone', opacidade })
      } else if (item.tipo === 'poligono') {
        L.polygon(item.coords, { ...comum, color: cor, weight: 1, fillOpacity: 0.15 }).addTo(grupo)
      } else {
        const simbolo = document.createElement('span')
        simbolo.className = `projeto-simbolo projeto-simbolo-${camada === 'ctos' ? 'so-projeto' : camada}`
        L.marker(item.coords[0], {
          icon: L.divIcon({ className: 'projeto-marcador', html: simbolo, iconSize: [20, 20] }),
          pane: 'projeto-simbolos',
          interactive: false,
          keyboard: false,
          opacity: opacidade,
        }).addTo(grupo)
      }
    }
    // Backbone embaixo, com contorno; o ramal escolhido por cima de tudo.
    linhas.sort((a, b) => Number(b.backbone) - Number(a.backbone) || a.opacidade - b.opacidade)
    for (const { item, backbone, opacidade } of linhas) {
      if (backbone) L.polyline(item.coords, { ...comum, color: '#000000', weight: 9, opacity: 0.6 * opacidade }).addTo(grupo)
      const espessura = backbone ? 5 : ramal && opacidade === 1 ? 4 : 3
      L.polyline(item.coords, { ...comum, color: item.cor || COR_PADRAO, weight: espessura, opacity: 0.95 * opacidade }).addTo(grupo)
    }
    for (const dp of divergencias.soNoControllr) {
      if (dp.lat == null || dp.lng == null) continue
      L.circleMarker([dp.lat, dp.lng], { ...comum, radius: 13, color: COR_DIVERGENCIA, weight: 3, fill: false }).addTo(grupo)
    }
  }, [desenho, visiveis, ramal, divergencias])

  // CTO escolhida: o destaque passa a ser o ramal dela.
  useEffect(() => {
    if (ctoSelecionada) setDestaque(null)
  }, [ctoSelecionada])

  // Item aberto com halo branco; continua depois de fechar a janela.
  useEffect(() => {
    const grupo = desenho.destaque
    grupo.clearLayers()
    if (!destaque) return
    const comum = { renderer: desenho.renderer, pane: 'projeto', interactive: false }
    if (destaque.tipo === 'ponto') {
      L.circleMarker(destaque.coords[0], { ...comum, radius: 15, color: '#ffffff', weight: 4, fillColor: '#000000', fillOpacity: 0.35 }).addTo(grupo)
    } else {
      L.polyline(destaque.coords, { ...comum, color: '#ffffff', weight: 11, opacity: 0.85 }).addTo(grupo)
      L.polyline(destaque.coords, { ...comum, color: destaque.cor || COR_PADRAO, weight: 5 }).addTo(grupo)
    }
  }, [desenho, destaque, visiveis, ramal])

  // Trecho suspeito, por cima dos cabos e abaixo das caixas.
  useEffect(() => {
    if (trechos.length === 0) return
    const grupo = L.layerGroup().addTo(mapa)
    const comum = { renderer: desenho.renderer, pane: 'projeto', interactive: false }
    for (const coords of trechos) {
      L.polyline(coords, { ...comum, color: '#ffffff', weight: 13, opacity: 0.9 }).addTo(grupo)
      L.polyline(coords, { ...comum, color: COR_FALHA, weight: 8 }).addTo(grupo)
    }
    mapa.fitBounds(L.latLngBounds(trechos.flat()), { padding: [40, 40], maxZoom: 18 })
    return () => {
      grupo.remove()
    }
    // Redesenho dos cabos: volta para cima deles.
  }, [mapa, desenho, trechos, visiveis, ramal])

  useEffect(() => {
    if (rompimentos.length === 0) return
    const faixa = L.layerGroup().addTo(mapa)
    const comum = { renderer: desenho.renderer, pane: 'projeto', interactive: false }
    for (const coords of rompimentos.flatMap((r) => r.faixa)) {
      L.polyline(coords, { ...comum, color: '#ffffff', weight: 13, opacity: 0.9 }).addTo(faixa)
      L.polyline(coords, { ...comum, color: COR_FALHA, weight: 8 }).addTo(faixa)
    }
    for (const { medidoEm } of rompimentos) {
      if (medidoEm) L.circleMarker(medidoEm, { ...comum, radius: 8, color: '#ffffff', weight: 3, fillColor: COR_VOCE, fillOpacity: 1 }).addTo(faixa)
    }
    return () => {
      faixa.remove()
    }
    // Redesenho dos cabos: volta para cima deles.
  }, [mapa, desenho, rompimentos, visiveis, ramal])

  useEffect(() => {
    const grupo = L.layerGroup().addTo(mapa)
    for (const marca of rompimentos) {
      const simbolo = document.createElement('span')
      simbolo.className = 'projeto-rompimento'
      L.marker(marca.ponto, {
        icon: L.divIcon({ className: 'projeto-marcador-rompimento', html: simbolo, iconSize: [44, 44] }),
        title: `Rompimento: ${marca.texto}`,
        zIndexOffset: 1000,
        bubblingMouseEvents: false,
      })
        .on('click', () => setRompimentoAberto(marca))
        .addTo(grupo)
    }
    return () => {
      grupo.remove()
    }
  }, [mapa, rompimentos])

  function salvarMarcas(marcas: MarcaRompimento[]) {
    setRompimentos(marcas)
    guardarMarcas(marcas)
  }

  function enquadrar(marcas: MarcaRompimento[]) {
    // Espaço embaixo para a janela do resultado.
    mapa.fitBounds(L.latLngBounds(marcas.flatMap((m) => [[m.ponto.lat, m.ponto.lng] as [number, number], ...m.faixa.flat()])), {
      paddingTopLeft: [40, 40],
      paddingBottomRight: [40, Math.min(260, mapa.getSize().y / 2)],
      maxZoom: 18,
    })
  }

  // O canvas das CTOs cobre este: o toque é resolvido aqui, pela distância em pixels.
  useEffect(() => {
    const aoTocar = (evento: L.LeafletMouseEvent) => {
      const alvo = evento.originalEvent.target as Element | null
      if (alvo && alvo.tagName !== 'CANVAS' && alvo.closest('.leaflet-interactive')) return
      const longe = mapa.getZoom() < 14
      const achados: { item: ItemProjetoDto; ordem: number }[] = []
      for (const item of visiveis) {
        if (item.tipo === 'poligono') continue
        const pontos = item.coords.map((c) => mapa.latLngToContainerPoint(c))
        if (item.tipo === 'ponto') {
          const d = pontos[0].distanceTo(evento.containerPoint)
          if (!longe && d <= TOQUE_PONTO) achados.push({ item, ordem: d })
        } else {
          let d = Infinity
          for (let i = 1; i < pontos.length; i++) {
            d = Math.min(d, L.LineUtil.pointToSegmentDistance(evento.containerPoint, pontos[i - 1], pontos[i]))
          }
          // Caixa vem antes de cabo no mesmo lugar.
          if (d <= TOQUE_LINHA) achados.push({ item, ordem: 100 + d })
        }
      }
      if (achados.length === 0) {
        setDestaque(null)
        return
      }
      achados.sort((a, b) => a.ordem - b.ordem)
      const lista = achados.slice(0, MAXIMO_NO_TOQUE).map((a) => a.item)
      setTocados({ itens: lista, ponto: { lat: evento.latlng.lat, lng: evento.latlng.lng } })
      setDestaque(lista[0])
    }
    mapa.on('click', aoTocar)
    return () => {
      mapa.off('click', aoTocar)
    }
  }, [mapa, visiveis])

  useEffect(() => {
    if (!foco) return
    const { item } = foco
    if (item.tipo === 'ponto') mapa.setView(item.coords[0], 18)
    else mapa.fitBounds(L.latLngBounds(item.coords), { padding: [30, 30], maxZoom: 18 })
    setTocados({ itens: [item], ponto: pontoDoItem(item) })
    setDestaque(item)
  }, [mapa, foco])

  function irParaFibra(destino: DestinoFibra) {
    if (destino.tipo === 'cto') {
      setTocados(null)
      onSelecionarCto(destino.dp)
      return
    }
    const { item } = destino
    mapa.setView(item.coords[0], 18)
    setTocados({ itens: [item], ponto: pontoDoItem(item) })
    setDestaque(item)
  }

  function alternar(camada: CamadaRede) {
    const novas = new Set(ocultas)
    if (!novas.delete(camada)) novas.add(camada)
    setOcultas(novas)
    try {
      localStorage.setItem(chavePreferencia, JSON.stringify([...novas]))
    } catch {
      // sem armazenamento: vale só nesta tela
    }
  }

  const semProjeto = projeto.situacao === 'ausente'
  const editarItem = tocados?.itens[0].tipo === 'linha' ? onEditarCabo : tocados && camadaDe(tocados.itens[0]) === 'emendas' ? onEditarCeo : undefined
  return (
    <>
      {(!semProjeto || admin) && (
        <button
          type="button"
          className="mapa-cto-controle mapa-cto-camadas"
          onClick={() => {
            setCamadasAbertas(true)
            if (projeto.situacao === 'erro') void carregarProjetoRede()
          }}
          aria-label="Camadas do projeto da rede"
          title="Camadas do projeto"
        >
          <LuLayers size={18} />
        </button>
      )}
      {camadasAbertas &&
        createPortal(
          <FolhaCamadas
            presentes={presentes}
            ocultas={ocultas}
            soNoProjeto={divergencias.soNoProjeto.map((i) => i.nome)}
            soNoControllr={divergencias.soNoControllr.map((dp) => dp.name)}
            admin={admin}
            onConferir={() => {
              setCamadasAbertas(false)
              setConferindo(true)
            }}
            onAlternar={alternar}
            onFechar={() => setCamadasAbertas(false)}
          />,
          document.body,
        )}
      {conferindo &&
        createPortal(
          <FolhaConferencia
            itens={itens}
            dps={dps}
            onIr={({ lat, lng }) => {
              setConferindo(false)
              mapa.setView([lat, lng], 19)
            }}
            onFechar={() => setConferindo(false)}
          />,
          document.body,
        )}
      {pedido && (
        <EscolhaDoPonto
          mapa={mapa}
          cabo={pedido.cabo}
          itens={itens}
          inicio={pedido.inicio}
          onConfirmar={(ponto) => {
            pedido.concluir(ponto)
            setPedido(null)
          }}
          onCancelar={() => setPedido(null)}
        />
      )}
      {rompimentoAberto &&
        createPortal(
          <FolhaRompimento
            key={`${rompimentoAberto.ponto.lat},${rompimentoAberto.ponto.lng}`}
            marca={rompimentoAberto}
            outras={rompimentos.filter((r) => r !== rompimentoAberto)}
            minhaLocalizacao={minhaLocalizacao}
            onAbrir={(marca) => {
              setRompimentoAberto(marca)
              enquadrar([marca])
            }}
            onRegistrada={(registro) => {
              const registrada = { ...rompimentoAberto, registro }
              salvarMarcas(rompimentos.map((r) => (r === rompimentoAberto ? registrada : r)))
              setRompimentoAberto(registrada)
            }}
            onApagar={() => {
              salvarMarcas(rompimentos.filter((r) => r !== rompimentoAberto))
              setRompimentoAberto(null)
            }}
            onFechar={() => setRompimentoAberto(null)}
          />,
          document.body,
        )}
      {tocados &&
        createPortal(
          <FolhaItem
            projeto={itens}
            dps={dps}
            onIrFibra={irParaFibra}
            onEditar={
              editarItem
                ? () => {
                    editarItem(tocados.itens[0])
                    setTocados(null)
                    setDestaque(null)
                  }
                : undefined
            }
            escondida={pedido !== null}
            precisaoM={precisaoM}
            onPedirPonto={(cabo, concluir, inicio) => {
              // Longe do cabo, o GPS levaria o pino para uma ponta qualquer.
              const vale = inicio && projetarNoCabo([inicio.lat, inicio.lng], cabo.coords).distancia < 200
              setPedido({ cabo, concluir, inicio: vale ? inicio : tocados.ponto })
            }}
            onMarcar={(marcas) => {
              setTocados(null)
              salvarMarcas(juntarMarcas(rompimentos, marcas))
              setRompimentoAberto(marcas[0])
              enquadrar(marcas)
            }}
            itens={tocados.itens}
            ponto={tocados.ponto}
            minhaLocalizacao={minhaLocalizacao}
            onEscolher={(item) => {
              setTocados({ ...tocados, itens: [item, ...tocados.itens.filter((i) => i !== item)] })
              setDestaque(item)
            }}
            onFechar={() => setTocados(null)}
          />,
          document.body,
        )}
    </>
  )
}

/** Pino preso ao cabo: o técnico arrasta, ou toca no mapa, até onde mediu e confirma. */
function EscolhaDoPonto({
  mapa,
  cabo,
  itens,
  inicio,
  onConfirmar,
  onCancelar,
}: {
  mapa: L.Map
  cabo: ItemProjetoDto
  itens: ItemProjetoDto[]
  inicio: Coordenada
  onConfirmar: (ponto: Coordenada) => void
  onCancelar: () => void
}) {
  useFecharComVoltar(true, onCancelar)
  const [posicao, setPosicao] = useState(() => projetarNoCabo([inicio.lat, inicio.lng], cabo.coords).posicao)
  const inicialRef = useRef(posicao)
  const pontos = useMemo(() => pontosDoCabo(cabo, itens), [cabo, itens])
  const perto = pontoMaisPerto(pontos, posicao)

  useEffect(() => {
    const comeco = pontoNaPosicao(cabo.coords, inicialRef.current)
    const simbolo = document.createElement('span')
    simbolo.className = 'projeto-pino'
    const pino = L.marker(comeco, {
      icon: L.divIcon({ className: 'projeto-marcador-pino', html: simbolo, iconSize: [48, 56], iconAnchor: [24, 54] }),
      draggable: true,
      autoPan: true,
      keyboard: false,
      zIndexOffset: 2000,
    }).addTo(mapa)
    // De longe não se separa um poste do outro.
    mapa.setView(comeco, Math.max(mapa.getZoom(), 18))
    let soltoEm = 0
    const levar = ({ lat, lng }: L.LatLng) => {
      const nova = projetarNoCabo([lat, lng], cabo.coords).posicao
      pino.setLatLng(pontoNaPosicao(cabo.coords, nova))
      setPosicao(nova)
    }
    pino.on('drag', () => levar(pino.getLatLng()))
    pino.on('dragend', () => {
      soltoEm = Date.now()
    })
    // Na captura: CTOs e marcadores não recebem o toque durante a escolha.
    const area = mapa.getContainer()
    const aoTocar = (evento: MouseEvent) => {
      const alvo = evento.target as Element
      if (alvo.closest('.leaflet-control-container')) return
      evento.stopImmediatePropagation()
      // Fim de arrasto não é toque; moved() falta nos tipos do Leaflet.
      const arrastou = (mapa.dragging as unknown as { moved: () => boolean }).moved() || Date.now() - soltoEm < 300
      if (!arrastou && !alvo.closest('.projeto-marcador-pino')) levar(mapa.mouseEventToLatLng(evento))
    }
    area.addEventListener('click', aoTocar, true)
    return () => {
      area.removeEventListener('click', aoTocar, true)
      pino.remove()
    }
  }, [mapa, cabo])

  function confirmar() {
    const [lat, lng] = pontoNaPosicao(cabo.coords, posicao)
    onConfirmar({ lat, lng })
  }

  return (
    <div className="projeto-escolha-ponto">
      <p>Arraste o pino até onde você mediu</p>
      <p className="folha-projeto-resumo" role="status">
        A {metrosExatos(perto.metros)} de {perto.nome}
      </p>
      <div className="folha-projeto-acoes">
        <button type="button" className="botao botao-secundario" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="button" className="botao botao-primario" onClick={confirmar}>
          <LuCheck size={18} aria-hidden="true" /> Confirmar
        </button>
      </div>
    </div>
  )
}

function FolhaRompimento({
  marca,
  outras,
  minhaLocalizacao,
  onAbrir,
  onRegistrada,
  onApagar,
  onFechar,
}: {
  marca: MarcaRompimento
  outras: MarcaRompimento[]
  minhaLocalizacao: Coordenada | null
  onAbrir: (marca: MarcaRompimento) => void
  onRegistrada: (registro: number) => void
  onApagar: () => void
  onFechar: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const { ponto } = marca
  const navigate = useNavigate()
  const { toast } = useToast()
  const [registrando, setRegistrando] = useState(false)

  async function registrar() {
    setRegistrando(true)
    try {
      const { id } = await registrarRompimento({
        cabo: marca.cabo,
        lat: ponto.lat,
        lng: ponto.lng,
        texto: marca.texto,
        texto_faixa: marca.textoFaixa,
        perto: marca.perto,
        perto_m: marca.pertoM,
        faixa: marca.faixa,
      })
      onRegistrada(id)
      // Com outra marca por registrar, continua no mapa.
      if (outras.some((o) => o.registro === undefined)) {
        toast('Rompimento registrado.', 'sucesso')
        setRegistrando(false)
      } else navigate(`/rompimentos/${id}`, { viewTransition: true })
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Rompimento não registrado. Verificar a internet.')
      setRegistrando(false)
    }
  }
  return (
    <div className="folha-fundo folha-fundo-claro" onClick={onFechar}>
      <div
        className="folha folha-projeto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-rompimento-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folha-projeto-topo">
          <h2 id="folha-rompimento-titulo">Rompimento aproximado</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>
        <p className="folha-projeto-resumo">
          {marca.texto}
          {minhaLocalizacao &&
            ` · ${formatarDistancia(distanciaMetros(minhaLocalizacao.lat, minhaLocalizacao.lng, ponto.lat, ponto.lng))} de você`}
        </p>
        <p className="folha-projeto-resumo">{marca.textoFaixa}</p>
        {marca.aviso && <p className="form-rompimento-passou">{marca.aviso}</p>}
        <div className="folha-projeto-acoes">
          <a
            className="botao botao-secundario acao-ir"
            href={`https://www.google.com/maps/dir/?api=1&destination=${ponto.lat}%2C${ponto.lng}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <LuNavigation size={18} /> Rota
          </a>
          <a
            className="botao botao-secundario acao-contato"
            href={`https://wa.me/?text=${encodeURIComponent(mensagemRompimento(marca))}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <FaWhatsapp size={18} /> Enviar
          </a>
        </div>
        {marca.registro !== undefined ? (
          <Link to={`/rompimentos/${marca.registro}`} className="botao botao-primario botao-largo" viewTransition>
            <LuUnplug size={18} /> Abrir registro
          </Link>
        ) : (
          <button type="button" className="botao botao-primario botao-largo" disabled={registrando} aria-busy={registrando} onClick={() => void registrar()}>
            <LuUnplug size={18} /> {registrando ? 'Registrando…' : 'Registrar rompimento'}
          </button>
        )}
        <button type="button" className="botao botao-secundario botao-largo" onClick={onApagar}>
          Apagar marca
        </button>
        {outras.length > 0 && (
          <>
            <h3>Também marcados no mapa</h3>
            <ul className="folha-projeto-lista">
              {outras.map((o) => (
                <li key={`${o.ponto.lat},${o.ponto.lng}`}>
                  <button type="button" onClick={() => onAbrir(o)}>
                    <LuUnplug size={18} aria-hidden="true" />
                    <span>
                      {o.texto}
                      {o.registro !== undefined && ' · registrado'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

function FolhaItem({
  projeto,
  dps,
  onIrFibra,
  onEditar,
  escondida,
  precisaoM,
  onPedirPonto,
  onMarcar,
  itens,
  ponto,
  minhaLocalizacao,
  onEscolher,
  onFechar,
}: {
  projeto: ItemProjetoDto[]
  dps: DpDto[]
  onIrFibra: (destino: DestinoFibra) => void
  // Só caixa de emenda e cabo, com permissão.
  onEditar?: () => void
  escondida: boolean
  precisaoM: number | null
  onPedirPonto: (cabo: ItemProjetoDto, concluir: (ponto: Coordenada) => void, inicio: Coordenada | null) => void
  onMarcar: (marcas: MarcaRompimento[]) => void
  itens: ItemProjetoDto[]
  ponto: Coordenada
  minhaLocalizacao: Coordenada | null
  onEscolher: (item: ItemProjetoDto) => void
  onFechar: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const [item, ...outros] = itens
  // Caixa: a posição dela; cabo: o ponto tocado.
  const destino = item.tipo === 'ponto' ? pontoDoItem(item) : ponto
  const camada = camadaDe(item)
  const { fibras, resto } = useMemo(
    () => (item.tipo === 'linha' ? fibrasDoCabo(item, projeto, dps) : { fibras: [], resto: item.descricao ?? '' }),
    [item, projeto, dps],
  )
  const distancia = minhaLocalizacao
    ? `${formatarDistancia(distanciaMetros(minhaLocalizacao.lat, minhaLocalizacao.lng, destino.lat, destino.lng))} de você`
    : null
  return (
    <div className="folha-fundo" hidden={escondida} onClick={onFechar}>
      <div
        className="folha folha-projeto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-projeto-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folha-projeto-topo">
          <Simbolo tipo={camada === 'ctos' ? 'so-projeto' : camada} />
          <h2 id="folha-projeto-titulo">{item.nome || 'Sem nome'}</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>
        <p className="folha-projeto-resumo">
          {[resumoDoItem(item), camada === 'ctos' ? 'só no projeto' : null, distancia].filter(Boolean).join(' · ')}
        </p>
        {resto && <p className="folha-projeto-descricao">{resto}</p>}
        {fibras.length > 0 && <FibrasDoCabo fibras={fibras} onIr={onIrFibra} />}
        <div className={onEditar ? 'folha-projeto-acoes' : undefined}>
          <a
            className="botao botao-secundario botao-largo acao-ir"
            href={`https://www.google.com/maps/dir/?api=1&destination=${destino.lat}%2C${destino.lng}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <LuNavigation size={18} /> Rota
          </a>
          {onEditar && (
            <button type="button" className="botao botao-secundario botao-largo" onClick={onEditar}>
              <LuPencil size={18} /> Editar
            </button>
          )}
        </div>
        {camada === 'emendas' && nomeCeoValido(item.nome) && (
          <Link to={`/ficha/ceo/${nomeCeoValido(item.nome)}`} className="botao botao-secundario botao-largo" viewTransition>
            <LuClipboardList size={18} /> Ficha da caixa
          </Link>
        )}
        {item.tipo === 'linha' && (
          <FormRompimento
            key={item.nome}
            cabo={item}
            itens={projeto}
            minhaLocalizacao={minhaLocalizacao}
            precisaoM={precisaoM}
            onPedirPonto={(concluir, inicio) => onPedirPonto(item, concluir, inicio)}
            onMarcar={onMarcar}
          />
        )}
        {outros.length > 0 && (
          <>
            <h3>No mesmo ponto</h3>
            <ul className="folha-projeto-lista">
              {outros.map((outro, i) => (
                <li key={`${outro.nome}-${i}`}>
                  <button type="button" onClick={() => onEscolher(outro)}>
                    <Simbolo tipo={camadaDe(outro) === 'ctos' ? 'so-projeto' : camadaDe(outro)} />
                    <span>{outro.nome || 'Sem nome'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

function FolhaCamadas({
  presentes,
  ocultas,
  soNoProjeto,
  soNoControllr,
  admin,
  onConferir,
  onAlternar,
  onFechar,
}: {
  presentes: Set<CamadaRede>
  ocultas: Set<CamadaRede>
  soNoProjeto: string[]
  soNoControllr: string[]
  admin: boolean
  onConferir: () => void
  onAlternar: (camada: CamadaRede) => void
  onFechar: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const { toast } = useToast()
  const { situacao, atualizadoEm } = useProjetoRede()
  const seletor = useRef<HTMLInputElement>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [baixando, setBaixando] = useState(false)

  async function baixar() {
    setBaixando(true)
    try {
      const { arquivo: kmz, ajustes: a } = await baixarProjetoRede()
      baixarArquivo('SUPERSONIC.kmz', kmz, 'application/vnd.google-earth.kmz')
      const mudancas = [
        [a.nova, 'CTO nova', 'CTOs novas'], [a.posicao, 'posição', 'posições'], [a.portas, 'capacidade', 'capacidades'], [a.cor, 'cor', 'cores'],
      ].flatMap(([n, um, varios]) => (n ? [`${n} ${n === 1 ? um : varios}`] : []))
      const fora = a.fora ? ` ${a.fora} CTO${a.fora === 1 ? '' : 's'} sem ramal no projeto ${a.fora === 1 ? 'ficou' : 'ficaram'} de fora.` : ''
      toast(`${mudancas.length ? `KMZ baixado com ajustes do Controllr: ${mudancas.join(', ')}.` : 'KMZ baixado, já igual ao Controllr.'}${fora}`, 'sucesso')
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Não foi possível baixar o projeto.')
    } finally {
      setBaixando(false)
    }
  }

  async function enviar() {
    if (!arquivo) return
    setEnviando(true)
    try {
      const { itens } = await enviarProjetoRede(arquivo)
      await carregarProjetoRede(true)
      toast(`Projeto atualizado: ${itens} itens.`, 'sucesso')
      setArquivo(null)
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Não foi possível enviar o projeto.')
    } finally {
      setEnviando(false)
    }
  }

  const divergentes: [string, string, string[]][] = [
    ['so-projeto', 'CTO só no projeto', soNoProjeto],
    ['so-controllr', 'CTO só no Controllr', soNoControllr],
  ]
  return (
    <div className="folha-fundo" onClick={onFechar}>
      <div
        className="folha folha-projeto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-camadas-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folha-projeto-topo">
          <h2 id="folha-camadas-titulo">Camadas do projeto</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>
        <p className="folha-projeto-resumo">
          {situacao === 'pronto'
            ? `Projeto de ${formatarData(atualizadoEm) ?? 'data desconhecida'}`
            : situacao === 'carregando'
              ? 'Carregando o projeto…'
              : situacao === 'ausente'
                ? 'Nenhum projeto no servidor.'
                : 'Projeto da rede indisponível.'}
        </p>
        <ul className="folha-projeto-lista">
          {CAMADAS_REDE.filter((c) => presentes.has(c.chave)).map((c) => {
            const ligada = !ocultas.has(c.chave)
            return (
              <li key={c.chave}>
                <button type="button" role="switch" aria-checked={ligada} onClick={() => onAlternar(c.chave)}>
                  <Simbolo tipo={c.chave} />
                  <span>{c.rotulo}</span>
                  {ligada && <LuCheck size={20} className="folha-projeto-marcado" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
        {divergentes.map(
          ([simbolo, rotulo, nomes]) =>
            nomes.length > 0 && (
              <div key={simbolo}>
                <h3>
                  {rotulo}: {nomes.length}
                </h3>
                <div className="folha-projeto-topo">
                  <Simbolo tipo={simbolo} />
                  <p className="folha-projeto-resumo">{nomes.join(', ')}</p>
                </div>
              </div>
            ),
        )}
        {admin && situacao === 'pronto' && !arquivo && <UltimaAlteracao />}
        {admin && situacao === 'pronto' && !arquivo && (
          <button type="button" className="botao botao-secundario botao-largo" onClick={onConferir}>
            <LuGitCompareArrows size={18} /> Conferir com o Controllr
          </button>
        )}
        {admin && situacao === 'pronto' && !arquivo && (
          <button type="button" className="botao botao-secundario botao-largo" disabled={baixando} onClick={() => void baixar()}>
            <LuDownload size={18} /> {baixando ? 'Baixando…' : 'Baixar KMZ'}
          </button>
        )}
        {admin && !arquivo && (
          <button type="button" className="botao botao-secundario botao-largo" onClick={() => seletor.current?.click()}>
            <LuUpload size={18} /> Atualizar KMZ
          </button>
        )}
        {admin && arquivo && (
          <>
            <p className="folha-projeto-descricao">
              Trocar o projeto de todos os técnicos por {arquivo.name} ({formatarTamanho(arquivo.size)})?
            </p>
            <div className="folha-projeto-acoes">
              <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => setArquivo(null)}>
                Cancelar
              </button>
              <button type="button" className="botao botao-primario" disabled={enviando} onClick={() => void enviar()}>
                {enviando ? 'Enviando…' : 'Trocar'}
              </button>
            </div>
          </>
        )}
        {admin && (
          <input
            ref={seletor}
            type="file"
            hidden
            onChange={(e) => {
              setArquivo(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
        )}
      </div>
    </div>
  )
}
