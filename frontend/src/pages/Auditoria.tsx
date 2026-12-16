import { useEffect, useState, type CSSProperties } from 'react'
import type { IconType } from 'react-icons'
import { LuArrowRight, LuBanknote, LuCircleX, LuClipboardCheck, LuDownload, LuFileSearch, LuLink, LuLocateFixed, LuLogIn, LuMapPin, LuMapPinOff, LuMapPinPlus, LuNetwork, LuPencil, LuPhone, LuPlay, LuPlus, LuRotateCcw, LuRotateCw, LuRouter, LuShieldCheck, LuStickyNote, LuTrash2, LuUndo2, LuWifi } from 'react-icons/lu'
import { ApiError, listarAuditoria, type EventoAuditoria } from '../api/client'
import EstadoErro from '../components/EstadoErro'
import LidoHa from '../components/LidoHa'
import FiltroSegmentado, { type OpcaoSegmentada } from '../components/FiltroSegmentado'
import CabecalhoTela from '../components/CabecalhoTela'
import { auditoriaParaCsv, baixarArquivo } from '../utils/auditoriaCsv'
import PullToRefresh from '../components/PullToRefresh'
import EstadoVazio from '../components/EstadoVazio'
import Skeleton from '../components/Skeleton'
import {
  agruparPorDia,
  datasDoPeriodo,
  detalhes,
  hora,
  mudancas,
  type DiaAuditoria,
  type PeriodoAuditoria,
} from '../utils/auditoria'
import { CORES } from '../utils/cores'
import './Auditoria.css'

/** Onde o técnico estava na ação de campo (GPS do celular, pode ter idade). */
const MOTIVO_SEM_LOCAL: Record<string, string> = {
  negada: 'localização negada no aparelho',
  'nao-permitida': 'localização não permitida',
  'gps-indisponivel': 'GPS desligado',
  'gps-sem-sinal': 'GPS sem sinal',
  'sem-leitura': 'sem leitura do GPS',
  'sem-suporte': 'navegador sem GPS',
}

function LocalDoTecnico({ local, motivo }: { local: EventoAuditoria['local']; motivo?: string }) {
  if (!local) {
    const texto = motivo ? MOTIVO_SEM_LOCAL[motivo] : undefined
    return <span className="auditoria-local-sem">Sem localização{texto ? ` (${texto})` : ''}</span>
  }
  const idade = local.idade_s < 60 ? `${local.idade_s} s` : `${Math.round(local.idade_s / 60)} min`
  return (
    <a
      className="auditoria-local"
      href={`https://www.google.com/maps/search/?api=1&query=${local.lat},${local.lng}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <LuMapPin size={14} /> Local ± {local.precisao_m} m · leitura de {idade} antes
    </a>
  )
}

/** Quem fez o quê, de qual IP. Só para AUDITORIA_USUARIOS. */

const ACOES: { valor: string; rotulo: string; icone: IconType; cor: string }[] = [
  { valor: 'onu.remover', rotulo: 'Removeu ONU', icone: LuTrash2, cor: CORES.erro },
  { valor: 'onu.reiniciar', rotulo: 'Reiniciou ONU', icone: LuRotateCcw, cor: CORES.alerta },
  { valor: 'onu.renomear', rotulo: 'Renomeou ONU', icone: LuPencil, cor: CORES.primaria },
  { valor: 'onu.provisionar', rotulo: 'Registrou ONU na OLT', icone: LuPlus, cor: CORES.sucesso },
  { valor: 'onu.template', rotulo: 'Alterou template da ONU', icone: LuRouter, cor: CORES.onu },
  { valor: 'onu.associar_cliente', rotulo: 'Associou ONU a cliente', icone: LuLink, cor: CORES.cliente },
  { valor: 'cpe.editar_wifi', rotulo: 'Alterou Wi-Fi', icone: LuWifi, cor: CORES.conexao },
  { valor: 'cpe.editar_acesso_roteador', rotulo: 'Alterou acesso ao roteador', icone: LuRouter, cor: CORES.ferramentas },
  { valor: 'cpe.localizacao', rotulo: 'Alterou localização do equipamento', icone: LuLocateFixed, cor: CORES.endereco },
  { valor: 'cpe.editar_cto', rotulo: 'Alterou CTO da conexão', icone: LuNetwork, cor: CORES.conexao },
  { valor: 'cpe.editar_observacao', rotulo: 'Alterou observação da conexão', icone: LuStickyNote, cor: CORES.conexao },
  { valor: 'cto.criar', rotulo: 'Cadastrou CTO', icone: LuMapPinPlus, cor: CORES.conexao },
  { valor: 'cto.editar', rotulo: 'Editou CTO', icone: LuNetwork, cor: CORES.conexao },
  { valor: 'cto.excluir', rotulo: 'Excluiu CTO', icone: LuTrash2, cor: CORES.erro },
  { valor: 'endereco.criar', rotulo: 'Criou endereço', icone: LuMapPinPlus, cor: CORES.endereco },
  { valor: 'endereco.editar', rotulo: 'Editou endereço', icone: LuMapPin, cor: CORES.endereco },
  { valor: 'endereco.excluir', rotulo: 'Excluiu endereço', icone: LuMapPinOff, cor: CORES.erro },
  { valor: 'telefone.criar', rotulo: 'Adicionou telefone', icone: LuPhone, cor: CORES.cliente },
  { valor: 'telefone.editar', rotulo: 'Editou telefone', icone: LuPhone, cor: CORES.cliente },
  { valor: 'os.responder', rotulo: 'Respondeu OS', icone: LuClipboardCheck, cor: CORES.suporte },
  { valor: 'os.iniciar', rotulo: 'Iniciou OS', icone: LuPlay, cor: CORES.suporte },
  { valor: 'os.finalizar', rotulo: 'Finalizou OS', icone: LuClipboardCheck, cor: CORES.sucesso },
  { valor: 'os.desfazer_resposta', rotulo: 'Desfez resposta da OS', icone: LuUndo2, cor: CORES.alerta },
  { valor: 'os.desfazer_inicio', rotulo: 'Desfez início da OS', icone: LuUndo2, cor: CORES.alerta },
  { valor: 'os.desfazer_finalizacao', rotulo: 'Desfez finalização da OS', icone: LuUndo2, cor: CORES.alerta },
  { valor: 'os.cancelar', rotulo: 'Cancelou OS', icone: LuCircleX, cor: CORES.erro },
  { valor: 'os.reabrir', rotulo: 'Reabriu OS', icone: LuRotateCw, cor: CORES.suporte },
  { valor: 'financeiro.liberacao', rotulo: 'Liberou fatura (confiança)', icone: LuBanknote, cor: CORES.financeiro },
  { valor: 'auth.login', rotulo: 'Entrou no app', icone: LuLogIn, cor: CORES.textoSecundario },
  { valor: 'permissao.alterar', rotulo: 'Alterou permissão', icone: LuShieldCheck, cor: CORES.ferramentas },
  { valor: 'permissao.incluir', rotulo: 'Incluiu técnico em Permissões', icone: LuShieldCheck, cor: CORES.ferramentas },
]
const POR_ACAO = Object.fromEntries(ACOES.map((a) => [a.valor, a]))
// Ações que apagam algo: borda vermelha no cartão.
const GRAVES = new Set(['onu.remover', 'endereco.excluir', 'os.cancelar', 'cto.excluir'])

// O backend filtra pelo prefixo da ação ("onu." pega todas da ONU).
const GRUPOS_ACAO: { grupo: string; opcoes: { valor: string; rotulo: string }[] }[] = [
  {
    grupo: 'ONU',
    opcoes: [
      { valor: 'onu.', rotulo: 'Tudo da ONU' },
      { valor: 'onu.remover', rotulo: 'Remoções' },
      { valor: 'onu.reiniciar', rotulo: 'Reinícios' },
      { valor: 'onu.renomear', rotulo: 'Renomeações' },
      { valor: 'onu.provisionar', rotulo: 'Registros na OLT' },
      { valor: 'onu.template', rotulo: 'Templates' },
      { valor: 'onu.associar_cliente', rotulo: 'Associações a cliente' },
    ],
  },
  {
    grupo: 'Conexão',
    opcoes: [
      { valor: 'cpe.', rotulo: 'Tudo da conexão' },
      { valor: 'cpe.editar_wifi', rotulo: 'Wi-Fi' },
      { valor: 'cpe.editar_acesso_roteador', rotulo: 'Acesso ao roteador' },
      { valor: 'cpe.localizacao', rotulo: 'Localização' },
      { valor: 'cpe.editar_cto', rotulo: 'CTO e porta' },
      { valor: 'cpe.editar_observacao', rotulo: 'Observação' },
    ],
  },
  {
    grupo: 'CTO',
    opcoes: [
      { valor: 'cto.', rotulo: 'Tudo da CTO' },
      { valor: 'cto.criar', rotulo: 'Cadastros' },
      { valor: 'cto.editar', rotulo: 'Edições (posição, cor, capacidade)' },
      { valor: 'cto.excluir', rotulo: 'Exclusões' },
    ],
  },
  {
    grupo: 'Cliente',
    opcoes: [
      { valor: 'endereco.', rotulo: 'Endereços' },
      { valor: 'telefone.', rotulo: 'Telefones' },
      { valor: 'financeiro.', rotulo: 'Liberações financeiras' },
    ],
  },
  {
    grupo: 'OS',
    opcoes: [
      { valor: 'os.', rotulo: 'Tudo da OS' },
      { valor: 'os.responder', rotulo: 'Respostas' },
      { valor: 'os.iniciar', rotulo: 'Inícios' },
      { valor: 'os.finalizar', rotulo: 'Finalizações' },
      { valor: 'os.desfazer', rotulo: 'Etapas desfeitas' },
      { valor: 'os.cancelar', rotulo: 'Cancelamentos' },
      { valor: 'os.reabrir', rotulo: 'Reaberturas' },
    ],
  },
  {
    grupo: 'Acesso',
    opcoes: [
      { valor: 'auth.login', rotulo: 'Entradas no app' },
      { valor: 'permissao.', rotulo: 'Permissões' },
    ],
  },
]

const PERIODOS: OpcaoSegmentada<PeriodoAuditoria>[] = [
  { chave: 'tudo', rotulo: 'Tudo' },
  { chave: 'hoje', rotulo: 'Hoje' },
  { chave: '7', rotulo: '7 dias' },
  { chave: '30', rotulo: '30 dias' },
  { chave: 'periodo', rotulo: 'Período' },
]

const FILTRO_VAZIO = { tecnico: '', acao: '', de: '', ate: '', busca: '' }

const PASSO = 100

function plural(n: number): string {
  return n === 1 ? '1 ação' : `${n} ações`
}

export default function Auditoria() {
  const [tecnico, setTecnico] = useState('')
  const [busca, setBusca] = useState('')
  const [periodo, setPeriodo] = useState<PeriodoAuditoria>('tudo')
  const [escolhido, setEscolhido] = useState({ de: '', ate: '' })
  const [filtro, setFiltro] = useState(FILTRO_VAZIO)
  const [limite, setLimite] = useState(PASSO)
  const [dias, setDias] = useState<DiaAuditoria[] | null>(null)
  const [mais, setMais] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [recarga, setRecarga] = useState(0)
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null)

  useEffect(() => {
    let cancelado = false
    setCarregando(true)
    listarAuditoria({
      tecnico: filtro.tecnico || undefined,
      acao: filtro.acao || undefined,
      de: filtro.de || undefined,
      ate: filtro.ate || undefined,
      busca: filtro.busca || undefined,
      limite,
    })
      .then((r) => {
        if (cancelado) return
        setDias(agruparPorDia(r.eventos))
        setMais(r.mais)
        setErro(null)
        setAtualizadoEm(Date.now())
      })
      .catch((e) => !cancelado && setErro(e instanceof ApiError ? e.message : 'Não foi possível carregar a auditoria.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
  }, [filtro, limite, recarga])

  // Filtra na hora; técnico com debounce.
  function mudarFiltro(parcial: Partial<typeof FILTRO_VAZIO>) {
    setLimite(PASSO)
    setFiltro((f) => ({ ...f, ...parcial }))
  }

  useEffect(() => {
    const valor = tecnico.trim()
    if (valor === filtro.tecnico) return
    const temporizador = setTimeout(() => mudarFiltro({ tecnico: valor }), 400)
    return () => clearTimeout(temporizador)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tecnico])

  useEffect(() => {
    const valor = busca.trim()
    if (valor === filtro.busca) return
    const temporizador = setTimeout(() => mudarFiltro({ busca: valor }), 400)
    return () => clearTimeout(temporizador)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca])

  function exportarCsv() {
    const eventos = dias?.flatMap((d) => d.eventos) ?? []
    const csv = auditoriaParaCsv(eventos, (a) => POR_ACAO[a]?.rotulo ?? a)
    baixarArquivo(`auditoria-${new Date().toISOString().slice(0, 10)}.csv`, csv)
  }

  function escolherPeriodo(novo: PeriodoAuditoria, datas = escolhido) {
    setPeriodo(novo)
    mudarFiltro(datasDoPeriodo(novo, datas))
  }

  function escolherData(campo: 'de' | 'ate', valor: string) {
    const datas = { ...escolhido, [campo]: valor }
    setEscolhido(datas)
    escolherPeriodo('periodo', datas)
  }

  function limparFiltros() {
    setTecnico('')
    setBusca('')
    setPeriodo('tudo')
    setEscolhido({ de: '', ate: '' })
    setLimite(PASSO)
    setFiltro(FILTRO_VAZIO)
  }

  const comFiltro = !!(filtro.tecnico || filtro.acao || filtro.de || filtro.ate || filtro.busca)
  const totalEventos = dias?.reduce((soma, dia) => soma + dia.eventos.length, 0) ?? 0

  return (
    <PullToRefresh aoAtualizar={async () => setRecarga((atual) => atual + 1)}>
      <div className="auditoria-tela tela-entrada">
        <CabecalhoTela
          icone={LuFileSearch}
          cor={CORES.ferramentas}
          titulo="Auditoria"
        />

        <div className="auditoria-filtros">
          <FiltroSegmentado opcoes={PERIODOS} ativa={periodo} onEscolher={(p) => escolherPeriodo(p)} cor={CORES.ferramentas} rotulo="Período" />
          {periodo === 'periodo' && (
            <div className="auditoria-datas">
              <label>
                De
                <input className="campo" type="date" value={escolhido.de} onChange={(e) => escolherData('de', e.target.value)} />
              </label>
              <label>
                Até
                <input className="campo" type="date" value={escolhido.ate} onChange={(e) => escolherData('ate', e.target.value)} />
              </label>
            </div>
          )}
          <div className="auditoria-campos">
            <select
              className="campo"
              value={filtro.acao}
              onChange={(e) => mudarFiltro({ acao: e.target.value })}
              aria-label="Tipo de ação"
            >
              <option value="">Todas as ações</option>
              {GRUPOS_ACAO.map((g) => (
                <optgroup key={g.grupo} label={g.grupo}>
                  {g.opcoes.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <input
              className="campo"
              value={tecnico}
              onChange={(e) => setTecnico(e.target.value)}
              placeholder="Técnico"
              aria-label="Técnico"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
            <input
              className="campo auditoria-busca"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Cliente, PPPoE, serial ou nº da OS"
              aria-label="Cliente, PPPoE, serial ou número da OS"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
            />
          </div>
          <div className="auditoria-resumo">
            <span>
              {dias ? plural(totalEventos) : ''}
              {dias && !erro && atualizadoEm != null && (
                <>
                  {' · '}
                  <LidoHa momento={atualizadoEm} prefixo="Atualizado" />
                </>
              )}
            </span>
            <span className="auditoria-resumo-acoes">
              {comFiltro && (
                <button type="button" className="auditoria-limpar" onClick={limparFiltros}>
                  Limpar filtros
                </button>
              )}
              {totalEventos > 0 && (
                <button type="button" className="auditoria-limpar" onClick={exportarCsv}>
                  <LuDownload size={16} /> CSV
                </button>
              )}
            </span>
          </div>
        </div>

        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => setRecarga((n) => n + 1)} />}
        {!erro && carregando && !dias && (
          <div className="auditoria-item">
            <Skeleton width="60%" height={14} />
            <Skeleton width="40%" height={12} />
          </div>
        )}
        {!erro && dias?.length === 0 && <EstadoVazio icone={LuFileSearch} titulo="Nenhuma ação encontrada" />}

        {!erro &&
          dias?.map((grupo) => (
            <section key={grupo.dia} className="auditoria-dia">
              <h2 className="auditoria-dia-titulo">
                <span>{grupo.titulo}</span>
                <span>{plural(grupo.eventos.length)}</span>
              </h2>
              <ul className="auditoria-lista">
                {grupo.eventos.map((ev, i) => {
                  const acao = POR_ACAO[ev.acao]
                  const Icone = acao?.icone ?? LuFileSearch
                  const alvo = ev.alvo ?? {}
                  const listaMudancas = mudancas(alvo, ev.acao)
                  const listaDetalhes = detalhes(alvo, ev.acao)
                  return (
                    <li
                      key={`${ev.quando}-${i}`}
                      className={`auditoria-item${GRAVES.has(ev.acao) ? ' auditoria-item-grave' : ''}`}
                      style={{ '--acao-cor': acao?.cor ?? CORES.ferramentas } as CSSProperties}
                    >
                      <div className="auditoria-topo">
                        <span className="auditoria-icone" aria-hidden="true">
                          <Icone size={20} />
                        </span>
                        <div className="auditoria-titulo">
                          <strong>{acao?.rotulo ?? ev.acao}</strong>
                          <span>
                            {ev.tecnico} · {hora(ev.quando)}
                          </span>
                          <span>IP {ev.ip}</span>
                          {ev.local !== undefined && <LocalDoTecnico local={ev.local} motivo={ev.local_motivo} />}
                        </div>
                      </div>

                      {listaMudancas.length > 0 && (
                        <div className="auditoria-mudancas">
                          {listaMudancas.map((m) => (
                            <div key={m.rotulo} className="auditoria-mudanca">
                              <span className="auditoria-rotulo">{m.rotulo}</span>
                              {m.antes !== undefined && (
                                <>
                                  <s className="auditoria-antes">{m.antes}</s>
                                  <LuArrowRight size={16} aria-label="para" />
                                </>
                              )}
                              <strong className="auditoria-depois">{m.depois}</strong>
                              {m.nota && <span className="auditoria-nota">({m.nota})</span>}
                            </div>
                          ))}
                        </div>
                      )}

                      {listaDetalhes.length > 0 && (
                        <dl className="auditoria-detalhes">
                          {listaDetalhes.map((d) => (
                            <div key={d.rotulo}>
                              <dt>{d.rotulo}</dt>
                              <dd>{d.valor}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}

        {!erro && mais && (
          <button
            className="botao botao-secundario botao-bloco"
            onClick={() => setLimite((l) => l + PASSO)}
            disabled={carregando}
          >
            {carregando ? 'Carregando…' : 'Carregar mais'}
          </button>
        )}
      </div>
    </PullToRefresh>
  )
}
