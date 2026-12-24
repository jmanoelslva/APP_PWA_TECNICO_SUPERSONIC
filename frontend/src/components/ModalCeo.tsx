import { useState } from 'react'
import { LuLocateFixed, LuTrash2, LuX } from 'react-icons/lu'
import { ApiError, criarCeo, editarCeo, excluirCeo, type ItemProjetoDto, type OrigemPosicaoDp } from '../api/client'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { PRECISAO_SUFICIENTE_M, distanciaMetros, formatarDistancia, obterMelhorLocalizacao } from '../pages/conexao/localizacao'
import '../pages/mapa/ModalCto.css'
import { normalizarNome, nomeCeoValido, pontoDoItem, sugerirNomeCeo, type Coordenada } from '../utils/projetoRede'
import MapaEndereco from './MapaEndereco'
import { useToast } from './Toast/useToast'

interface Posicao extends Coordenada {
  precisao: number | null
  origem: OrigemPosicaoDp
}

/** Cadastro e edição de caixa de emenda, gravados no projeto do servidor. */
export default function ModalCeo({
  ceo,
  itens,
  centro,
  onFechar,
  onSalvo,
}: {
  // null = caixa nova.
  ceo: ItemProjetoDto | null
  itens: ItemProjetoDto[]
  // Onde o mapa abre na caixa nova.
  centro: Coordenada
  onFechar: () => void
  onSalvo: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const { toast } = useToast()
  const atual = ceo ? pontoDoItem(ceo) : null
  const [nome, setNome] = useState(() => ceo?.nome ?? sugerirNomeCeo(itens, centro))
  const [descricao, setDescricao] = useState(ceo?.descricao ?? '')
  const [posicao, setPosicao] = useState<Posicao | null>(null)
  const [lendo, setLendo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)

  const mudouNome = nome.trim().toUpperCase() !== (ceo?.nome ?? '').toUpperCase()
  const nomeNovo = nomeCeoValido(nome)
  const repetido = mudouNome && !!nomeNovo && itens.some((i) => normalizarNome(i.nome) === normalizarNome(nomeNovo))
  const nomeRuim = mudouNome && !nomeNovo
  const mudouDescricao = descricao.trim() !== (ceo?.descricao ?? '')
  const podeSalvar = !lendo && !repetido && !nomeRuim && (ceo ? mudouNome || mudouDescricao || !!posicao : !!posicao)

  async function lerGps() {
    setLendo(true)
    try {
      const { coords } = await obterMelhorLocalizacao({ pararComPrecisaoM: PRECISAO_SUFICIENTE_M })
      setPosicao({ lat: coords.latitude, lng: coords.longitude, precisao: coords.accuracy, origem: 'gps' })
    } catch {
      toast('Não foi possível ler o GPS. Verifique se a localização está liberada.')
    } finally {
      setLendo(false)
    }
  }

  async function gravar(acao: () => Promise<unknown>, feito: string, falha: string) {
    setSalvando(true)
    try {
      await acao()
      toast(feito, 'sucesso')
      onSalvo()
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : falha)
      setSalvando(false)
      setConfirmando(false)
    }
  }

  function salvar() {
    const dados = {
      ...(mudouNome && nomeNovo ? { nome: nomeNovo } : {}),
      ...(mudouDescricao ? { descricao: descricao.trim() } : {}),
      ...(posicao
        ? { lat: posicao.lat, lng: posicao.lng, origem: posicao.origem, ...(posicao.precisao != null ? { precisao_m: posicao.precisao } : {}) }
        : {}),
    }
    const alvo = ceo && atual ? { nome: ceo.nome, ...atual } : null
    void gravar(
      () => (alvo ? editarCeo(alvo, dados) : criarCeo(dados)),
      `${nomeNovo ?? nome} ${ceo ? 'atualizada' : 'cadastrada'}.`,
      'Não foi possível salvar a caixa.',
    )
  }

  const noMapa = posicao ?? atual ?? centro
  return (
    <div className="folha-fundo" onClick={onFechar}>
      <div
        className="modal-cto folha"
        role="dialog"
        aria-modal="true"
        aria-label={ceo ? `Editar ${ceo.nome}` : 'Nova CEO'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-cto-topo">
          <h2>{ceo ? ceo.nome : 'Nova CEO'}</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>

        <label className="modal-cto-campo">
          <span>Nome</span>
          <input
            className="campo"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={20}
            placeholder="ex.: SPE-CEO-18"
            value={nome}
            onChange={(e) => setNome(e.target.value.toUpperCase())}
          />
        </label>
        {(repetido || (nomeRuim && nome.trim() !== '')) && (
          <p className="modal-cto-nota modal-cto-alerta">
            {repetido ? `${nomeNovo} já existe.` : 'Use o padrão do projeto. Exemplo: SPE-CEO-18.'}
          </p>
        )}

        <label className="modal-cto-campo">
          <span>Bandejas e fusões</span>
          <textarea
            className="campo modal-cto-descricao"
            rows={8}
            maxLength={6000}
            placeholder={'BANDEJA 1\n01 VERDE - 01 VERDE - H02'}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>

        <span className="modal-cto-rotulo">Posição</span>
        <MapaEndereco
          className="modal-cto-mapa"
          lat={noMapa.lat}
          lng={noMapa.lng}
          precisaoM={null}
          mostrarPonto={!!posicao || !!atual}
          aoEscolher={(lat, lng) => setPosicao({ lat, lng, precisao: null, origem: 'mapa' })}
        />
        <p className="modal-cto-nota">
          {!posicao
            ? `Toque no mapa sobre o poste${atual ? ' para mover a caixa' : ''}.`
            : [
                posicao.precisao != null ? `GPS: ±${Math.round(posicao.precisao)} m` : 'Marcada no mapa',
                atual && `${formatarDistancia(distanciaMetros(atual.lat, atual.lng, posicao.lat, posicao.lng))} da posição atual`,
              ]
                .filter(Boolean)
                .join(' · ')}
        </p>
        <button type="button" className="botao botao-secundario botao-largo acao-rede" onClick={() => void lerGps()} disabled={lendo} aria-busy={lendo}>
          <LuLocateFixed size={18} /> {lendo ? 'Lendo o GPS…' : 'Usar minha posição'}
        </button>

        <button
          type="button"
          className="botao botao-primario botao-largo modal-cto-salvar"
          onClick={salvar}
          disabled={!podeSalvar || salvando}
          aria-busy={salvando}
        >
          {salvando && !confirmando ? 'Salvando…' : ceo ? 'Salvar' : 'Cadastrar CEO'}
        </button>

        {ceo &&
          atual &&
          (confirmando ? (
            <div className="modal-cto-exclusao">
              <p className="modal-cto-nota">Excluir {ceo.nome} do projeto da rede? Os cabos não mudam.</p>
              <div className="folha-projeto-acoes">
                <button type="button" className="botao botao-secundario" onClick={() => setConfirmando(false)} disabled={salvando}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="botao botao-perigo"
                  disabled={salvando}
                  onClick={() => void gravar(() => excluirCeo({ nome: ceo.nome, ...atual }), `${ceo.nome} excluída.`, 'Não foi possível excluir a caixa.')}
                >
                  {salvando ? 'Excluindo…' : 'Excluir'}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="botao botao-perigo botao-largo" onClick={() => setConfirmando(true)} disabled={salvando}>
              <LuTrash2 size={18} /> Excluir CEO
            </button>
          ))}
      </div>
    </div>
  )
}
