import { LuRefreshCw } from 'react-icons/lu'
import Skeleton from '../../components/Skeleton'
import LidoHa from '../../components/LidoHa'
import IpComAcesso from '../../components/IpComAcesso'
import { ROTULOS_CODIGO, camposSessao } from './sessao'

// Números de uso em destaque; o resto em grupos. Rótulos de camposSessao (sessao.ts).
const DESTAQUE: [string, string][] = [['Tempo conectado', 'Conectado'], ['Download', 'Download'], ['Upload', 'Upload']]
const GRUPOS: { titulo: string; campos: [string, string][] }[] = [
  { titulo: 'Endereços', campos: [['IPv4', 'IPv4'], ['IPv6 (PX)', 'IPv6 (PX)'], ['IPv6 (PD)', 'IPv6 (PD)'], ['MAC da CPE', 'MAC da CPE']] },
  {
    titulo: 'Concentrador',
    campos: [['Concentrador', 'Nome'], ['IP concentrador', 'IP'], ['Porta NAS', 'Porta NAS'], ['Circuit ID', 'Circuit ID']],
  },
]

/** Sessão RADIUS ativa agora (carregada pela tela junto com a conexão). */
export default function CardSessaoOnline({
  sessao,
  carregando,
  lidaEm,
  onAtualizar,
  portaRoteador,
}: {
  sessao: Record<string, unknown> | null
  carregando: boolean
  lidaEm: number | null
  onAtualizar: () => void
  // Porta do acesso ao roteador (cpe_access_port), para abrir pelo IPv4.
  portaRoteador?: number
}) {
  const valores = new Map(camposSessao(sessao))
  const tempo = valores.get('Tempo conectado')
  const destaque = DESTAQUE.filter(([chave]) => valores.has(chave))
  // Porta NAS e Circuit ID iguais (comum no PPPoE): uma linha só.
  const nasIgualCircuito = valores.get('Porta NAS') != null && valores.get('Porta NAS') === valores.get('Circuit ID')
  const contrato = valores.get('Contrato')

  return (
    <div className="conexao-card">
      <div className="conexao-sessao-topo">
        <h2>Sessão online</h2>
        <button className="botao botao-secundario botao-pequeno" onClick={onAtualizar} disabled={carregando}>
          <LuRefreshCw size={16} /> {carregando ? 'Consultando…' : 'Atualizar'}
        </button>
      </div>
      {sessao && (
        <p className="conexao-sessao-lida">
          {tempo && <span className="conexao-sessao-chip">Online há {tempo}</span>}
          {tempo && ' · '}
          <LidoHa momento={lidaEm} />
        </p>
      )}
      {carregando && !sessao && <Skeleton width="60%" height={14} />}
      {sessao && valores.size === 0 && <p className="conexao-sessao-vazio">Cliente sem sessão online no momento.</p>}
      {sessao && destaque.length > 0 && (
        <div className="conexao-sessao-destaque">
          {destaque.map(([chave, rotulo]) => (
            <div key={chave}>
              <span>{rotulo}</span>
              <strong>{valores.get(chave)}</strong>
            </div>
          ))}
        </div>
      )}
      {sessao &&
        GRUPOS.map((grupo) => {
          const linhas = grupo.campos
            .filter(([chave]) => valores.has(chave) && !(nasIgualCircuito && chave === 'Circuit ID'))
            .map(([chave, rotulo]): [string, string] => [
              chave,
              nasIgualCircuito && chave === 'Porta NAS' ? 'Porta NAS · Circuit ID' : rotulo,
            ])
          if (linhas.length === 0) return null
          return (
            <section className="conexao-sessao-grupo" key={grupo.titulo}>
              <h3>{grupo.titulo}</h3>
              {linhas.map(([chave, rotulo]) => {
                const valor = valores.get(chave) ?? ''
                return (
                  <div className="conexao-linha conexao-linha-sessao" key={chave}>
                    <span>{rotulo}</span>
                    <strong className={ROTULOS_CODIGO.has(chave) ? 'conexao-valor-codigo' : undefined} title={valor}>
                      {chave === 'IPv4' ? <IpComAcesso ip={valor} porta={portaRoteador} /> : valor}
                    </strong>
                  </div>
                )
              })}
            </section>
          )
        })}
      {contrato && (
        <div className="conexao-linha conexao-linha-sessao conexao-sessao-contrato">
          <span>Contrato</span>
          <strong>{contrato}</strong>
        </div>
      )}
      {!carregando && !sessao && <p className="conexao-sessao-vazio">Não foi possível consultar a sessão online agora.</p>}
    </div>
  )
}
