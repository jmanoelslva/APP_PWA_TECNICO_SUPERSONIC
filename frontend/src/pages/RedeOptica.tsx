import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { LuLocateFixed, LuPlus, LuRefreshCw, LuSearch, LuUnplug, LuWaypoints, LuX } from 'react-icons/lu'
import { ApiError, listarDps, type DpDto, type ItemProjetoDto } from '../api/client'
import { usePermissao } from '../auth/usePermissao'
import CabecalhoTela from '../components/CabecalhoTela'
import { GrupoBusca, ListaBusca } from '../components/GruposBusca'
import EstadoErro from '../components/EstadoErro'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import { carregarProjetoRede, useProjetoRede } from '../hooks/useProjetoRede'
import { useOnline } from '../hooks/useOnline'
import { useQuedasFibra } from '../hooks/useQuedasFibra'
import { CORES } from '../utils/cores'
import { linhaCto } from '../utils/linhasBusca'
import { copiaDasCtos, guardarCtos } from '../utils/copiaRede'
import { tempoRelativo } from '../utils/formatacao'
import type { QuedaFibra } from '../utils/quedaFibra'
import { buscarNoProjeto, camadaDe, nomeCombina, normalizarNome, pontoDoItem, resumoDoItem } from '../utils/projetoRede'
import { distanciaMetros, formatarDistancia, useLocalizacaoAoVivo } from './conexao/localizacao'
import CartaoCto from './mapa/CartaoCto'
import ModalCto from './mapa/ModalCto'
import './Conexao.css'
import './Home.css'
import './MapaCtos.css'
import '../components/CamadaProjeto.css'

// Leaflet só é baixado quando a tela abre.
const MapaCto = lazy(() => import('./conexao/MapaCto'))
const ModalCeo = lazy(() => import('../components/ModalCeo'))
const ModalCabo = lazy(() => import('../components/ModalCabo'))

// Emendas e reservas mais próximas: quantas de cada.
const QTD_CAIXAS = 3
const QTD_CTOS_BUSCA = 5
const QTD_ITENS_BUSCA = 8

type Janela = { tipo: 'cto'; dp: DpDto | null } | { tipo: 'ceo'; ceo: ItemProjetoDto | null } | { tipo: 'cabo'; cabo: ItemProjetoDto }

/** Projeto da rede para a infraestrutura: cabos, caixas, ramal da CTO e o que está mais perto do técnico. */
export default function RedeOptica() {
  const { toast } = useToast()
  const projeto = useProjetoRede()
  const aoVivo = useLocalizacaoAoVivo()
  // Centraliza só na primeira leitura.
  const [primeiraPosicao, setPrimeiraPosicao] = useState<{ lat: number; lng: number } | null>(null)
  if (aoVivo && !primeiraPosicao) setPrimeiraPosicao({ lat: aoVivo.lat, lng: aoVivo.lng })
  const [dps, setDps] = useState<DpDto[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [selecionadaPk, setSelecionadaPk] = useState<number | null>(null)
  const [foco, setFoco] = useState<{ item: ItemProjetoDto } | null>(null)
  const [trechos, setTrechos] = useState<QuedaFibra['trechos']>()
  // Emendas e reservas próximas: só quando o técnico pede.
  const [verProximas, setVerProximas] = useState(false)
  const [telaCheia, setTelaCheia] = useState(false)
  const [busca, setBusca] = useState('')
  const [listaAberta, setListaAberta] = useState(false)

  function carregarCtos() {
    setErro(null)
    listarDps()
      .then((resposta) => {
        setDps(resposta.results)
        guardarCtos(resposta.results)
      })
      .catch((excecao) => {
        // Sem servidor: vale o que está na tela ou a cópia do aparelho.
        const copia = copiaDasCtos()
        if (copia) setDps((atuais) => atuais ?? copia.dados)
        else setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar as CTOs.')
      })
  }
  // Ao abrir e quando a internet volta.
  const online = useOnline()
  useEffect(() => {
    void carregarProjetoRede()
    carregarCtos()
  }, [online])

  const comCoordenada = useMemo(
    () => (dps ?? []).filter((dp): dp is DpDto & { lat: number; lng: number } => dp.lat != null && dp.lng != null),
    [dps],
  )
  const selecionada = comCoordenada.find((dp) => dp.pk === selecionadaPk) ?? null
  const centro = selecionada ?? primeiraPosicao ?? comCoordenada[0] ?? null

  const ctosDaBusca = useMemo(() => {
    if (normalizarNome(busca).length < 2) return []
    return comCoordenada.filter((dp) => nomeCombina(dp.name, busca))
  }, [busca, comCoordenada])
  const itensDaBusca = useMemo(() => buscarNoProjeto(projeto.itens, busca, QTD_ITENS_BUSCA + 1), [projeto.itens, busca])

  const caixasProximas = useMemo(() => {
    if (!verProximas || !aoVivo) return []
    const daCamada = (camada: 'emendas' | 'reservas') =>
      projeto.itens
        .filter((item) => item.tipo === 'ponto' && camadaDe(item) === camada)
        .map((item) => {
          const ponto = pontoDoItem(item)
          return { item, camada, distanciaM: distanciaMetros(aoVivo.lat, aoVivo.lng, ponto.lat, ponto.lng) }
        })
        .sort((a, b) => a.distanciaM - b.distanciaM)
        .slice(0, QTD_CAIXAS)
    return [...daCamada('emendas'), ...daCamada('reservas')]
  }, [projeto.itens, aoVivo, verProximas])

  const { pode } = usePermissao()
  const verOffline = pode('tela_offline')
  const [janela, setJanela] = useState<Janela | null>(null)
  // Na cópia do aparelho, só consulta.
  const podeGravar = projeto.situacao === 'pronto' && projeto.copiaDe == null

  function aoSalvar() {
    setJanela(null)
    void carregarProjetoRede(true)
    carregarCtos()
  }
  const { quedas, situacao: situacaoQuedas, ler: lerQuedas } = useQuedasFibra(dps, projeto.itens, verOffline)

  function abrirQueda(queda: QuedaFibra) {
    setTrechos([...queda.trechos])
    // Sem trecho no desenho: destaca o ramal pela primeira CTO sem sinal.
    setSelecionadaPk(queda.trechos.length > 0 ? null : (comCoordenada.find((dp) => dp.name === queda.ctos[0])?.pk ?? null))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function fecharBusca() {
    // Fecha o teclado: o campo segue com foco (onMouseDown da lista).
    ;(document.activeElement as HTMLElement | null)?.blur()
    setListaAberta(false)
    setBusca('')
  }

  function abrirItem(item: ItemProjetoDto) {
    fecharBusca()
    setFoco({ item })
  }

  function abrirCto(dp: DpDto) {
    fecharBusca()
    setSelecionadaPk(dp.pk)
  }

  function aoBuscar(evento: FormEvent) {
    evento.preventDefault()
    if (ctosDaBusca.length + itensDaBusca.length !== 1) (document.activeElement as HTMLElement | null)?.blur()
    else if (ctosDaBusca[0]) abrirCto(ctosDaBusca[0])
    else abrirItem(itensDaBusca[0])
  }

  return (
    <div className="mapa-ctos-tela tela-entrada">
      <CabecalhoTela icone={LuWaypoints} cor={CORES.endereco} titulo="Rede óptica" />

      <form className="home-busca home-combobox mapa-ctos-busca" onSubmit={aoBuscar} role="search">
        <div className="home-busca-campo">
          <LuSearch size={20} className="home-busca-icone" aria-hidden="true" />
          <input
            enterKeyHint="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onFocus={() => setListaAberta(true)}
            onBlur={() => setTimeout(() => setListaAberta(false), 150)}
            placeholder="CTO, caixa ou cabo"
            aria-label="Buscar CTO, caixa ou cabo"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        {listaAberta && busca.trim().length >= 2 && (
          <ListaBusca>
            <GrupoBusca
              titulo="CTOs"
              icone={LuWaypoints}
              cor={CORES.endereco}
              limite={QTD_CTOS_BUSCA}
              linhas={ctosDaBusca.map((dp) => ({ ...linhaCto(dp), aoTocar: () => abrirCto(dp) }))}
            />
            <GrupoBusca
              titulo="Caixas e cabos"
              icone={LuWaypoints}
              cor={CORES.endereco}
              limite={QTD_ITENS_BUSCA}
              linhas={itensDaBusca.map((item, i) => ({
                chave: `projeto-${i}-${item.nome}`,
                titulo: item.nome,
                detalhe: resumoDoItem(item),
                simbolo: `projeto-simbolo projeto-simbolo-${camadaDe(item)}`,
                aoTocar: () => abrirItem(item),
              }))}
            />
            {ctosDaBusca.length + itensDaBusca.length === 0 && <p className="lista-busca-aviso">Nada encontrado.</p>}
          </ListaBusca>
        )}
      </form>

      {projeto.copiaDe != null && (
        <p className="mapa-ctos-aviso" role="status">
          Sem servidor: cópia salva {tempoRelativo(projeto.copiaDe)}.
        </p>
      )}
      {projeto.situacao === 'erro' && (
        <EstadoErro mensagem="Projeto da rede indisponível." onTentarDeNovo={() => void carregarProjetoRede(true)} />
      )}
      {projeto.situacao === 'ausente' && <p className="mapa-ctos-aviso">Nenhum projeto no servidor.</p>}
      {erro && <EstadoErro mensagem={erro} onTentarDeNovo={carregarCtos} />}
      {!erro && !dps && <Skeleton height={260} className="mapa-ctos-carregando" />}

      {dps && centro && (
        <Suspense fallback={<Skeleton height={260} className="mapa-ctos-carregando" />}>
          <MapaCto
            centro={{ lat: centro.lat, lng: centro.lng }}
            dps={dps}
            selecionadaPk={selecionadaPk}
            minhaLocalizacao={aoVivo}
            precisaoM={aoVivo?.precisaoM ?? null}
            cliente={null}
            onSelecionar={(dp) => setSelecionadaPk(dp.pk)}
            onSemLocalizacao={() => toast('Aguardando a localização do GPS. Verifique se a permissão está liberada.', 'info')}
            telaCheia
            aoAmpliar={setTelaCheia}
            rede
            foco={foco}
            trechos={trechos}
            onEditarCeo={podeGravar && pode('ceo_editar') ? (ceo) => setJanela({ tipo: 'ceo', ceo }) : undefined}
            onEditarCabo={podeGravar && pode('cabo_editar') ? (cabo) => setJanela({ tipo: 'cabo', cabo }) : undefined}
          />
        </Suspense>
      )}

      {selecionada && (
        <CartaoCto
          key={selecionada.pk}
          dp={selecionada}
          distanciaM={aoVivo ? distanciaMetros(aoVivo.lat, aoVivo.lng, selecionada.lat, selecionada.lng) : null}
          cpesDaCto={null}
          conexoesCliente={[]}
          nomeCliente={null}
          flutuante={telaCheia}
          onFechar={() => setSelecionadaPk(null)}
          onEditar={podeGravar && pode('cto_editar') ? () => setJanela({ tipo: 'cto', dp: selecionada }) : undefined}
        />
      )}

      {projeto.copiaDe == null && (
        <Link to="/rompimentos" className="botao botao-secundario botao-largo" style={{ marginTop: 16 }} viewTransition>
          <LuUnplug size={18} /> Rompimentos registrados
        </Link>
      )}

      {projeto.situacao === 'pronto' && verOffline && dps && (
        <section className="mapa-ctos-proximas">
          <div className="rede-secao-topo">
            <h2>Quedas por fibra</h2>
            <button
              type="button"
              className="botao botao-secundario botao-pequeno"
              onClick={() => void lerQuedas()}
              disabled={situacaoQuedas === 'lendo'}
              aria-label="Atualizar as quedas por fibra"
            >
              <LuRefreshCw size={16} /> Atualizar
            </button>
          </div>
          {quedas.length > 0 && situacaoQuedas === 'erro' && (
            <p className="mapa-ctos-aviso" role="status">
              Não foi possível atualizar. Quedas da última leitura.
            </p>
          )}
          {quedas.length === 0 && (
            <p className="mapa-ctos-aviso" role="status">
              {situacaoQuedas === 'lendo'
                ? 'Consultando os clientes offline…'
                : situacaoQuedas === 'erro'
                  ? 'Não foi possível consultar os clientes offline.'
                  : 'Nenhum ramal com duas ou mais CTOs sem sinal.'}
            </p>
          )}
          <ul>
            {quedas.map((queda) => (
              <li key={queda.ramal}>
                <button type="button" className="mapa-ctos-item" onClick={() => abrirQueda(queda)}>
                  <span className="rede-quedas-marca" aria-hidden="true" />
                  <span className="mapa-ctos-nome">
                    <strong>
                      {queda.ramal.replace(/H(\d)$/, 'H0$1')}: {queda.ctos.length} CTOs sem sinal
                    </strong>
                    <span>{queda.ctos.join(', ')}</span>
                    {queda.ramalInteiro && <span>Ramal inteiro: verificar também o splitter e o backbone.</span>}
                    {queda.trechos.length === 0 && <span>Sem trecho em comum no projeto.</span>}
                  </span>
                  <span className="mapa-ctos-distancia">
                    {queda.clientes} {queda.clientes === 1 ? 'cliente' : 'clientes'}
                    <small>{tempoRelativo(queda.desde)}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {projeto.situacao === 'pronto' && (
        <section className="mapa-ctos-proximas">
          <div className="rede-secao-topo">
            <h2>Emendas e reservas próximas</h2>
            <button
              type="button"
              className="botao botao-secundario botao-pequeno"
              onClick={() => setVerProximas(!verProximas)}
              aria-label={`${verProximas ? 'Ocultar' : 'Buscar'} emendas e reservas próximas`}
            >
              {verProximas ? <LuX size={16} /> : <LuLocateFixed size={16} />} {verProximas ? 'Ocultar' : 'Buscar'}
            </button>
          </div>
          {verProximas && !aoVivo && (
            <p className="mapa-ctos-aviso" role="status">
              Aguardando sua localização…
            </p>
          )}
          <ul>
            {caixasProximas.map(({ item, camada, distanciaM }, i) => (
              <li key={`${camada}-${i}`}>
                <button type="button" className="mapa-ctos-item" onClick={() => abrirItem(item)}>
                  <span className={`projeto-simbolo projeto-simbolo-${camada}`} aria-hidden="true" />
                  <span className="mapa-ctos-nome">
                    <strong>{item.nome}</strong>
                    <span>{resumoDoItem(item)}</span>
                  </span>
                  <span className="mapa-ctos-distancia">
                    {formatarDistancia(distanciaM)}
                    <small>em linha reta</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {podeGravar && dps && (pode('cto_cadastrar') || pode('ceo_editar')) && (
        <div className="rede-cadastrar">
          {pode('cto_cadastrar') && (
            <button type="button" className="botao botao-secundario" onClick={() => setJanela({ tipo: 'cto', dp: null })}>
              <LuPlus size={18} /> Cadastrar CTO
            </button>
          )}
          {pode('ceo_editar') && centro && (
            <button type="button" className="botao botao-secundario" onClick={() => setJanela({ tipo: 'ceo', ceo: null })}>
              <LuPlus size={18} /> Cadastrar CEO
            </button>
          )}
        </div>
      )}

      {janela?.tipo === 'cto' && (
        <ModalCto
          dp={janela.dp}
          existentes={(dps ?? []).map((dp) => dp.name)}
          referencias={comCoordenada.map((dp) => ({ pk: dp.pk, lat: dp.lat, lng: dp.lng }))}
          centroInicial={centro}
          onFechar={() => setJanela(null)}
          onSalvo={aoSalvar}
        />
      )}
      {janela?.tipo === 'cabo' &&
        createPortal(
          <Suspense fallback={null}>
            <ModalCabo cabo={janela.cabo} itens={projeto.itens} onFechar={() => setJanela(null)} onSalvo={aoSalvar} />
          </Suspense>,
          document.body,
        )}
      {janela?.tipo === 'ceo' &&
        centro &&
        createPortal(
          <Suspense fallback={null}>
            <ModalCeo ceo={janela.ceo} itens={projeto.itens} centro={centro} onFechar={() => setJanela(null)} onSalvo={aoSalvar} />
          </Suspense>,
          document.body,
        )}
    </div>
  )
}
