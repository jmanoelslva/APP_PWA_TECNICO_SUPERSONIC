import { useMemo, useState } from 'react'
import { LuX } from 'react-icons/lu'
import { ApiError, editarCabo, type ItemProjetoDto } from '../api/client'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import '../pages/mapa/ModalCto.css'
import { comprimento } from '../utils/cabosRede'
import { caixasQueSaem, descricaoComFibras, montarNomeCabo, partesDoNome, type PartesDoNome, type Tracado } from '../utils/edicaoCabo'
import { useToast } from './Toast/useToast'
import EditorTracado from './EditorTracado'

const metros = (coords: Tracado) => `${Math.round(comprimento(coords)).toLocaleString('pt-BR')} m`

/** Edição de cabo de fibra, gravada no projeto do servidor. */
export default function ModalCabo({
  cabo,
  itens,
  onFechar,
  onSalvo,
}: {
  cabo: ItemProjetoDto
  itens: ItemProjetoDto[]
  onFechar: () => void
  onSalvo: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const { toast } = useToast()
  const [partesAtuais] = useState(() => partesDoNome(cabo.nome))
  const [partes, setPartes] = useState(partesAtuais)
  const [descricao, setDescricao] = useState(cabo.descricao ?? '')
  const [coords, setCoords] = useState<Tracado>(cabo.coords)
  const [salvando, setSalvando] = useState(false)

  const outros = useMemo(() => itens.filter((i) => i !== cabo), [itens, cabo])
  const mexeuNoNome = (Object.keys(partes) as (keyof PartesDoNome)[]).some((k) => partes[k].trim() !== partesAtuais[k])
  const nome = mexeuNoNome ? montarNomeCabo(partes, cabo.nome, outros) : cabo.nome
  const mudouNome = nome !== null && nome !== cabo.nome
  const mudouDescricao = descricao.trim() !== (cabo.descricao ?? '')
  const mudouTracado = JSON.stringify(coords) !== JSON.stringify(cabo.coords)
  const saem = useMemo(() => (mudouTracado ? caixasQueSaem(cabo, coords, outros) : []), [cabo, coords, outros, mudouTracado])
  const podeSalvar = nome !== null && (mudouNome || mudouDescricao || mudouTracado)

  const campo = (chave: keyof PartesDoNome, valor: string) => {
    setPartes({ ...partes, [chave]: valor })
    if (chave === 'fibras') setDescricao(descricaoComFibras(descricao, valor))
  }

  async function salvar() {
    setSalvando(true)
    try {
      await editarCabo(
        { nome: cabo.nome, coords: cabo.coords },
        {
          ...(mudouNome && nome ? { nome } : {}),
          ...(mudouDescricao ? { descricao: descricao.trim() } : {}),
          ...(mudouTracado ? { coords } : {}),
        },
      )
      toast(`${nome} atualizado.`, 'sucesso')
      onSalvo()
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Não foi possível salvar o cabo.')
      setSalvando(false)
    }
  }

  return (
    // Toque fora não fecha: perderia o traçado.
    <div className="folha-fundo">
      <div className="modal-cto folha" role="dialog" aria-modal="true" aria-label={`Editar ${cabo.nome}`}>
        <div className="modal-cto-topo">
          <h2>{nome ?? cabo.nome}</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>

        <label className="modal-cto-campo">
          <span>Ramal</span>
          <input
            className="campo"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={10}
            placeholder="ex.: SPE-H01 ou SPE-BKB"
            value={partes.ramal}
            onChange={(e) => campo('ramal', e.target.value.toUpperCase())}
          />
        </label>
        <div className="modal-cto-par">
          <label className="modal-cto-campo">
            <span>Fibras</span>
            <input className="campo" inputMode="numeric" maxLength={2} value={partes.fibras} onChange={(e) => campo('fibras', e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className="modal-cto-campo">
            <span>Metragem com reservas</span>
            <input className="campo" inputMode="numeric" maxLength={5} value={partes.metros} onChange={(e) => campo('metros', e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        {nome === null && <p className="modal-cto-nota modal-cto-alerta">Informe ramal, fibras e metragem. Exemplo: SPE-H01, 12, 1200.</p>}

        <span className="modal-cto-rotulo">Traçado</span>
        <EditorTracado coords={coords} cor={cabo.cor ?? '#ffcc00'} itens={outros} onMudar={setCoords} />
        <p className="modal-cto-nota">
          Desenho: {metros(coords)}
          {mudouTracado && ` (antes ${metros(cabo.coords)})`}. Arraste um ponto para mover. Com o mapa aproximado, o ponto menor cria outro.
        </p>
        {saem.length > 0 && <p className="modal-cto-nota modal-cto-alerta">Fora do traçado novo: {saem.join(', ')}.</p>}

        <label className="modal-cto-campo">
          <span>Fibras e destinos</span>
          <textarea
            className="campo modal-cto-descricao"
            rows={8}
            maxLength={6000}
            placeholder={'12FO\n01 VERDE - CT1.1'}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>

        <button
          type="button"
          className="botao botao-primario botao-largo modal-cto-salvar"
          onClick={() => void salvar()}
          disabled={!podeSalvar || salvando}
          aria-busy={salvando}
        >
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  )
}
