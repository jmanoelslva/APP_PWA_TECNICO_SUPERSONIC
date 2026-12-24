import { useEffect, useState, type FormEvent } from 'react'
import { LuCable, LuScanQrCode, LuWifi } from 'react-icons/lu'
import { buscarCpe, buscarOnu, type CpeDto, type OnuDto } from '../../api/client'
import { AvisoMaisConexoes, GrupoBusca, ListaBusca } from '../../components/GruposBusca'
import LeitorCodigoBarras from '../../components/LeitorCodigoBarras'
import { CORES } from '../../utils/cores'
import { linhaConexao, linhaOnu } from '../../utils/linhasBusca'

type ResultadoCombo = { tipo: 'serial'; item: OnuDto } | { tipo: 'usuario'; item: CpeDto }

/** Busca por serial (prefixo) e por PPPoE (trecho) em paralelo, num só combobox. Lê o serial pela câmera. */
export default function BuscaOnu({
  onEscolher,
}: {
  onEscolher: (parametros: { serial: string } | { username: string }) => void
}) {
  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState<ResultadoCombo[]>([])
  const [mais, setMais] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [falhou, setFalhou] = useState(false)
  const [listaAberta, setListaAberta] = useState(false)
  const [lendoCodigo, setLendoCodigo] = useState(false)

  useEffect(() => {
    const valor = busca.trim()
    if (valor.length < 2) {
      setResultados([])
      return
    }
    let cancelado = false
    setBuscando(true)
    const temporizador = setTimeout(() => {
      let falha = false
      const semResposta = () => {
        falha = true
      }
      Promise.all([
        buscarOnu({ serial: valor }).catch(() => (semResposta(), { results: [] as OnuDto[] })),
        buscarCpe({ username: valor }).catch(() => (semResposta(), { results: [] as CpeDto[], mais: false })),
      ])
        .then(([respostaOnu, respostaCpe]) => {
          if (cancelado) return
          setFalhou(falha)
          setMais(!!respostaCpe.mais)
          setResultados([
            ...respostaOnu.results.map((item): ResultadoCombo => ({ tipo: 'serial', item })),
            ...respostaCpe.results.map((item): ResultadoCombo => ({ tipo: 'usuario', item })),
          ])
        })
        .finally(() => {
          if (!cancelado) setBuscando(false)
        })
    }, 350)
    return () => {
      cancelado = true
      clearTimeout(temporizador)
    }
  }, [busca])

  function selecionar(resultado: ResultadoCombo) {
    // Fecha o teclado ao escolher.
    ;(document.activeElement as HTMLElement | null)?.blur()
    setListaAberta(false)
    setBusca('')
    if (resultado.tipo === 'serial' && resultado.item.sn) onEscolher({ serial: resultado.item.sn })
    else if (resultado.tipo === 'usuario' && resultado.item.username) onEscolher({ username: resultado.item.username })
  }

  function aoSubmeter(evento: FormEvent) {
    evento.preventDefault()
    if (resultados.length === 1) selecionar(resultados[0])
  }

  function aoLerCodigo(valor: string) {
    setLendoCodigo(false)
    setListaAberta(false)
    setBusca('')
    onEscolher({ serial: valor.trim().toUpperCase() })
  }

  return (
    <>
      <form
        className={`onu-card onu-busca onu-combobox${listaAberta && busca.trim().length >= 2 ? ' aberta' : ''}`}
        onSubmit={aoSubmeter}
      >
        <label htmlFor="onu-busca-input">Serial da ONU ou usuário PPPoE</label>
        <div className="onu-busca-campo">
          <input
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            id="onu-busca-input"
            type="text"
            placeholder="ex.: ZTEGC0A1B2C3 ou maria.silva"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value)
              setListaAberta(true)
            }}
            onFocus={() => setListaAberta(true)}
            onBlur={() => setTimeout(() => setListaAberta(false), 150)}
          />
          <button
            type="button"
            className="botao botao-secundario botao-quadrado"
            onClick={() => setLendoCodigo(true)}
            aria-label="Ler código de barras ou QR pela câmera"
            title="Ler código de barras ou QR pela câmera"
          >
            <LuScanQrCode size={20} />
          </button>
        </div>
        {listaAberta && busca.trim().length >= 2 && (
          <ListaBusca>
            {buscando && <p className="lista-busca-aviso">Buscando…</p>}
            {!buscando && resultados.length === 0 && (
              <p className="lista-busca-aviso">{falhou ? 'Não foi possível consultar. Tente novamente.' : 'Nada encontrado.'}</p>
            )}
            {!buscando && (
              <>
                <GrupoBusca
                  titulo="ONU"
                  icone={LuCable}
                  cor={CORES.onu}
                  linhas={resultados.flatMap((r) => (r.tipo === 'serial' ? [{ ...linhaOnu(r.item), aoTocar: () => selecionar(r) }] : []))}
                />
                {mais && <AvisoMaisConexoes quantidade={resultados.filter((r) => r.tipo === 'usuario').length} />}
                <GrupoBusca
                  titulo="Conexões PPPoE"
                  mais={mais}
                  icone={LuWifi}
                  cor={CORES.conexao}
                  linhas={resultados.flatMap((r) => (r.tipo === 'usuario' ? [{ ...linhaConexao(r.item), aoTocar: () => selecionar(r) }] : []))}
                />
              </>
            )}
            {!buscando && falhou && resultados.length > 0 && <p className="lista-busca-aviso">Parte da busca não respondeu.</p>}
          </ListaBusca>
        )}
      </form>
      {lendoCodigo && <LeitorCodigoBarras onDetectado={aoLerCodigo} onFechar={() => setLendoCodigo(false)} />}
    </>
  )
}
