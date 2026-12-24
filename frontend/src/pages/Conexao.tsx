import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LuWifi } from 'react-icons/lu'
import {
  ApiError,
  buscarCpe,
  buscarOnu,
  buscarSessaoOnlineCpe,
  listarDps,
  type CpeDto,
  type DpDto,
  type OnuDto,
} from '../api/client'
import CabecalhoTela from '../components/CabecalhoTela'
import Skeleton from '../components/Skeleton'
import PullToRefresh from '../components/PullToRefresh'
import EstadoVazio from '../components/EstadoVazio'
import EstadoErro from '../components/EstadoErro'
import { useToast } from '../components/Toast/useToast'
import { CORES } from '../utils/cores'
import BuscaUsuarioPppoe from './conexao/BuscaUsuarioPppoe'
import Abas, { useAbaLembrada, type Aba as AbaTela } from '../components/Abas'
import CardAcessoRoteador from './conexao/CardAcessoRoteador'
import CardCliente from './conexao/CardCliente'
import CardCto from './conexao/CardCto'
import CardObservacao from './conexao/CardObservacao'
import CardOnuResumo from './conexao/CardOnuResumo'
import CardPppoe from './conexao/CardPppoe'
import CardRede from './conexao/CardRede'
import CardSessaoOnline from './conexao/CardSessaoOnline'
import CardDiagnostico from './conexao/CardDiagnostico'
import BarraAtendimento from '../components/BarraAtendimento'
import CardWifi from './conexao/CardWifi'
import { statusDoCliente } from '../utils/statusCliente'
import './Conexao.css'

/** Conexão (CPE): carrega e monta os cartões; cada cartão guarda os próprios campos. */

type Aba = 'resumo' | 'roteador' | 'cto' | 'historico'

const ABAS: AbaTela<Aba>[] = [
  { chave: 'resumo', rotulo: 'Resumo' },
  { chave: 'roteador', rotulo: 'Roteador' },
  { chave: 'cto', rotulo: 'CTO' },
  { chave: 'historico', rotulo: 'Histórico' },
]

const CHAVE_ABA = 'supersonic-tecnico-aba-conexao'

export default function Conexao() {
  const [params, setParams] = useSearchParams()
  // pk 0 ou inválido: conta como ausente (ONU sem vínculo, caminho antigo).
  const pkValido = (v: string | null) => (Number(v) > 0 ? v : null)
  const cpePkParam = pkValido(params.get('cpe_pk'))
  const contractPkParam = pkValido(params.get('contract_pk'))
  const usernameParam = params.get('username')
  // cpe_pk tem prioridade.
  const temParametroInicial = !!cpePkParam || !!usernameParam || !!contractPkParam
  const { toast } = useToast()

  function buscarInicial() {
    if (cpePkParam) return buscarCpe({ cpe_pk: Number(cpePkParam) })
    if (usernameParam) return buscarCpe({ username: usernameParam, exato: true })
    return buscarCpe({ contract_pk: Number(contractPkParam) })
  }

  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [cpe, setCpe] = useState<CpeDto | null>(null)
  const [sessao, setSessao] = useState<Record<string, unknown> | null>(null)
  const [carregandoSessao, setCarregandoSessao] = useState(false)
  // Quando o app leu a sessão (Date.now()) — "Lido há X min" no card.
  const [sessaoLidaEm, setSessaoLidaEm] = useState<number | null>(null)
  const [onuResumo, setOnuResumo] = useState<OnuDto | null>(null)
  const [carregandoOnuResumo, setCarregandoOnuResumo] = useState(false)
  const [falhaSessao, setFalhaSessao] = useState(false)
  const [falhaOnu, setFalhaOnu] = useState(false)
  // Resposta de uma leitura anterior (outro cliente) não entra na tela.
  const leituraRef = useRef(0)
  const [dps, setDps] = useState<DpDto[]>([])
  const [aba, escolherAba] = useAbaLembrada(CHAVE_ABA, ABAS, cpePkParam ?? usernameParam ?? contractPkParam)

  function atualizarCpe(parcial: Partial<CpeDto>) {
    setCpe((atual) => (atual ? { ...atual, ...parcial } : atual))
  }

  useEffect(() => {
    listarDps()
      .then((resposta) => setDps(resposta.results))
      .catch(() => {
        /* Lista de CTOs é opcional. */
      })
  }, [])

  useEffect(() => {
    leituraRef.current++
    setCpe(null)
    if (!temParametroInicial) {
      setCarregando(false)
      return
    }
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpePkParam, usernameParam, contractPkParam])

  async function carregar() {
    const leitura = ++leituraRef.current
    setCarregando(true)
    setErro(null)
    // Zera a sessão anterior antes da nova consulta.
    setSessao(null)
    setSessaoLidaEm(null)
    setOnuResumo(null)
    setFalhaSessao(false)
    setFalhaOnu(false)
    try {
      const resposta = await buscarInicial()
      if (leitura !== leituraRef.current) return
      const cpeCarregado = resposta.results[0] ?? null
      setCpe(cpeCarregado)
      // Sem await: não trava o resto da tela.
      if (cpeCarregado?.pk != null) void carregarSessaoOnline(cpeCarregado.pk)
      if (cpeCarregado?.username) void carregarOnuResumo(cpeCarregado.username)
    } catch (excecao) {
      if (leitura !== leituraRef.current) return
      setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar os dados de conexão.')
    } finally {
      if (leitura === leituraRef.current) setCarregando(false)
    }
  }

  async function atualizarTela() {
    if (temParametroInicial) await carregar()
  }

  async function carregarSessaoOnline(cpePk: number) {
    const leitura = leituraRef.current
    setCarregandoSessao(true)
    try {
      const resposta = await buscarSessaoOnlineCpe(cpePk)
      if (leitura !== leituraRef.current) return
      setSessao(resposta.results[0] ?? {})
      setFalhaSessao(false)
      setSessaoLidaEm(Date.now())
    } catch (excecao) {
      if (leitura !== leituraRef.current) return
      setFalhaSessao(true)
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível consultar a sessão online.')
    } finally {
      if (leitura === leituraRef.current) setCarregandoSessao(false)
    }
  }

  async function carregarOnuResumo(username: string) {
    const leitura = leituraRef.current
    setCarregandoOnuResumo(true)
    try {
      const resposta = await buscarOnu({ username })
      if (leitura === leituraRef.current) setOnuResumo(resposta.results[0] ?? null)
    } catch {
      // Erro não trava a tela.
      if (leitura === leituraRef.current) setFalhaOnu(true)
    } finally {
      if (leitura === leituraRef.current) setCarregandoOnuResumo(false)
    }
  }

  return (
    <PullToRefresh aoAtualizar={atualizarTela}>
      <div className="conexao-tela tela-entrada">
        <BarraAtendimento
          tela="conexao"
          dados={
            cpe
              ? { clientPk: cpe.client_pk, cliente: cpe.client_complete_name, cpePk: cpe.pk, pppoe: cpe.username }
              : cpePkParam
                ? { cpePk: Number(cpePkParam) }
                : usernameParam
                  ? { pppoe: usernameParam }
                  : null
          }
        />
        {/* Título só na tela geral (busca); aberta para um cliente, a barra
            do atendimento já marca onde se está. */}
        {!temParametroInicial && <CabecalhoTela icone={LuWifi} cor={CORES.conexao} titulo="Conexão" />}

        {!temParametroInicial && (
          <>
            <BuscaUsuarioPppoe onEscolher={(parametros) => setParams(parametros, { replace: true })} />
            {!erro && (
              <EstadoVazio
                icone={LuWifi}
                titulo="Busque pelo usuário PPPoE"
                subtitulo="Ou acesse esta tela a partir dos detalhes de um cliente."
              />
            )}
          </>
        )}

        {carregando && (
          <div className="conexao-card">
            <Skeleton width="50%" height={16} />
            <Skeleton width="70%" height={13} />
            <Skeleton width="40%" height={13} />
          </div>
        )}

        {!carregando && erro && (
          <EstadoErro mensagem={erro} onTentarDeNovo={carregar} />
        )}

        {temParametroInicial && !carregando && !erro && !cpe && (
          <EstadoVazio icone={LuWifi} titulo="Nenhuma conexão encontrada" />
        )}

        {!carregando && !erro && cpe && (
          <>
            <CardCliente
              cpe={cpe}
              status={statusDoCliente({
                contratos: [cpe],
                // {} = consultou e não há sessão; null = ainda consultando/falhou.
                sessoes: [sessao == null ? null : Object.keys(sessao).length > 0],
              })}
            />
            {/* Abas: o técnico vai direto ao que precisa em vez de rolar
                por todos os cards. Cliente (com o selo) fica acima, sempre. */}
            <Abas abas={ABAS} ativa={aba} onEscolher={escolherAba} rotulo="Partes da conexão" />

            {aba === 'resumo' && (
              <>
                {/* Veredito primeiro: o que está errado e o próximo passo. */}
                <CardDiagnostico
                  key={`diag-${cpe.pk}`}
                  cpe={cpe}
                  sessao={sessao}
                  onu={onuResumo}
                  carregandoOnu={carregandoOnuResumo}
                  falhaOnu={falhaOnu}
                  falhaSessao={falhaSessao}
                  onAba={escolherAba}
                />
                {/* Sinal da ONU logo depois: é o que o técnico confere antes de tudo. */}
                <CardOnuResumo onu={onuResumo} carregando={carregandoOnuResumo} falhou={falhaOnu} />
                <CardPppoe key={cpe.pk} cpe={cpe} />
                <CardSessaoOnline
                  sessao={sessao}
                  carregando={carregandoSessao}
                  lidaEm={sessaoLidaEm}
                  portaRoteador={cpe.access_port}
                  onAtualizar={() => cpe.pk != null && carregarSessaoOnline(cpe.pk)}
                />
              </>
            )}
            {aba === 'roteador' && (
              <>
                {/* Sempre abertos: a aba já mostra só o roteador. */}
                <CardWifi key={cpe.pk} cpe={cpe} onAtualizado={atualizarCpe} />
                <CardAcessoRoteador key={cpe.pk} cpe={cpe} onAtualizado={atualizarCpe} />
                <CardObservacao key={cpe.pk} cpe={cpe} onAtualizado={atualizarCpe} />
              </>
            )}
            {aba === 'cto' && <CardCto key={cpe.pk} cpe={cpe} dps={dps} onAtualizado={atualizarCpe} />}
            {aba === 'historico' && <CardRede key={cpe.pk} cpe={cpe} />}
          </>
        )}
      </div>
    </PullToRefresh>
  )
}
