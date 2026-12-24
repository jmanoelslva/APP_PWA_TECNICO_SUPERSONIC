import { useState } from 'react'
import { LuBox, LuCalendarPlus, LuCamera, LuCheck, LuChevronRight, LuGauge, LuNavigation, LuShieldCheck, LuUnplug } from 'react-icons/lu'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { lerPreventiva, type ClienteDaCto } from '../../api/campo'
import { listarDps } from '../../api/client'
import { usePermissao } from '../../auth/usePermissao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, ConteudoItem, Item, Ponto } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { diaCurto, nomeCurto } from '../../utils/campoTexto'
import { CORES } from '../../utils/cores'
import { formatarDbm } from '../../utils/formatacao'
import { PASSOS_PREVENTIVA } from '../../utils/passosPreventiva'
import { FolhaAgendar, FolhaConcluir } from './FolhasPreventiva'

const VISIVEIS = 5

function textoCliente(c: ClienteDaCto): string {
  const sinal = c.para == null ? 'Sem leitura de sinal' : c.de != null && c.db != null && c.db <= -1 ? `${formatarDbm(c.de)} para ${formatarDbm(c.para)} dBm` : `${formatarDbm(c.para)} dBm`
  return [`${c.porta ? `Porta ${c.porta}` : 'Sem porta'} · ${sinal}`, c.quedas ? `${c.quedas} ${c.quedas === 1 ? 'queda' : 'quedas'} na semana` : ''].filter(Boolean).join('\n')
}

/** Motivo, clientes, o que fazer e última visita de uma preventiva. */
export default function PreventivaDetalhe() {
  const [params] = useSearchParams()
  const alvo = params.get('alvo') ?? ''
  const motivo = params.get('motivo') ?? ''
  const pkCto = Number(/^cto:(\d+)$/.exec(alvo)?.[1]) || null
  const { pode } = usePermissao()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { dados, erro, recarregar } = useConsulta(`${alvo}|${motivo}`, () => lerPreventiva(alvo, motivo), 'Não foi possível abrir a preventiva.')
  const { dados: dps } = useConsulta('', () => listarDps().then((r) => r.results), '')
  const [todos, setTodos] = useState(false)
  const [folha, setFolha] = useState(false)
  const dp = dps?.find((d) => d.pk === pkCto)

  if (!dados) {
    return (
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo="Preventiva" />
        {erro ? <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} /> : <Skeleton height={300} />}
      </div>
    )
  }

  const { agendada } = dados
  const afetados = dados.clientes.filter((c) => c.afetado)
  const lista = afetados.length ? afetados : dados.clientes
  const passos = PASSOS_PREVENTIVA[motivo] ?? []
  const podeAgendar = pode('preventiva_agendar')
  const linhas: [string, string][] = [
    ['Motivo', motivo],
    ...(agendada ? ([['Agendada', `${diaCurto(agendada.data)} · ${nomeCurto(agendada.tecnico)}`]] as [string, string][]) : []),
    ...(pkCto ? ([['Clientes na CTO', String(dados.clientes.length)]] as [string, string][]) : []),
    ['Última visita', dados.visita ? `${diaCurto(dados.visita.em)} · ${nomeCurto(dados.visita.tecnico)}` : 'Nenhuma no app'],
  ]
  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo={dados.nome} />
        <Cartao>
          <dl className="campo-dados">
            {linhas.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt>{rotulo}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
          {dados.detalhe && <p className="campo-texto" style={{ marginTop: 10 }}>{dados.detalhe}.</p>}
          {pkCto && (
            <div className="campo-par">
              {dp?.lat != null && dp.lng != null && (
                <a className="botao botao-secundario acao-ir" href={`https://www.google.com/maps/dir/?api=1&destination=${dp.lat}%2C${dp.lng}`} target="_blank" rel="noreferrer">
                  <LuNavigation size={18} /> Rota
                </a>
              )}
              <Link to={`/ficha/cto/${pkCto}`} className="botao botao-secundario" viewTransition>
                <LuBox size={18} /> Ficha
              </Link>
            </div>
          )}
          {pkCto && (
            <Link to={`/ficha/cto/${pkCto}/potencia`} className="botao botao-secundario botao-largo" style={{ marginTop: 8 }} viewTransition>
              <LuGauge size={18} /> Potência por porta
            </Link>
          )}
        </Cartao>
        {passos.length > 0 && (
          <Cartao titulo="O que fazer">
            <ol className="campo-ordem">{passos.map((p) => <li key={p}>{p}</li>)}</ol>
          </Cartao>
        )}
        {dados.falta.length > 0 && (
          <Cartao titulo="Falta registrar">
            <ul className="campo-lista">
              {dados.falta.map((f) => <Item key={f} icone={f.startsWith('Foto') ? <LuCamera size={20} aria-hidden="true" /> : <LuGauge size={20} aria-hidden="true" />} titulo={f} />)}
            </ul>
          </Cartao>
        )}
        {lista.length > 0 && (
          <Cartao titulo={afetados.length ? 'Clientes afetados' : 'Clientes, do sinal mais baixo'} extra={afetados.length ? `${afetados.length} de ${dados.clientes.length}` : undefined}>
            <ul className="campo-lista">
              {(todos ? lista : lista.slice(0, VISIVEIS)).map((c) => (
                <li key={c.cpe_pk} className="campo-item">
                  <Link to={`/conexao?cpe_pk=${c.cpe_pk}`} className="campo-item-abrir" viewTransition>
                    <ConteudoItem titulo={c.cliente ?? 'Sem nome'} detalhe={textoCliente(c)} />
                    {c.db != null && c.db <= -1 && <span className="campo-valor ruim">{formatarDbm(c.db)} dB</span>}
                    <LuChevronRight size={20} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
            {!todos && lista.length > VISIVEIS && (
              <button type="button" className="botao botao-secundario botao-largo" onClick={() => setTodos(true)}>
                Ver todos os {lista.length}
              </button>
            )}
          </Cartao>
        )}
        {dados.rompimentos.length > 0 && (
          <Cartao titulo="Rompimentos">
            <ul className="campo-lista">
              {dados.rompimentos.map((r) => (
                <li key={r.id} className="campo-item">
                  <Link to={`/rompimentos/${r.id}`} className="campo-item-abrir" viewTransition>
                    <ConteudoItem icone={pkCto ? <LuUnplug size={20} aria-hidden="true" /> : <Ponto cor="var(--cor-erro)" />} titulo={r.texto} detalhe={`${diaCurto(r.criado_em)} · ${r.causa ?? 'Sem causa'}`} />
                    <LuChevronRight size={20} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Cartao>
        )}
        {agendada
          ? (agendada.minha || podeAgendar) && (
              <button type="button" className="botao botao-primario botao-largo" onClick={() => setFolha(true)}>
                <LuCheck size={18} /> Concluir preventiva
              </button>
            )
          : podeAgendar && (
              <button type="button" className="botao botao-primario botao-largo" onClick={() => setFolha(true)}>
                <LuCalendarPlus size={18} /> Agendar preventiva
              </button>
            )}
        {folha && agendada && (
          <FolhaConcluir
            preventiva={agendada}
            podeCancelar={podeAgendar}
            onFechar={() => setFolha(false)}
            onPronto={(texto) => {
              toast(texto, 'sucesso')
              navigate('/preventivas', { replace: true })
            }}
          />
        )}
        {folha && !agendada && (
          <FolhaAgendar
            sugerida={{ alvo, nome: dados.nome, grupo: motivo, detalhe: dados.detalhe }}
            onFechar={() => setFolha(false)}
            onAgendada={() => {
              setFolha(false)
              toast('Preventiva agendada.', 'sucesso')
              void recarregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}
