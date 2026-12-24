import { useMemo, useState, type FormEvent } from 'react'
import { LuMapPin } from 'react-icons/lu'
import type { ItemProjetoDto } from '../api/client'
import { formatarDistancia } from '../pages/conexao/localizacao'
import { fatorDoCabo, localizarRompimento, pontosDoCabo } from '../utils/cabosRede'
import type { Coordenada } from '../utils/projetoRede'

export interface MarcaRompimento {
  ponto: Coordenada
  texto: string
}

/** Medida do OTDR sobre um cabo: de onde, para qual lado e quantos metros. */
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
  const [erro, setErro] = useState<string | null>(null)
  const ultimo = pontos.length - 1
  // Na ponta só há um lado.
  const sentidoFim = origem === 0 || (origem !== ultimo && paraOFim)

  function aoEnviar(evento: FormEvent) {
    evento.preventDefault()
    const valor = Number(metros.trim().replace(',', '.'))
    if (!metros.trim() || !Number.isFinite(valor) || valor < 0) {
      setErro('Informe a distância em metros.')
      return
    }
    const r = localizarRompimento(cabo, pontos, pontos[origem], sentidoFim, valor)
    if (r.excede !== undefined) {
      setErro(`Passa ${formatarDistancia(r.excede)} do fim deste cabo. Meça no cabo seguinte.`)
      return
    }
    setErro(null)
    onMarcar({ ponto: r.ponto, texto: `${formatarDistancia(valor)} de ${pontos[origem].nome} · a ${formatarDistancia(r.pertoM)} de ${r.perto}` })
  }

  return (
    <form className="form-rompimento" onSubmit={aoEnviar} noValidate>
      <h3>Rompimento pelo OTDR</h3>
      <label>
        <span>Medido em</span>
        <select className="campo" value={origem} onChange={(e) => setOrigem(Number(e.target.value))}>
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
          onChange={(e) => setParaOFim(e.target.value === 'fim')}
        >
          {origem !== 0 && <option value="inicio">Para {pontos[0].nome}</option>}
          {origem !== ultimo && <option value="fim">Para {pontos[ultimo].nome}</option>}
        </select>
      </label>
      <label>
        <span>Distância (m)</span>
        <input
          className="campo"
          inputMode="decimal"
          autoComplete="off"
          value={metros}
          aria-invalid={erro != null}
          aria-describedby={erro ? 'erro-rompimento' : undefined}
          onChange={(e) => setMetros(e.target.value)}
        />
      </label>
      {erro && (
        <p id="erro-rompimento" className="form-rompimento-erro" role="alert">
          {erro}
        </p>
      )}
      {fatorDoCabo(cabo) > 1 && <p className="folha-projeto-resumo">Local aproximado: a sobra do cabo é dividida por igual no trajeto.</p>}
      <button type="submit" className="botao botao-primario botao-largo">
        <LuMapPin size={18} /> Marcar no mapa
      </button>
    </form>
  )
}
