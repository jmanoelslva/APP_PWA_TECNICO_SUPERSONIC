import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { IconType } from 'react-icons'
import { LuActivity, LuCalculator, LuChevronRight, LuExternalLink, LuFileSearch, LuGauge, LuGlobe, LuHammer, LuHardDriveDownload, LuNetwork, LuPlug, LuRadar, LuScrollText, LuShieldCheck, LuZap } from 'react-icons/lu'
import { acessoAuditoria, ApiError, consultarMeuIp, type MeuIpResponse } from '../api/client'
import { usePermissao } from '../auth/usePermissao'
import { useSessao } from '../auth/useSessao'
import CabecalhoTela from '../components/CabecalhoTela'
import { CORES } from '../utils/cores'
import { buscarIpsPublicos } from '../utils/ipPublico'
import './Ferramentas.css'

interface Ferramenta {
  nome: string
  descricao: string
  url: string
  Icone: IconType
}

const FERRAMENTAS: Ferramenta[] = [
  {
    nome: 'SIMET (NIC.br)',
    descricao: 'top.nic.br · qualidade da conexão',
    url: 'https://top.nic.br/connection/',
    Icone: LuRadar,
  },
  { nome: 'Speedtest', descricao: 'speedtest.net · velocidade Ookla', url: 'https://www.speedtest.net/', Icone: LuGauge },
  { nome: 'Fast.com', descricao: 'Velocidade pela Netflix', url: 'https://fast.com/', Icone: LuZap },
  { nome: 'ISP Focus (IPv6)', descricao: 'tcp6.ispfocus.net.br', url: 'https://tcp6.ispfocus.net.br/', Icone: LuNetwork },
  { nome: 'ISP Focus (IPv4)', descricao: 'tcp4.ispfocus.net.br', url: 'https://tcp4.ispfocus.net.br/', Icone: LuNetwork },
  {
    nome: 'Teste de Bufferbloat',
    descricao: 'waveform.com · latência sob carga',
    url: 'https://www.waveform.com/tools/bufferbloat',
    Icone: LuActivity,
  },
  {
    nome: 'Verificador de porta aberta',
    descricao: 'yougetsignal.com · DVR e câmeras',
    url: 'https://www.yougetsignal.com/tools/open-ports/',
    Icone: LuPlug,
  },
]

export default function Ferramentas() {
  // Auditoria e Permissões só para quem tem acesso (tela Permissões / ADMIN_USUARIOS).
  const [podeAuditoria, setPodeAuditoria] = useState(false)
  const admin = useSessao().tecnico?.admin === true
  const { pode } = usePermissao()
  useEffect(() => {
    acessoAuditoria()
      .then((r) => setPodeAuditoria(r.permitido))
      .catch(() => setPodeAuditoria(false))
  }, [])
  const [resultadoV4, setResultadoV4] = useState<MeuIpResponse | null>(null)
  const [resultadoV6, setResultadoV6] = useState<MeuIpResponse | null>(null)
  // Só quando o navegador não descobriu IPv4 nem IPv6.
  const [resultadoGenerico, setResultadoGenerico] = useState<MeuIpResponse | null>(null)
  const [consultando, setConsultando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [jaConsultou, setJaConsultou] = useState(false)

  async function consultar() {
    setConsultando(true)
    setErro(null)
    setResultadoV4(null)
    setResultadoV6(null)
    setResultadoGenerico(null)
    try {
      const { ipv4, ipv6 } = await buscarIpsPublicos()

      if (!ipv4 && !ipv6) {
        const resposta = await consultarMeuIp()
        setResultadoGenerico(resposta)
        return
      }

      const [respostaV4, respostaV6] = await Promise.allSettled([
        ipv4 ? consultarMeuIp(ipv4) : Promise.reject(new Error('sem IPv4')),
        ipv6 ? consultarMeuIp(ipv6) : Promise.reject(new Error('sem IPv6')),
      ])
      if (respostaV4.status === 'fulfilled') setResultadoV4(respostaV4.value)
      if (respostaV6.status === 'fulfilled') setResultadoV6(respostaV6.value)
    } catch (excecao) {
      setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível consultar o IP.')
    } finally {
      setConsultando(false)
      setJaConsultou(true)
    }
  }

  return (
    <div className="ferramentas-tela tela-entrada">
      <CabecalhoTela
        icone={LuHammer}
        cor={CORES.ferramentas}
        titulo="Ferramentas"
      />

      <div className="ferramentas-ip-card">
        <div className="ferramentas-ip-topo">
          <span className="ferramentas-item-icone">
            <LuGlobe size={22} />
          </span>
          <span className="ferramentas-item-texto">
            <strong>Meu IP</strong>
            <span>IP público e localização da rede</span>
          </span>
        </div>

        <button
          type="button"
          className="botao botao-primario ferramentas-ip-botao"
          onClick={consultar}
          disabled={consultando}
          aria-busy={consultando}
        >
          {consultando ? 'Consultando…' : 'Consultar'}
        </button>

        {erro && <p className="ferramentas-ip-erro">{erro}</p>}

        {resultadoGenerico && <ResultadoIp titulo="IP" resultado={resultadoGenerico} />}
        {resultadoV4 && <ResultadoIp titulo="IPv4" resultado={resultadoV4} />}
        {resultadoV6 && <ResultadoIp titulo="IPv6" resultado={resultadoV6} />}

        {jaConsultou && !consultando && !erro && !resultadoV4 && !resultadoV6 && !resultadoGenerico && (
          <p className="ferramentas-ip-erro">Não foi possível determinar o IP.</p>
        )}
      </div>

      <ul className="ferramentas-lista">
        <li>
          <Link to="/ferramentas/potencia" className="ferramentas-item" viewTransition>
            <span className="ferramentas-item-icone">
              <LuCalculator size={22} />
            </span>
            <span className="ferramentas-item-texto">
              <strong>Potência óptica</strong>
              <span>Sinal esperado na ONU pelo caminho da fibra</span>
            </span>
            <LuChevronRight size={20} className="ferramentas-item-seta" />
          </Link>
        </li>
        {pode('firmwares') && (
          <li>
            <Link to="/ferramentas/firmwares" className="ferramentas-item" viewTransition>
              <span className="ferramentas-item-icone">
                <LuHardDriveDownload size={22} />
              </span>
              <span className="ferramentas-item-texto">
                <strong>Firmwares</strong>
                <span>Arquivos para atualizar ONU, roteador e OLT</span>
              </span>
              <LuChevronRight size={20} className="ferramentas-item-seta" />
            </Link>
          </li>
        )}
        {podeAuditoria && (
          <li>
            <Link to="/auditoria" className="ferramentas-item" viewTransition>
              <span className="ferramentas-item-icone">
                <LuFileSearch size={22} />
              </span>
              <span className="ferramentas-item-texto">
                <strong>Auditoria</strong>
                <span>Quem fez cada ação no app, e quando</span>
              </span>
              <LuChevronRight size={20} className="ferramentas-item-seta" />
            </Link>
          </li>
        )}
        {admin && (
          <li>
            <Link to="/log-controllr" className="ferramentas-item" viewTransition>
              <span className="ferramentas-item-icone">
                <LuScrollText size={22} />
              </span>
              <span className="ferramentas-item-texto">
                <strong>Log do Controllr</strong>
                <span>Quem fez cada ação no Controllr, e quando</span>
              </span>
              <LuChevronRight size={20} className="ferramentas-item-seta" />
            </Link>
          </li>
        )}
        {admin && (
          <li>
            <Link to="/permissoes" className="ferramentas-item" viewTransition>
              <span className="ferramentas-item-icone">
                <LuShieldCheck size={22} />
              </span>
              <span className="ferramentas-item-texto">
                <strong>Permissões</strong>
                <span>Quem abre o Coletor de OLTs e a Auditoria</span>
              </span>
              <LuChevronRight size={20} className="ferramentas-item-seta" />
            </Link>
          </li>
        )}
        {FERRAMENTAS.map((ferramenta) => (
          <li key={ferramenta.url}>
            <a href={ferramenta.url} target="_blank" rel="noreferrer" className="ferramentas-item">
              <span className="ferramentas-item-icone">
                <ferramenta.Icone size={22} />
              </span>
              <span className="ferramentas-item-texto">
                <strong>{ferramenta.nome}</strong>
                <span>{ferramenta.descricao}</span>
              </span>
              <LuExternalLink size={20} className="ferramentas-item-seta" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ResultadoIp({ titulo, resultado }: { titulo: string; resultado: MeuIpResponse }) {
  const { location, as_info: asInfo } = resultado
  return (
    <div className="ferramentas-ip-resultado">
      <span className="ferramentas-ip-resultado-titulo">{titulo}</span>
      <div>
        <span>IP</span>
        <strong>{resultado.ip}</strong>
      </div>
      {location?.city && (
        <div>
          <span>Cidade</span>
          <strong>{location.city}</strong>
        </div>
      )}
      {location?.region && (
        <div>
          <span>Estado</span>
          <strong>{location.region}</strong>
        </div>
      )}
      {location?.country && (
        <div>
          <span>País</span>
          <strong>{location.country}</strong>
        </div>
      )}
      {location?.postalCode && (
        <div>
          <span>CEP</span>
          <strong>{location.postalCode}</strong>
        </div>
      )}
      {location?.timezone && (
        <div>
          <span>Fuso horário</span>
          <strong>UTC{location.timezone}</strong>
        </div>
      )}
      {resultado.isp && (
        <div>
          <span>Provedor</span>
          <strong>{resultado.isp}</strong>
        </div>
      )}
      {asInfo?.name && asInfo.name !== resultado.isp && (
        <div>
          <span>Rede (ASN)</span>
          <strong>
            {asInfo.name}
            {asInfo.asn ? ` (AS${asInfo.asn})` : ''}
          </strong>
        </div>
      )}
    </div>
  )
}
