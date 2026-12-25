import { useMemo, useState, type FormEvent } from 'react'
import { LuChevronRight, LuMapPin } from 'react-icons/lu'
import type { ItemProjetoDto } from '../api/client'
import { PRECISAO_MAXIMA_ACEITAVEL_M } from '../pages/conexao/localizacao'
import {
  LOCAL_DA_MEDICAO,
  caminhoInverso,
  cabosSeguintes,
  caixasDoCaminho,
  lerMetros,
  localizarRompimento,
  reservaAte,
  metragemDivergente,
  pontoMaisPerto,
  pontoNaPosicao,
  pontosDoCabo,
  projetarNoCabo,
  type CaboSeguinte,
  type ReferenciaOtdr,
  type TrechoOtdr,
} from '../utils/cabosRede'
import { criarMarca, metrosExatos, para, type MarcaRompimento } from '../utils/marcaRompimento'
import type { Coordenada } from '../utils/projetoRede'

type SegundaLeitura = '' | 'traco' | 'lado'
type Campo = 'origem' | 'destino' | 'metros' | 'segunda'
// Caixa ou ponta (índice), GPS ou ponto marcado no mapa.
type Origem = number | 'gps' | 'mapa'

// Mais longe que isto, o técnico não está na rota do cabo.
const LONGE_DO_CABO_M = 30
// Erro do pino no mapa.
const PRECISAO_PINO_M = 10
// Folga da soma das leituras sobre o projeto, além da reserva: 3%, no mínimo isto.
const FOLGA_SOMA_M = 20
const SEM_SEGUINTES: TrechoOtdr[] = []

/** Medida do OTDR sobre um cabo: de onde, para qual lado, quantos metros e, se houver, uma segunda leitura. */
export default function FormRompimento({
  cabo,
  itens,
  minhaLocalizacao,
  precisaoM,
  onPedirPonto,
  onMarcar,
}: {
  cabo: ItemProjetoDto
  itens: ItemProjetoDto[]
  minhaLocalizacao: Coordenada | null
  precisaoM: number | null
  // Esconde a janela e devolve o ponto confirmado no mapa; o pino começa em `inicio`.
  onPedirPonto: (concluir: (ponto: Coordenada) => void, inicio: Coordenada | null) => void
  onMarcar: (marcas: MarcaRompimento[]) => void
}) {
  const pontos = useMemo(() => pontosDoCabo(cabo, itens), [cabo, itens])
  const [origem, setOrigem] = useState<Origem>(0)
  const [pontoNoMapa, setPontoNoMapa] = useState<Coordenada | null>(null)
  const [destino, setDestino] = useState<number | null>(null)
  const [paraOFim, setParaOFim] = useState(true)
  const [metros, setMetros] = useState('')
  // Cabos escolhidos quando a leitura passa do fim deste.
  const [continuacao, setContinuacao] = useState<{ paraOFim: boolean; trechos: TrechoOtdr[] } | null>(null)
  const [passou, setPassou] = useState<{ excede: number; cabe: boolean; opcoes: CaboSeguinte[] } | null>(null)
  const [segunda, setSegunda] = useState<SegundaLeitura>('')
  const [caixa, setCaixa] = useState('')
  const [metrosSegunda, setMetrosSegunda] = useState('')
  const [erro, setErro] = useState<{ campo: Campo; texto: string } | null>(null)
  const ultimo = pontos.length - 1
  const naRota = typeof origem !== 'number'
  const leitura = origem === 'gps' ? minhaLocalizacao : origem === 'mapa' ? pontoNoMapa : null
  const [lat, lng] = [leitura?.lat, leitura?.lng]
  const local = useMemo(
    () => (lat === undefined || lng === undefined ? null : projetarNoCabo([lat, lng], cabo.coords)),
    [cabo, lat, lng],
  )
  const incerteza = origem === 'gps' ? (precisaoM ?? 0) : origem === 'mapa' ? PRECISAO_PINO_M : 0
  const posicao = typeof origem === 'number' ? pontos[origem].posicao : (local?.posicao ?? 0)
  // Medição na rota: o destino escolhido dá o sentido.
  const escolhido = destino === null ? undefined : pontos[destino]
  // Na ponta só há um lado.
  const sentidoFim = naRota ? !escolhido || escolhido.posicao > posicao : origem === 0 || (origem !== ultimo && paraOFim)
  // Sentido trocado (o técnico passou do destino): os cabos escolhidos não valem mais.
  const seguintes = continuacao?.paraOFim === sentidoFim ? continuacao.trechos : SEM_SEGUINTES
  const caminho = useMemo<TrechoOtdr[]>(
    () => [{ cabo, de: posicao, paraOFim: sentidoFim, nomeDe: naRota ? LOCAL_DA_MEDICAO : undefined }, ...seguintes],
    [cabo, posicao, sentidoFim, naRota, seguintes],
  )
  // Caixa na própria origem não serve de referência.
  const caixas = useMemo(() => caixasDoCaminho(caminho, itens).filter((c) => c.distancia > 1), [caminho, itens])
  const escolhida = caixas.find((c) => c.nome === caixa) ?? caixas[caixas.length - 1]
  const divergentes = caminho.flatMap((t) => {
    const d = metragemDivergente(t.cabo)
    return d ? [{ cabo: t.cabo.nome, ...d }] : []
  })

  function limparResultado() {
    setErro(null)
    setPassou(null)
  }

  function recomecar() {
    limparResultado()
    setContinuacao(null)
  }

  function recusar(formulario: HTMLFormElement | null, campo: Campo, texto: string) {
    setPassou(null)
    setErro({ campo, texto })
    formulario?.querySelector<HTMLElement>(`[name="${campo}"]`)?.focus()
  }

  function pedirPonto() {
    onPedirPonto((ponto) => {
      setPontoNoMapa(ponto)
      setOrigem('mapa')
      recomecar()
    }, leitura ?? pontoNoMapa ?? minhaLocalizacao)
  }

  /** Por que não dá para medir a partir do local; null = pode. */
  function recusaDoLocal(): string | null {
    if (!naRota) return null
    if (!local) return origem === 'gps' ? 'Sem localização do GPS. Aguardar ou escolher o ponto no mapa.' : 'Escolha o ponto no mapa.'
    if (origem === 'gps' && incerteza > PRECISAO_MAXIMA_ACEITAVEL_M) {
      return `Precisão do GPS: ${metrosExatos(incerteza)}. Aguardar melhorar ou escolher o ponto no mapa.`
    }
    if (local.distancia > LONGE_DO_CABO_M) return `Você está a ${metrosExatos(local.distancia)} deste cabo. Conferir o cabo ou escolher o ponto no mapa.`
    return null
  }

  /** O destino dá o sentido: sem ele, ou perto demais para saber o lado, não calcula. */
  function recusaDoDestino(): string | null {
    if (!naRota) return null
    if (!escolhido) return 'Escolha o destino.'
    const distancia = Math.abs(escolhido.posicao - posicao)
    if (distancia <= 1) return `Você está em ${escolhido.nome}. Escolha outro destino.`
    if (origem === 'gps' && distancia <= incerteza) {
      return `${escolhido.nome} está a ${metrosExatos(distancia)}, dentro da precisão do GPS. Escolha outro destino ou ajuste no mapa.`
    }
    return null
  }

  function avisoDoDestino(minimo: number, maximo: number, trechos: TrechoOtdr[]): string | null {
    // A leitura pelo outro lado já confirma o rompimento.
    if (!naRota || !escolhido || trechos.length > 1 || segunda === 'lado') return null
    const distancia = Math.abs(escolhido.posicao - posicao)
    if (minimo > distancia) return `O ponto fica depois do destino (${escolhido.nome}). Conferir o destino e a distância.`
    return maximo >= distancia ? `A faixa alcança o destino (${escolhido.nome}). Pode ser o fim da fibra, sem outro rompimento.` : null
  }

  function avisoDaSoma(referencia: ReferenciaOtdr | null, trechos: TrechoOtdr[]): string | null {
    const reserva = referencia && reservaAte(trechos, referencia.distancia)
    if (!referencia || reserva === null) return null
    const maior = referencia.distancia + reserva
    if (referencia.metros <= maior + Math.max(FOLGA_SOMA_M, maior * 0.03) + incerteza) return null
    const lido = segunda === 'lado' ? `As leituras somam ${metrosExatos(referencia.metros)}` : `A leitura da caixa é de ${metrosExatos(referencia.metros)}`
    return `${lido}, e até ${escolhida.nome} o projeto tem no máximo ${metrosExatos(maior)}. Conferir a caixa e as distâncias.`
  }

  function criar(trechos: TrechoOtdr[], valor: number, referencia: ReferenciaOtdr | null, origemNome: string, folga: number) {
    const achado = localizarRompimento(trechos, itens, valor, referencia, folga)
    return achado.excede === undefined ? criarMarca(achado, valor, origemNome) : null
  }

  function calcular(trechos: TrechoOtdr[], formulario: HTMLFormElement | null, noFim = false) {
    const recusa = recusaDoLocal()
    if (recusa) return recusar(formulario, 'origem', recusa)
    const semSentido = recusaDoDestino()
    if (semSentido) return recusar(formulario, 'destino', semSentido)
    const valor = lerMetros(metros)
    if (valor === null) return recusar(formulario, 'metros', 'Informe a distância em metros.')
    const nomeOrigem = typeof origem === 'number' ? pontos[origem].nome : LOCAL_DA_MEDICAO
    const [oLat, oLng] = pontoNaPosicao(cabo.coords, posicao)
    const medidoEm = naRota ? { lat: oLat, lng: oLng } : undefined
    let referencia: ReferenciaOtdr | null = null
    if (segunda && escolhida) {
      const outra = lerMetros(metrosSegunda)
      if (outra === null) return recusar(formulario, 'segunda', 'Informe a distância da segunda leitura.')
      const fibra = segunda === 'lado' ? valor + outra : outra
      // Fibra nunca é mais curta que o desenho; 3% de folga para o traçado.
      if (fibra < escolhida.distancia * 0.97 - incerteza) {
        // Cada lado para num ponto e sobra cabo entre eles.
        if (segunda === 'lado') {
          const deCa = criar(trechos, valor, null, nomeOrigem, incerteza)
          const deLa = criar(caminhoInverso(trechos, escolhida.distancia), outra, null, escolhida.nome, 0)
          if (deCa && deLa) {
            const aviso = `Possíveis dois rompimentos: ${escolhida.nome} está a ${metrosExatos(escolhida.distancia)} no projeto e as leituras somam ${metrosExatos(fibra)}. Conferir as distâncias.`
            setErro(null)
            setPassou(null)
            onMarcar([{ ...deCa, aviso, medidoEm }, { ...deLa, aviso }])
            return
          }
        }
        const lido = segunda === 'lado' ? `as leituras somam ${metrosExatos(fibra)}` : `a leitura é de ${metrosExatos(fibra)}`
        return recusar(formulario, 'segunda', `${escolhida.nome} está a ${metrosExatos(escolhida.distancia)} no projeto e ${lido}. Confira a caixa e as distâncias.`)
      }
      referencia = { distancia: escolhida.distancia, metros: fibra }
    }
    const achado = localizarRompimento(trechos, itens, valor, referencia, incerteza, noFim)
    setErro(null)
    if (achado.excede !== undefined) {
      setPassou({ excede: achado.excede, cabe: achado.cabe, opcoes: cabosSeguintes(trechos, itens) })
      return
    }
    setPassou(null)
    const aviso = [avisoDaSoma(referencia, trechos), avisoDoDestino(achado.minimo, achado.maximo, trechos)].filter(Boolean).join(' ') || undefined
    onMarcar([{ ...criarMarca(achado, valor, nomeOrigem), aviso, medidoEm }])
  }

  function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    calcular(caminho, evento.currentTarget)
  }

  function continuarEm({ trecho }: CaboSeguinte) {
    // A caixa escolhida continua a mesma com o caminho maior.
    if (escolhida) setCaixa(escolhida.nome)
    setContinuacao({ paraOFim: sentidoFim, trechos: [...seguintes, trecho] })
    calcular([...caminho, trecho], null)
  }

  const maisPerto = pontoMaisPerto(pontos, posicao)

  const mensagemErro = (campo: Campo) =>
    erro?.campo === campo && (
      <p id={`erro-rompimento-${campo}`} className="form-rompimento-erro" role="alert">
        {erro.texto}
      </p>
    )

  return (
    <form className="form-rompimento" onSubmit={aoEnviar} noValidate>
      <h3>Rompimento pelo OTDR</h3>
      {divergentes.map((d) => (
        <p key={d.cabo} className="folha-projeto-resumo">
          {d.cabo}: {metrosExatos(d.nome)} no nome e {metrosExatos(d.desenho)} no traçado.{' '}
          {d.nome < d.desenho ? 'Vale o traçado.' : 'A faixa provável fica maior.'}
        </p>
      ))}
      <label>
        <span>Medido em</span>
        <select
          className="campo"
          name="origem"
          value={origem}
          aria-invalid={erro?.campo === 'origem'}
          aria-describedby={erro?.campo === 'origem' ? 'erro-rompimento-origem' : undefined}
          onChange={(e) => {
            const valor = e.target.value
            setOrigem(valor === 'gps' || valor === 'mapa' ? valor : Number(valor))
            recomecar()
            if (valor === 'mapa') pedirPonto()
          }}
        >
          <option value="gps">Minha localização</option>
          <option value="mapa">Ponto escolhido no mapa</option>
          {pontos.map((p, i) => (
            <option key={`${p.nome}-${i}`} value={i}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>
      {naRota && (
        <div className="form-rompimento-caminho">
          <p className="folha-projeto-resumo">
            {!local
              ? origem === 'gps' ? 'Aguardando o GPS…' : 'Nenhum ponto escolhido'
              : origem === 'gps'
                ? `Precisão de ${metrosExatos(incerteza)}, a ${metrosExatos(local.distancia)} do cabo`
                : `A ${metrosExatos(maisPerto.metros)} de ${maisPerto.nome}`}
          </p>
          <button type="button" className="botao botao-secundario" onClick={pedirPonto}>
            Ajustar no mapa
          </button>
        </div>
      )}
      {mensagemErro('origem')}
      {naRota && (
        <label>
          <span>Destino</span>
          <select
            className="campo"
            name="destino"
            value={destino ?? ''}
            aria-invalid={erro?.campo === 'destino'}
            aria-describedby={erro?.campo === 'destino' ? 'erro-rompimento-destino' : undefined}
            onChange={(e) => {
              setDestino(Number(e.target.value))
              recomecar()
            }}
          >
            <option value="" disabled>
              Escolha a caixa
            </option>
            {pontos.map((p, i) => (
              <option key={`${p.nome}-${i}`} value={i}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      {mensagemErro('destino')}
      {!naRota && (
      <label>
        <span>Sentido</span>
        <select
          className="campo"
          value={sentidoFim ? 'fim' : 'inicio'}
          disabled={origem === 0 || origem === ultimo}
          onChange={(e) => {
            setParaOFim(e.target.value === 'fim')
            recomecar()
          }}
        >
          {origem !== 0 && <option value="inicio">{para(pontos[0].nome)}</option>}
          {origem !== ultimo && <option value="fim">{para(pontos[ultimo].nome)}</option>}
        </select>
      </label>
      )}
      {seguintes.length > 0 && (
        <div className="form-rompimento-caminho">
          <p className="folha-projeto-resumo">Continua em {seguintes.map((t) => t.cabo.nome).join(', ')}</p>
          <button type="button" className="botao botao-secundario" onClick={recomecar}>
            Refazer
          </button>
        </div>
      )}
      <label>
        <span>Distância (m)</span>
        <input
          className="campo"
          name="metros"
          inputMode="decimal"
          autoComplete="off"
          value={metros}
          aria-invalid={erro?.campo === 'metros'}
          aria-describedby={erro?.campo === 'metros' ? 'erro-rompimento-metros' : undefined}
          onChange={(e) => {
            setMetros(e.target.value)
            limparResultado()
          }}
        />
      </label>
      {mensagemErro('metros')}
      {caixas.length > 0 && (!naRota || escolhido) && (
        <label>
          <span>Segunda leitura (opcional)</span>
          <select
            className="campo"
            value={segunda}
            onChange={(e) => {
              setSegunda(e.target.value as SegundaLeitura)
              limparResultado()
            }}
          >
            <option value="">Nenhuma</option>
            <option value="traco">Caixa identificada no traço</option>
            <option value="lado">Medição pelo outro lado</option>
          </select>
        </label>
      )}
      {segunda && escolhida && (
        <>
          <label>
            <span>{segunda === 'lado' ? 'Medido também em' : 'Caixa'}</span>
            <select
              className="campo"
              value={escolhida.nome}
              onChange={(e) => {
                setCaixa(e.target.value)
                limparResultado()
              }}
            >
              {caixas.map((c) => (
                <option key={c.nome} value={c.nome}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{segunda === 'lado' ? 'Distância até o rompimento (m)' : 'Distância da caixa no traço (m)'}</span>
            <input
              className="campo"
              name="segunda"
              inputMode="decimal"
              autoComplete="off"
              value={metrosSegunda}
              aria-invalid={erro?.campo === 'segunda'}
              aria-describedby={erro?.campo === 'segunda' ? 'erro-rompimento-segunda' : undefined}
              onChange={(e) => {
                setMetrosSegunda(e.target.value)
                limparResultado()
              }}
            />
          </label>
          {mensagemErro('segunda')}
        </>
      )}
      {passou && (
        <div role="status">
          <p className="form-rompimento-passou">
            Passa {metrosExatos(passou.excede)} do fim de {caminho[caminho.length - 1].cabo.nome}.{' '}
            {passou.opcoes.length > 0 ? 'Escolha o cabo seguinte:' : 'O projeto não tem outro cabo nesta ponta.'}
            {passou.cabe && ' A diferença cabe na reserva do cabo.'}
          </p>
          <ul className="folha-projeto-lista">
            {passou.opcoes.map((o) => (
              <li key={`${o.trecho.cabo.nome}-${o.trecho.paraOFim}`}>
                <button type="button" onClick={() => continuarEm(o)}>
                  <span>
                    {o.trecho.cabo.nome}
                    <small>{para(o.destino)}</small>
                  </span>
                  <LuChevronRight size={20} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {passou.cabe && (
            <button type="button" className="botao botao-secundario botao-largo" onClick={() => calcular(caminho, null, true)}>
              Marcar no fim deste cabo
            </button>
          )}
        </div>
      )}
      <button type="submit" className="botao botao-primario botao-largo">
        <LuMapPin size={18} aria-hidden="true" /> Marcar no mapa
      </button>
    </form>
  )
}
