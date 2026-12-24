import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { LuCheck, LuLocateFixed, LuTrash2, LuX } from 'react-icons/lu'
import { ApiError, criarDp, editarDp, excluirDp, listarSetoresDp, type DpDto, type OrigemPosicaoDp, type SetorDpDto, type SituacaoNoProjeto } from '../../api/client'
import { usePermissao } from '../../auth/usePermissao'
import DeslizarParaConfirmar from '../../components/DeslizarParaConfirmar'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import { useToast } from '../../components/Toast/useToast'
import { useFecharComVoltar } from '../../hooks/useFecharComVoltar'
import { projetoRedeMudou } from '../../hooks/useProjetoRede'
import { CORES } from '../../utils/cores'
import { CORES_FIBRA, corMaisProxima } from '../../utils/coresFibra'
import { lerCoordenadas } from '../../utils/coordenadas'
import { FORMATO_NOME_CTO, montarNome, partesDoNome } from '../../utils/nomeCto'
import { PRECISAO_MAXIMA_ACEITAVEL_M, PRECISAO_SUFICIENTE_M, distanciaMetros, formatarDistancia, obterMelhorLocalizacao } from '../conexao/localizacao'
import './ModalCto.css'

const CAPACIDADES = ['8', '16'] as const
// Cores em que o check precisa ser branco.
const ESCURAS = new Set(['Azul', 'Preto', 'Violeta', 'Marrom'])
type Capacidade = (typeof CAPACIDADES)[number]
const MODOS_POSICAO: { chave: OrigemPosicaoDp; rotulo: string }[] = [
  { chave: 'gps', rotulo: 'GPS' },
  { chave: 'mapa', rotulo: 'Mapa' },
  { chave: 'coordenadas', rotulo: 'Coordenadas' },
]
// Ponto manual mais longe que isso da CTO mais próxima ganha aviso.
const DISTANCIA_SUSPEITA_M = 5000

const MapaEndereco = lazy(() => import('../../components/MapaEndereco'))

interface Posicao {
  lat: number
  lng: number
  // null = marcada à mão (sem GPS).
  precisao: number | null
  origem: OrigemPosicaoDp
}

interface Referencia {
  pk: number
  lat: number
  lng: number
}

/** Cadastro e edição de CTO pelo GPS, pelo mapa ou por coordenadas. Gravar depende da ACL no Controllr. */
export default function ModalCto({
  dp,
  lerPosicaoAoAbrir = false,
  existentes,
  referencias = [],
  centroInicial = null,
  onFechar,
  onSalvo,
}: {
  // null = CTO nova.
  dp: DpDto | null
  // CTO sem localização: já começa lendo o GPS.
  lerPosicaoAoAbrir?: boolean
  // Nomes já cadastrados, para avisar antes de enviar.
  existentes: string[]
  // CTOs com coordenada: aviso de ponto manual muito longe da rede.
  referencias?: Referencia[]
  // Onde o mapa abre quando ainda não há posição.
  centroInicial?: { lat: number; lng: number } | null
  onFechar: () => void
  onSalvo: () => void
}) {
  const { toast } = useToast()
  useFecharComVoltar(true, onFechar)
  const nova = dp === null
  const corAtual = corMaisProxima(dp?.cor)
  const [cor, setCor] = useState<string | null>(corAtual?.hex ?? null)
  const [capacidade, setCapacidade] = useState<Capacidade>(dp?.limite === 8 ? '8' : '16')
  const [posicao, setPosicao] = useState<Posicao | null>(null)
  const [lendo, setLendo] = useState(false)
  const [modo, setModo] = useState<OrigemPosicaoDp>('gps')
  const modoRef = useRef<OrigemPosicaoDp>('gps')
  const [textoCoordenadas, setTextoCoordenadas] = useState('')
  // Ponto de partida do mapa ao trocar de modo (a posição anterior é descartada).
  const [partida, setPartida] = useState<{ lat: number; lng: number } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [setores, setSetores] = useState<SetorDpDto[] | null>(null)
  const [formatoNome, setFormatoNome] = useState(FORMATO_NOME_CTO)
  const [setorPk, setSetorPk] = useState('')
  // Edição: sigla, hub e número saem do nome atual; fora do padrão, não editáveis.
  const [partesAtuais] = useState(() => (dp ? partesDoNome(dp.name) : null))
  const [sigla, setSigla] = useState(partesAtuais?.sigla ?? '')
  const [hub, setHub] = useState(partesAtuais ? String(partesAtuais.hub) : '')
  const [numero, setNumero] = useState(partesAtuais ? String(partesAtuais.numero) : '')
  const [descricao, setDescricao] = useState(dp?.descricao ?? '')
  const { pode } = usePermissao()
  const [confirmarExclusao, setConfirmarExclusao] = useState(false)
  const [excluindo, setExcluindo] = useState(false)

  useEffect(() => {
    if (!nova) return
    listarSetoresDp()
      .then((r) => {
        setSetores(r.results)
        if (r.formato_nome) setFormatoNome(r.formato_nome)
      })
      .catch(() => setSetores([]))
  }, [nova])

  useEffect(() => {
    if (lerPosicaoAoAbrir) void lerPosicao()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function lerPosicao() {
    setLendo(true)
    try {
      const melhor = await obterMelhorLocalizacao({
        pararComPrecisaoM: PRECISAO_SUFICIENTE_M,
        aoMelhorar: (p) => {
          if (modoRef.current === 'gps') setPosicao({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy, origem: 'gps' })
        },
      })
      if (modoRef.current === 'gps')
        setPosicao({ lat: melhor.coords.latitude, lng: melhor.coords.longitude, precisao: melhor.coords.accuracy, origem: 'gps' })
    } catch {
      if (modoRef.current === 'gps') toast('Não foi possível ler o GPS. Verifique se a localização está liberada.')
    } finally {
      setLendo(false)
    }
  }

  function trocarModo(novo: OrigemPosicaoDp) {
    if (novo === modo) return
    const atual = posicao ?? partida
    if (atual) setPartida({ lat: atual.lat, lng: atual.lng })
    modoRef.current = novo
    setModo(novo)
    setPosicao(null)
    setTextoCoordenadas('')
  }

  function aoDigitarCoordenadas(texto: string) {
    setTextoCoordenadas(texto)
    const c = lerCoordenadas(texto)
    setPosicao(c ? { ...c, precisao: null, origem: 'coordenadas' } : null)
  }

  const lendoGps = lendo && modo === 'gps'
  const centroMapa =
    posicao ?? partida ?? (dp?.lat != null && dp?.lng != null ? { lat: dp.lat, lng: dp.lng } : null) ?? centroInicial
  const coordenadasInvalidas = modo === 'coordenadas' && textoCoordenadas.trim() !== '' && !posicao
  const distanciaRede =
    posicao && posicao.origem !== 'gps'
      ? referencias
          .filter((r) => r.pk !== dp?.pk)
          .reduce<number | null>((menor, r) => {
            const d = distanciaMetros(posicao.lat, posicao.lng, r.lat, r.lng)
            return menor === null || d < menor ? d : menor
          }, null)
      : null

  const setor = setores?.find((s) => String(s.pk) === setorPk) ?? null
  const hubN = Number(hub)
  const numeroN = Number(numero)
  const partesValidas =
    /^[A-Z0-9]{2,6}$/.test(sigla) && Number.isInteger(hubN) && hubN >= 1 && Number.isInteger(numeroN) && numeroN >= 1
  const nomeNovo = (nova ? !!setor : !!partesAtuais) && partesValidas ? montarNome(formatoNome, sigla, hubN, numeroN) : null
  const mudouNome =
    !nova &&
    !!partesAtuais &&
    !!nomeNovo &&
    (sigla !== partesAtuais.sigla || hubN !== partesAtuais.hub || numeroN !== partesAtuais.numero)
  const nomeRepetido =
    (nova || mudouNome) && !!nomeNovo && existentes.some((n) => n.toUpperCase() === nomeNovo)
  const hubNumeroIncompletos = !nova && !!partesAtuais && !partesValidas

  // Cor antiga fora do padrão: ao salvar, vai o tom ABNT mais próximo.
  const corForaDoPadrao = !!dp?.cor && !!corAtual && dp.cor.toUpperCase() !== corAtual.hex
  const mudouCor = !!cor && cor !== (dp?.cor ?? '').toUpperCase()
  const mudouCapacidade = !nova && Number(capacidade) !== dp?.limite
  const descricaoLimpa = descricao.replace(/\s+/g, ' ').trim()
  const mudouDescricao = !nova && descricaoLimpa !== (dp?.descricao ?? '')
  const podeSalvar = nova
    ? !!nomeNovo && !nomeRepetido && !!cor && !!posicao && !lendoGps
    : !lendoGps && !nomeRepetido && !hubNumeroIncompletos && (mudouCor || mudouCapacidade || mudouDescricao || mudouNome || !!posicao)
  const faltaParaSalvar = !nova || podeSalvar || salvando
    ? null
    : [
        !nomeNovo && 'setor, sigla, hub e número',
        nomeRepetido && 'nome que ainda não exista',
        !cor && 'cor',
        !posicao && !lendoGps && 'posição',
      ].filter(Boolean).join(', ')

  // Só a infraestrutura vê o que houve no projeto da rede.
  function avisoDoProjeto(projeto?: SituacaoNoProjeto): string {
    projetoRedeMudou()
    if (!pode('tela_rede')) return ''
    if (projeto === 'fora') return ' Não está no projeto da rede.'
    return projeto === 'falhou' ? ' O projeto da rede não foi atualizado.' : ''
  }

  async function salvar() {
    if (!podeSalvar) return
    setSalvando(true)
    try {
      if (nova) {
        const r = await criarDp({
          setor_pk: Number(setorPk),
          sigla,
          hub: hubN,
          numero: numeroN,
          limite: Number(capacidade),
          cor: cor as string,
          lat: (posicao as Posicao).lat,
          lng: (posicao as Posicao).lng,
          origem: (posicao as Posicao).origem,
          ...((posicao as Posicao).precisao != null ? { precisao_m: (posicao as Posicao).precisao as number } : {}),
          ...(descricaoLimpa ? { descricao: descricaoLimpa } : {}),
        })
        toast(`${r.nome} cadastrada.${avisoDoProjeto(r.projeto)}`, 'sucesso')
      } else {
        const r = await editarDp((dp as DpDto).pk, {
          ...(mudouCor ? { cor: cor as string } : {}),
          ...(mudouCapacidade ? { limite: Number(capacidade) } : {}),
          ...(mudouDescricao ? { descricao: descricaoLimpa } : {}),
          ...(mudouNome ? { sigla, hub: hubN, numero: numeroN } : {}),
          ...(posicao
            ? {
                lat: posicao.lat,
                lng: posicao.lng,
                origem: posicao.origem,
                ...(posicao.precisao != null ? { precisao_m: posicao.precisao } : {}),
              }
            : {}),
        })
        toast(`${mudouNome ? nomeNovo : (dp as DpDto).name} atualizada.${avisoDoProjeto(r.projeto)}`, 'sucesso')
      }
      onSalvo()
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível salvar a CTO.')
    } finally {
      setSalvando(false)
    }
  }

  async function excluir() {
    if (!dp) return
    setExcluindo(true)
    try {
      const r = await excluirDp(dp.pk)
      toast(`${dp.name} excluída.${avisoDoProjeto(r.projeto)}`, 'sucesso')
      onSalvo()
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível excluir a CTO.')
      setConfirmarExclusao(false)
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <div className="modal-cto-fundo folha-fundo" onClick={onFechar}>
      <div className="modal-cto folha" role="dialog" aria-label={nova ? 'Nova CTO' : `Editar ${dp?.name}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-cto-topo">
          <h2>{nova ? 'Nova CTO' : dp?.name}</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>

        {nova && (
          <>
            <label className="modal-cto-campo">
              <span>Setor</span>
              <select
                className="campo"
                value={setorPk}
                onChange={(e) => {
                  setSetorPk(e.target.value)
                  setSigla(setores?.find((s) => String(s.pk) === e.target.value)?.sigla ?? '')
                }}
              >
                <option value="">{setores ? 'Escolha o setor' : 'Carregando…'}</option>
                {setores?.map((s) => (
                  <option key={s.pk} value={s.pk}>
                    {s.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="modal-cto-campo">
              <span>Sigla</span>
              <input
                className="campo"
                autoCapitalize="characters"
                placeholder="Ex.: VSJ"
                value={sigla}
                onChange={(e) => setSigla(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              />
            </label>
            <div className="modal-cto-par">
              <label className="modal-cto-campo">
                <span>Hub</span>
                <input className="campo" inputMode="numeric" value={hub} onChange={(e) => setHub(e.target.value.replace(/\D/g, '').slice(0, 2))} />
              </label>
              <label className="modal-cto-campo">
                <span>Nº da CTO</span>
                <input className="campo" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, '').slice(0, 2))} />
              </label>
            </div>
            <p className={`modal-cto-nome${nomeRepetido ? ' modal-cto-alerta' : ''}`}>
              {nomeNovo ? (nomeRepetido ? `${nomeNovo} já existe.` : `Nome: ${nomeNovo}`) : 'Escolha o setor e informe a sigla, o hub e o número.'}
            </p>
          </>
        )}

        {!nova && partesAtuais && (
          <>
            <label className="modal-cto-campo">
              <span>Sigla</span>
              <input
                className="campo"
                autoCapitalize="characters"
                value={sigla}
                onChange={(e) => setSigla(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              />
            </label>
            <div className="modal-cto-par">
              <label className="modal-cto-campo">
                <span>Hub</span>
                <input className="campo" inputMode="numeric" value={hub} onChange={(e) => setHub(e.target.value.replace(/\D/g, '').slice(0, 2))} />
              </label>
              <label className="modal-cto-campo">
                <span>Nº da CTO</span>
                <input className="campo" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, '').slice(0, 2))} />
              </label>
            </div>
            {(mudouNome || hubNumeroIncompletos) && (
              <p className={`modal-cto-nome${nomeRepetido || hubNumeroIncompletos ? ' modal-cto-alerta' : ''}`}>
                {hubNumeroIncompletos ? 'Informe a sigla, o hub e o número.' : nomeRepetido ? `${nomeNovo} já existe.` : `Novo nome: ${nomeNovo}`}
              </p>
            )}
          </>
        )}

        <label className="modal-cto-campo">
          <span>Descrição</span>
          <textarea
            className="campo modal-cto-descricao"
            rows={2}
            maxLength={200}
            placeholder="ex.: poste em frente à praça"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value.replace(/\n/g, ' '))}
          />
        </label>

        <span className="modal-cto-rotulo">Capacidade</span>
        <FiltroSegmentado
          opcoes={CAPACIDADES.map((c) => ({ chave: c, rotulo: `${c} portas` }))}
          ativa={capacidade}
          onEscolher={setCapacidade}
          rotulo="Capacidade"
          cor={CORES.conexao}
        />

        <span className="modal-cto-rotulo">Cor (código ABNT)</span>
        <div className="modal-cto-cores" role="radiogroup" aria-label="Cor da CTO">
          {CORES_FIBRA.map((c) => (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={cor === c.hex}
              className="modal-cto-cor"
              onClick={() => setCor(c.hex)}
            >
              <i style={{ background: c.hex }} data-escura={ESCURAS.has(c.nome)}>{cor === c.hex && <LuCheck size={16} aria-hidden />}</i>
              <span>
                {c.numero} {c.nome}
              </span>
            </button>
          ))}
        </div>
        {corForaDoPadrao && (
          <p className="modal-cto-nota">
            Cor atual fora do padrão ({dp?.cor}): ao salvar, fica {corMaisProxima(cor)?.nome ?? corAtual?.nome}.
          </p>
        )}

        <span className="modal-cto-rotulo">Posição</span>
        <FiltroSegmentado opcoes={MODOS_POSICAO} ativa={modo} onEscolher={trocarModo} rotulo="Origem da posição" cor={CORES.conexao} />

        {modo === 'gps' && (
          <>
            <p className="modal-cto-nota">
              {posicao?.precisao != null
                ? `GPS: ±${Math.round(posicao.precisao)} m${lendo ? ' · melhorando…' : ''}`
                : nova
                  ? 'Pare ao lado da CTO e leia o GPS.'
                  : dp?.lat != null
                    ? 'Mantém a posição atual. Para corrigir, pare ao lado da CTO e leia o GPS.'
                    : 'Esta CTO não tem posição. Pare ao lado dela e leia o GPS.'}
            </p>
            {posicao?.precisao != null && posicao.precisao > PRECISAO_MAXIMA_ACEITAVEL_M && !lendo && (
              <p className="modal-cto-nota modal-cto-alerta">Precisão baixa. Espere o GPS melhorar ou leia novamente em área aberta.</p>
            )}
            <button
              type="button"
              className="botao botao-secundario botao-largo acao-rede"
              onClick={() => void lerPosicao()}
              disabled={lendo}
              aria-busy={lendo}
            >
              <LuLocateFixed size={18} /> {lendo ? 'Lendo o GPS…' : posicao ? 'Ler o GPS novamente' : 'Usar minha posição'}
            </button>
          </>
        )}

        {modo === 'mapa' &&
          (centroMapa ? (
            <>
              <p className="modal-cto-nota">Toque no mapa sobre o poste da CTO. Aproxime com dois dedos para conferir.</p>
              <Suspense fallback={<div className="modal-cto-mapa" />}>
                <MapaEndereco
                  className="modal-cto-mapa"
                  lat={centroMapa.lat}
                  lng={centroMapa.lng}
                  precisaoM={null}
                  mostrarPonto={!!posicao}
                  aoEscolher={(lat, lng) => setPosicao({ lat, lng, precisao: null, origem: 'mapa' })}
                />
              </Suspense>
            </>
          ) : (
            <p className="modal-cto-nota">Sem ponto de partida para o mapa. Use o GPS ou informe as coordenadas.</p>
          ))}

        {modo === 'coordenadas' && (
          <>
            <label className="modal-cto-campo">
              <span>Latitude, longitude</span>
              <input
                className="campo"
                inputMode="text"
                autoComplete="off"
                placeholder="ex.: -9.646655, -36.684574"
                value={textoCoordenadas}
                onChange={(e) => aoDigitarCoordenadas(e.target.value)}
              />
            </label>
            {coordenadasInvalidas && (
              <p className="modal-cto-nota modal-cto-alerta">Formato não reconhecido. Use latitude e longitude com ponto, como no Google Maps.</p>
            )}
            {posicao && (
              <Suspense fallback={<div className="modal-cto-mapa" />}>
                <MapaEndereco className="modal-cto-mapa" lat={posicao.lat} lng={posicao.lng} precisaoM={null} />
              </Suspense>
            )}
          </>
        )}

        {posicao && posicao.origem !== 'gps' && (
          <p className="modal-cto-nota">
            {posicao.lat.toFixed(6)}, {posicao.lng.toFixed(6)} · posição marcada manualmente. Confira em campo quando possível.
          </p>
        )}
        {distanciaRede != null && distanciaRede > DISTANCIA_SUSPEITA_M && (
          <p className="modal-cto-nota modal-cto-alerta">
            Ponto a {formatarDistancia(distanciaRede)} da CTO mais próxima. Confira se a posição está certa.
          </p>
        )}

        <button
          type="button"
          className="botao botao-primario botao-largo modal-cto-salvar"
          onClick={() => void salvar()}
          disabled={!podeSalvar || salvando}
          aria-busy={salvando}
        >
          {salvando ? 'Salvando…' : nova ? 'Cadastrar CTO' : 'Salvar'}
        </button>
        {faltaParaSalvar && <p className="modal-cto-nota modal-cto-alerta">Falta informar: {faltaParaSalvar}.</p>}
        {nova && lendoGps && !podeSalvar && <p className="modal-cto-nota">Aguarde a leitura do GPS terminar.</p>}

        {/* Sem permissão o botão nem aparece: excluir começa bloqueado para todos. */}
        {!nova && pode('cto_excluir') &&
          (confirmarExclusao ? (
            <div className="modal-cto-exclusao">
              <p className="modal-cto-nota">
                Excluir {dp?.name} do Controllr. Só é possível sem conexão gravada nas portas.
              </p>
              <DeslizarParaConfirmar
                texto={excluindo ? 'Aguarde…' : 'Deslize para excluir'}
                cor={CORES.erro}
                desabilitado={excluindo || salvando}
                onConfirmar={() => void excluir()}
              />
              <button
                type="button"
                className="botao botao-secundario botao-largo"
                onClick={() => setConfirmarExclusao(false)}
                disabled={excluindo}
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="botao botao-perigo botao-largo"
              onClick={() => setConfirmarExclusao(true)}
              disabled={salvando}
            >
              <LuTrash2 size={18} /> Excluir CTO
            </button>
          ))}
      </div>
    </div>
  )
}
