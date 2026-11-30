import { useEffect, useRef, useState, type FormEvent } from 'react'
import { LuChevronRight, LuLock, LuPlus, LuSearch, LuShieldCheck, LuUserPlus } from 'react-icons/lu'
import {
  alterarPerfil,
  ApiError,
  criarPerfil,
  definirExcecao,
  excluirPerfil,
  incluirTecnico,
  lerPermissoes,
  limparExcecoes,
  trocarPerfilTecnico,
  type EstadoPermissoes,
  type PerfilPermissao,
  type TecnicoPermissao,
} from '../api/client'
import Abas, { useAbaLembrada } from '../components/Abas'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoErro from '../components/EstadoErro'
import FiltroSegmentado from '../components/FiltroSegmentado'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { CORES } from '../utils/cores'
import {
  agruparAcoes,
  DESCRICAO_ACAO,
  filtrarTecnicos,
  liberadas,
  NOME_ACAO,
  quandoCurto,
  USUARIO_VALIDO,
  type AcaoPermissao,
} from '../utils/permissoes'
import './Permissoes.css'

const ABAS = [
  { chave: 'tecnicos' as const, rotulo: 'Técnicos' },
  { chave: 'perfis' as const, rotulo: 'Perfis' },
  { chave: 'alteracoes' as const, rotulo: 'Alterações' },
]

type Folha =
  | { tipo: 'tecnico'; usuario: string }
  | { tipo: 'perfil'; id: string }
  | { tipo: 'novo-perfil' }
  | { tipo: 'incluir'; inicial: string }

type Salvar = (
  acao: () => Promise<EstadoPermissoes>,
  aviso?: string,
  desfazer?: () => Promise<EstadoPermissoes>,
) => Promise<boolean>

const iniciais = (t: TecnicoPermissao) =>
  (t.nome || t.usuario)
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export default function Permissoes() {
  const { toast } = useToast()
  const [aba, setAba] = useAbaLembrada('aba-permissoes', ABAS)
  const [estado, setEstado] = useState<EstadoPermissoes | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [folha, setFolha] = useState<Folha | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let ativo = true
    setErro(null)
    lerPermissoes()
      .then((e) => ativo && setEstado(e))
      .catch((ex) => ativo && setErro(ex instanceof ApiError ? ex.message : 'Não foi possível carregar as permissões.'))
    return () => {
      ativo = false
    }
  }, [recarga])

  /** Salva no servidor; com `desfazer`, o aviso ganha o botão Desfazer. */
  const salvar: Salvar = async (acao, aviso, desfazer) => {
    setOcupado(true)
    try {
      setEstado(await acao())
      if (aviso) toast(aviso, 'info', desfazer ? { rotulo: 'Desfazer', aoTocar: () => void salvar(desfazer) } : undefined)
      return true
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Não foi possível salvar. Tente novamente.', 'erro')
      return false
    } finally {
      setOcupado(false)
    }
  }

  if (erro) {
    return (
      <div className="permissoes-tela tela-entrada">
        <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo="Permissões" />
        <EstadoErro mensagem={erro} onTentarDeNovo={() => setRecarga((n) => n + 1)} />
      </div>
    )
  }

  const perfilPorId = (id: string | null) => estado?.perfis.find((p) => p.id === id)
  const lista = estado ? filtrarTecnicos(estado, busca, filtro) : []

  return (
    <div className="permissoes-tela tela-entrada">
      <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo="Permissões" />
      <Abas abas={ABAS} ativa={aba} onEscolher={setAba} rotulo="Permissões" />

      {!estado ? (
        <div className="permissoes-carregando" aria-busy="true">
          <Skeleton height={48} />
          <Skeleton height={260} />
        </div>
      ) : aba === 'tecnicos' ? (
        <>
          <div className="permissoes-ferramentas">
            <div className="permissoes-busca">
              <LuSearch size={20} aria-hidden="true" />
              <input
                id="permissoes-busca"
                className="campo"
                type="search"
                placeholder="Buscar técnico"
                aria-label="Buscar técnico"
                autoComplete="off"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="botao botao-secundario"
              aria-label="Incluir técnico"
              onClick={() => setFolha({ tipo: 'incluir', inicial: '' })}
            >
              <LuUserPlus size={20} aria-hidden="true" />
              <span className="permissoes-incluir-rotulo">Incluir</span>
            </button>
          </div>
          <div className="permissoes-filtros">
            <FiltroSegmentado
              opcoes={[
                { chave: 'todos', rotulo: 'Todos', quantidade: filtrarTecnicos(estado, busca, 'todos').length },
                ...estado.perfis.map((p) => ({
                  chave: p.id,
                  rotulo: p.nome,
                  quantidade: filtrarTecnicos(estado, busca, p.id).length,
                })),
              ]}
              ativa={filtro}
              onEscolher={setFiltro}
              rotulo="Filtrar por perfil"
            />
          </div>

          <ul className="permissoes-cartao">
            {lista.length === 0 ? (
              <li className="permissoes-vazio">
                {busca.trim() ? (
                  <>
                    Nenhum técnico com “{busca.trim()}”.
                    <button
                      type="button"
                      className="botao botao-secundario"
                      onClick={() => setFolha({ tipo: 'incluir', inicial: busca.trim().toLowerCase() })}
                    >
                      Incluir “{busca.trim().toLowerCase()}”
                    </button>
                  </>
                ) : (
                  'Nenhum técnico neste filtro.'
                )}
              </li>
            ) : (
              lista.map((t) => {
                const nEx = Object.keys(t.excecoes).length
                return (
                  <li key={t.usuario}>
                    <button
                      type="button"
                      className="permissoes-item"
                      onClick={() =>
                        t.admin
                          ? toast('Admin tem todos os acessos. Para mudar, edite ADMIN_USUARIOS no servidor.', 'info')
                          : setFolha({ tipo: 'tecnico', usuario: t.usuario })
                      }
                    >
                      <span className="permissoes-avatar" aria-hidden="true">
                        {iniciais(t)}
                      </span>
                      <span className="permissoes-item-texto">
                        <strong>{t.nome || t.usuario}</strong>
                        <code>{t.usuario}</code>
                        <span className="permissoes-selos">
                          {t.admin ? (
                            <span className="permissoes-selo">
                              <LuLock size={13} aria-hidden="true" />
                              Admin
                            </span>
                          ) : (
                            <>
                              <span className="permissoes-selo">{perfilPorId(t.perfil)?.nome ?? 'Sem perfil'}</span>
                              {nEx > 0 && (
                                <span className="permissoes-selo permissoes-selo-excecao">
                                  {plural(nEx, 'exceção', 'exceções')}
                                </span>
                              )}
                              {t.nunca_entrou && (
                                <span className="permissoes-selo permissoes-selo-neutro">Ainda não entrou</span>
                              )}
                            </>
                          )}
                        </span>
                      </span>
                      <LuChevronRight size={20} className="permissoes-seta" aria-hidden="true" />
                    </button>
                  </li>
                )
              })
            )}
          </ul>
          <p className="permissoes-nota">Toque em um técnico para trocar o perfil ou abrir uma exceção só para ele.</p>
        </>
      ) : aba === 'perfis' ? (
        <>
          <ul className="permissoes-cartao">
            {estado.perfis.map((p) => {
              const n = estado.usuarios.filter((t) => t.perfil === p.id).length
              return (
                <li key={p.id}>
                  <button type="button" className="permissoes-item" onClick={() => setFolha({ tipo: 'perfil', id: p.id })}>
                    <span className="permissoes-item-texto">
                      <strong>{p.nome}</strong>
                      <small>
                        {plural(n, 'técnico', 'técnicos')} · {liberadas(p)} de {estado.acoes.length} liberadas
                      </small>
                      {p.padrao && (
                        <span className="permissoes-selos">
                          <span className="permissoes-selo">Padrão para novos</span>
                        </span>
                      )}
                    </span>
                    <LuChevronRight size={20} className="permissoes-seta" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="permissoes-nota">Quem entra no app pela primeira vez recebe o perfil marcado como padrão.</p>
          <button
            type="button"
            className="botao botao-secundario permissoes-novo"
            onClick={() => setFolha({ tipo: 'novo-perfil' })}
          >
            <LuPlus size={20} aria-hidden="true" />
            Novo perfil
          </button>
        </>
      ) : estado.historico.length === 0 ? (
        <p className="permissoes-cartao permissoes-vazio">Nenhuma alteração ainda.</p>
      ) : (
        <>
          <ul className="permissoes-cartao">
            {estado.historico.map((r, i) => {
              const { dia, hora } = quandoCurto(r.quando)
              return (
                <li key={`${r.quando}-${i}`} className="permissoes-registro">
                  <span className="permissoes-registro-hora">
                    <b>{dia}</b>
                    {hora}
                  </span>
                  <div>
                    <p>{r.texto}</p>
                    <p className="permissoes-registro-por">por {r.por}</p>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="permissoes-nota">Cada alteração também fica na Auditoria.</p>
        </>
      )}

      {estado && folha?.tipo === 'tecnico' && (
        <FolhaTecnico estado={estado} usuario={folha.usuario} ocupado={ocupado} onFechar={() => setFolha(null)} onSalvar={salvar} />
      )}
      {estado && (folha?.tipo === 'perfil' || folha?.tipo === 'novo-perfil') && (
        <FolhaPerfil
          estado={estado}
          perfil={folha.tipo === 'perfil' ? (perfilPorId(folha.id) ?? null) : null}
          ocupado={ocupado}
          onFechar={() => setFolha(null)}
          onSalvar={salvar}
        />
      )}
      {estado && folha?.tipo === 'incluir' && (
        <FolhaIncluir
          estado={estado}
          inicial={folha.inicial}
          onFechar={() => setFolha(null)}
          onIncluir={async (usuario, perfil) => {
            const ok = await salvar(() => incluirTecnico(usuario, perfil), `${usuario} incluído.`)
            if (ok) {
              setFolha(null)
              setBusca('')
            }
            return ok
          }}
        />
      )}
    </div>
  )
}

/** Ações por grupo com interruptor; `nota` mostra a exceção quando houver. */
function GruposAcoes({
  estado,
  ligado,
  nota,
  ocupado,
  onAlternar,
}: {
  estado: EstadoPermissoes
  ligado: (a: AcaoPermissao) => boolean
  nota?: (a: AcaoPermissao) => string | null
  ocupado: boolean
  onAlternar: (a: AcaoPermissao) => void
}) {
  return (
    <>
      {agruparAcoes(estado).map((g) => (
        <div key={g.grupo} className="permissoes-grupo">
          <h3>{g.grupo}</h3>
          <div className="permissoes-cartao">
            {g.acoes.map((a) => {
              const n = nota?.(a)
              return (
                <button
                  key={a}
                  type="button"
                  role="switch"
                  aria-checked={ligado(a)}
                  disabled={ocupado}
                  className="permissoes-acao"
                  onClick={() => onAlternar(a)}
                >
                  <span className="permissoes-acao-texto">
                    <strong>{NOME_ACAO[a]}</strong>
                    {n ? (
                      <small className="permissoes-excecao">{n}</small>
                    ) : (
                      DESCRICAO_ACAO[a] && <small>{DESCRICAO_ACAO[a]}</small>
                    )}
                  </span>
                  <span className="interruptor" data-ligado={ligado(a)} aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </>
  )
}

function OpcoesPerfil({
  perfis,
  escolhido,
  disabled,
  onEscolher,
}: {
  perfis: PerfilPermissao[]
  escolhido: string | null
  disabled?: boolean
  onEscolher: (id: string) => void
}) {
  return (
    <div className="permissoes-opcoes" role="radiogroup" aria-label="Perfil">
      {perfis.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={p.id === escolhido}
          disabled={disabled}
          className="permissoes-opcao"
          onClick={() => onEscolher(p.id)}
        >
          <span className="permissoes-radio" aria-hidden="true" />
          <span className="permissoes-opcao-texto">
            <strong>{p.nome}</strong>
            <small>
              {liberadas(p)} de {Object.keys(p.acoes).length} liberadas
            </small>
          </span>
        </button>
      ))}
    </div>
  )
}

function FolhaTecnico({
  estado,
  usuario,
  ocupado,
  onFechar,
  onSalvar,
}: {
  estado: EstadoPermissoes
  usuario: string
  ocupado: boolean
  onFechar: () => void
  onSalvar: Salvar
}) {
  useFecharComVoltar(true, onFechar)
  const t = estado.usuarios.find((u) => u.usuario === usuario)
  if (!t) return null
  const nome = t.nome || t.usuario
  const perfil = estado.perfis.find((p) => p.id === t.perfil)
  const nEx = Object.keys(t.excecoes).length

  return (
    <div className="permissoes-folha-fundo folha-fundo" onClick={onFechar}>
      <div
        className="permissoes-folha folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="permissoes-tecnico-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="permissoes-tecnico-titulo">{nome}</h2>
        <p className="permissoes-folha-sub">{t.usuario}</p>

        <p className="permissoes-folha-rotulo">Perfil</p>
        <OpcoesPerfil
          perfis={estado.perfis}
          escolhido={t.perfil}
          disabled={ocupado}
          onEscolher={(id) => {
            if (id === t.perfil) return
            const antes = t.perfil
            void onSalvar(
              () => trocarPerfilTecnico(t.usuario, id),
              `${nome} agora é ${estado.perfis.find((p) => p.id === id)?.nome}.`,
              antes ? () => trocarPerfilTecnico(t.usuario, antes) : undefined,
            )
          }}
        />

        <p className="permissoes-folha-rotulo">O que ele pode fazer</p>
        <GruposAcoes
          estado={estado}
          ocupado={ocupado}
          ligado={(a) => t.acoes[a]}
          nota={(a) =>
            a in t.excecoes && perfil
              ? `Exceção: no perfil ${perfil.nome} está ${perfil.acoes[a] ? 'liberado' : 'bloqueado'}`
              : null
          }
          onAlternar={(a) => {
            const novo = !t.acoes[a]
            const antes = a in t.excecoes ? (t.excecoes[a] as boolean) : null
            void onSalvar(
              () => definirExcecao(t.usuario, a, novo),
              `${NOME_ACAO[a]} ${novo ? 'liberado para' : 'bloqueado para'} ${nome}.`,
              () => definirExcecao(t.usuario, a, antes),
            )
          }}
        />
        {nEx > 0 && perfil && (
          <button
            type="button"
            className="permissoes-link"
            disabled={ocupado}
            onClick={() => void onSalvar(() => limparExcecoes(t.usuario), `${nome} segue o perfil ${perfil.nome} sem exceções.`)}
          >
            Voltar tudo ao perfil {perfil.nome}
          </button>
        )}

        <div className="permissoes-folha-acoes permissoes-folha-acoes-uma">
          <button type="button" className="botao botao-secundario" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}

function FolhaPerfil({
  estado,
  perfil,
  ocupado,
  onFechar,
  onSalvar,
}: {
  estado: EstadoPermissoes
  /** null = novo perfil. */
  perfil: PerfilPermissao | null
  ocupado: boolean
  onFechar: () => void
  onSalvar: Salvar
}) {
  useFecharComVoltar(true, onFechar)
  const base = estado.perfis.find((p) => p.padrao) ?? estado.perfis[0]
  const [nome, setNome] = useState('')
  const [acoesNovo, setAcoesNovo] = useState(() => ({ ...(base?.acoes ?? {}) }) as PerfilPermissao['acoes'])
  const [erroNome, setErroNome] = useState<string | null>(null)
  const n = perfil ? estado.usuarios.filter((t) => t.perfil === perfil.id).length : 0

  async function criar(e: FormEvent) {
    e.preventDefault()
    if (perfil) return
    if (!nome.trim()) return setErroNome('Dê um nome ao perfil.')
    if (await onSalvar(() => criarPerfil(nome.trim(), acoesNovo), `Perfil ${nome.trim()} criado.`)) onFechar()
  }

  return (
    <div className="permissoes-folha-fundo folha-fundo" onClick={onFechar}>
      <form
        className="permissoes-folha folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="permissoes-perfil-titulo"
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={criar}
      >
        <h2 id="permissoes-perfil-titulo">{perfil ? perfil.nome : 'Novo perfil'}</h2>
        <p className="permissoes-folha-sub">
          {perfil
            ? `${plural(n, 'técnico usa', 'técnicos usam')} este perfil. A mudança vale para todos eles.`
            : `Começa igual ao ${base?.nome ?? 'perfil padrão'}.`}
        </p>

        {!perfil && (
          <>
            <label className="permissoes-folha-rotulo" htmlFor="permissoes-nome-perfil">
              Nome
            </label>
            <input
              id="permissoes-nome-perfil"
              className="campo"
              autoComplete="off"
              maxLength={40}
              placeholder="ex.: Plantão"
              value={nome}
              aria-invalid={erroNome !== null}
              onChange={(e) => {
                setNome(e.target.value)
                setErroNome(null)
              }}
            />
            {erroNome && (
              <p className="permissoes-folha-erro" role="alert">
                {erroNome}
              </p>
            )}
          </>
        )}

        <GruposAcoes
          estado={estado}
          ocupado={ocupado}
          ligado={(a) => (perfil ? perfil.acoes[a] : !!acoesNovo[a])}
          onAlternar={(a) => {
            if (!perfil) {
              setAcoesNovo((atual) => ({ ...atual, [a]: !atual[a] }))
              return
            }
            const ligado = !perfil.acoes[a]
            void onSalvar(
              () => alterarPerfil(perfil.id, { acao: a, ligado }),
              `${NOME_ACAO[a]} ${ligado ? 'liberado' : 'bloqueado'} no perfil ${perfil.nome}.`,
              () => alterarPerfil(perfil.id, { acao: a, ligado: !ligado }),
            )
          }}
        />

        {perfil && (
          <button
            type="button"
            role="switch"
            aria-checked={perfil.padrao}
            disabled={ocupado || perfil.padrao}
            className="permissoes-acao permissoes-acao-solta"
            onClick={() =>
              void onSalvar(() => alterarPerfil(perfil.id, { padrao: true }), `${perfil.nome} é o padrão para novos técnicos.`)
            }
          >
            <span className="permissoes-acao-texto">
              <strong>Padrão para novos técnicos</strong>
              <small>{perfil.padrao ? 'Para trocar, marque outro perfil como padrão' : 'Quem entra no app pela primeira vez'}</small>
            </span>
            <span className="interruptor" data-ligado={perfil.padrao} aria-hidden="true" />
          </button>
        )}

        <div className="permissoes-folha-acoes">
          {perfil ? (
            <>
              <button
                type="button"
                className="botao botao-perigo"
                disabled={ocupado}
                onClick={async () => {
                  if (await onSalvar(() => excluirPerfil(perfil.id), `Perfil ${perfil.nome} excluído.`)) onFechar()
                }}
              >
                Excluir
              </button>
              <button type="button" className="botao botao-secundario" onClick={onFechar}>
                Fechar
              </button>
            </>
          ) : (
            <>
              <button type="button" className="botao botao-secundario" onClick={onFechar}>
                Cancelar
              </button>
              <button type="submit" className="botao botao-primario" disabled={ocupado} aria-busy={ocupado}>
                Criar perfil
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  )
}

function FolhaIncluir({
  estado,
  inicial,
  onFechar,
  onIncluir,
}: {
  estado: EstadoPermissoes
  inicial: string
  onFechar: () => void
  onIncluir: (usuario: string, perfil: string | null) => Promise<boolean>
}) {
  useFecharComVoltar(true, onFechar)
  const [usuario, setUsuario] = useState(inicial)
  const [perfil, setPerfil] = useState<string | null>(estado.perfis.find((p) => p.padrao)?.id ?? null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    campo.current?.focus()
  }, [])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const u = usuario.trim().toLowerCase()
    if (!u) return setErro('Digite o usuário do Controllr.')
    if (!USUARIO_VALIDO.test(u)) return setErro('Use só letras, números, ponto, hífen, sublinhado ou @.')
    setSalvando(true)
    setErro(null)
    const ok = await onIncluir(u, perfil)
    setSalvando(false)
    if (!ok) campo.current?.focus()
  }

  return (
    <div className="permissoes-folha-fundo folha-fundo" onClick={onFechar}>
      <form
        className="permissoes-folha folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="permissoes-incluir-titulo"
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={enviar}
      >
        <h2 id="permissoes-incluir-titulo">Incluir técnico</h2>
        <p className="permissoes-folha-sub">Para liberar antes do primeiro acesso ao app.</p>
        <label className="permissoes-folha-rotulo" htmlFor="permissoes-novo-usuario">
          Usuário do Controllr
        </label>
        <input
          ref={campo}
          id="permissoes-novo-usuario"
          className="campo"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="ex.: carlos.campo"
          value={usuario}
          aria-invalid={erro !== null}
          onChange={(e) => setUsuario(e.target.value)}
        />
        {erro && (
          <p className="permissoes-folha-erro" role="alert">
            {erro}
          </p>
        )}
        <p className="permissoes-folha-rotulo">Perfil</p>
        <OpcoesPerfil perfis={estado.perfis} escolhido={perfil} onEscolher={setPerfil} />
        <div className="permissoes-folha-acoes">
          <button type="button" className="botao botao-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao-primario" disabled={salvando} aria-busy={salvando}>
            Incluir
          </button>
        </div>
      </form>
    </div>
  )
}
