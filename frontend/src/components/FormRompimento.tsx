import { useMemo, useState, type FormEvent } from 'react'
import { LuChevronRight, LuMapPin } from 'react-icons/lu'
import type { ItemProjetoDto } from '../api/client'
import {
  cabosSeguintes,
  caixasDoCaminho,
  lerMetros,
  localizarRompimento,
  metragemDivergente,
  pontosDoCabo,
  type CaboSeguinte,
  type ReferenciaOtdr,
  type TrechoOtdr,
} from '../utils/cabosRede'
import { criarMarca, metrosExatos, para, type MarcaRompimento } from '../utils/marcaRompimento'

type SegundaLeitura = '' | 'traco' | 'lado'
type Campo = 'metros' | 'segunda'

/** Medida do OTDR sobre um cabo: de onde, para qual lado, quantos metros e, se houver, uma segunda leitura. */
export default function FormRompimento({
  cabo,
  itens,
  onMarcar,
}: {
  cabo: ItemProjetoDto
  itens: ItemProjetoDto[]
  onMarcar: (marca: MarcaRompimento) => void
}) {
  const pontos = useMemo(() => pontosDoCabo(cabo, itens), [cabo, itens])
  const [origem, setOrigem] = useState(0)
  const [paraOFim, setParaOFim] = useState(true)
  const [metros, setMetros] = useState('')
  // Cabos escolhidos quando a leitura passa do fim deste.
  const [seguintes, setSeguintes] = useState<TrechoOtdr[]>([])
  const [passou, setPassou] = useState<{ excede: number; opcoes: CaboSeguinte[] } | null>(null)
  const [segunda, setSegunda] = useState<SegundaLeitura>('')
  const [caixa, setCaixa] = useState('')
  const [metrosSegunda, setMetrosSegunda] = useState('')
  const [erro, setErro] = useState<{ campo: Campo; texto: string } | null>(null)
  const ultimo = pontos.length - 1
  // Na ponta só há um lado.
  const sentidoFim = origem === 0 || (origem !== ultimo && paraOFim)
  const caminho = useMemo<TrechoOtdr[]>(
    () => [{ cabo, de: pontos[origem].posicao, paraOFim: sentidoFim }, ...seguintes],
    [cabo, pontos, origem, sentidoFim, seguintes],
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
    setSeguintes([])
  }

  function recusar(formulario: HTMLFormElement | null, campo: Campo, texto: string) {
    setPassou(null)
    setErro({ campo, texto })
    formulario?.querySelector<HTMLInputElement>(`input[name="${campo}"]`)?.focus()
  }

  function calcular(trechos: TrechoOtdr[], formulario: HTMLFormElement | null) {
    const valor = lerMetros(metros)
    if (valor === null) return recusar(formulario, 'metros', 'Informe a distância em metros.')
    let referencia: ReferenciaOtdr | null = null
    if (segunda && escolhida) {
      const outra = lerMetros(metrosSegunda)
      if (outra === null) return recusar(formulario, 'segunda', 'Informe a distância da segunda leitura.')
      const fibra = segunda === 'lado' ? valor + outra : outra
      // Fibra nunca é mais curta que o desenho; 3% de folga para o traçado.
      if (fibra < escolhida.distancia * 0.97) {
        const leitura = segunda === 'lado' ? `as leituras somam ${metrosExatos(fibra)}` : `a leitura é de ${metrosExatos(fibra)}`
        return recusar(formulario, 'segunda', `${escolhida.nome} está a ${metrosExatos(escolhida.distancia)} no projeto e ${leitura}. Confira a caixa e as distâncias.`)
      }
      referencia = { distancia: escolhida.distancia, metros: fibra }
    }
    const local = localizarRompimento(trechos, itens, valor, referencia)
    setErro(null)
    if (local.excede !== undefined) {
      setPassou({ excede: local.excede, opcoes: cabosSeguintes(trechos, itens) })
      return
    }
    setPassou(null)
    onMarcar(criarMarca(local, valor, pontos[origem].nome))
  }

  function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    calcular(caminho, evento.currentTarget)
  }

  function continuarEm({ trecho }: CaboSeguinte) {
    // A caixa escolhida continua a mesma com o caminho maior.
    if (escolhida) setCaixa(escolhida.nome)
    setSeguintes([...seguintes, trecho])
    calcular([...caminho, trecho], null)
  }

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
          value={origem}
          onChange={(e) => {
            setOrigem(Number(e.target.value))
            recomecar()
          }}
        >
          {pontos.map((p, i) => (
            <option key={`${p.nome}-${i}`} value={i}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>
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
      {caixas.length > 0 && (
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
        </div>
      )}
      <button type="submit" className="botao botao-primario botao-largo">
        <LuMapPin size={18} aria-hidden="true" /> Marcar no mapa
      </button>
    </form>
  )
}
