import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LuGrid3X3, LuNavigation, LuWifi, LuX } from 'react-icons/lu'
import type { CpeDto, MotivoOfflineDto } from '../../api/client'
import { useFecharComVoltar } from '../../hooks/useFecharComVoltar'
import { corMaisProxima } from '../../utils/coresFibra'
import type { ClienteNoMapa, CtoNoMapa, PontoMapa } from '../../utils/mapaOffline'
import { motivoOffline } from '../../utils/motivoOffline'
import { grupoOffline, instanteDaQueda, tempoOffline } from '../../utils/offline'
import SeloMotivo from './SeloMotivo'
import { distanciaMetros, formatarDistancia } from '../conexao/localizacao'
import PortasCto from '../conexao/PortasCto'
import './FolhaOffline.css'

const rotaPara = (p: PontoMapa) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat}%2C${p.lng}`

function distancia(de: PontoMapa | null, ate: PontoMapa): string | null {
  return de ? `${formatarDistancia(distanciaMetros(de.lat, de.lng, ate.lat, ate.lng))} de você` : null
}

function Tempo({ cpe }: { cpe: CpeDto }) {
  const instante = instanteDaQueda(cpe)
  return <em className={grupoOffline(instante) === 'hoje' ? 'folha-offline-hoje' : undefined}>{tempoOffline(instante)}</em>
}

/** CTO ou cliente tocado no mapa de offline. */
export default function FolhaOffline({
  cto,
  cliente,
  minhaLocalizacao,
  motivos,
  onFechar,
}: {
  cto: CtoNoMapa | null
  cliente: ClienteNoMapa | null
  minhaLocalizacao: PontoMapa | null
  motivos: Map<string, MotivoOfflineDto>
  onFechar: () => void
}) {
  const [portasAbertas, setPortasAbertas] = useState(false)
  useFecharComVoltar(true, onFechar)
  if (!cto && !cliente) return null
  const motivoDe = (cpe: CpeDto) => (cpe.username ? motivoOffline(motivos.get(cpe.username)) : null)
  const motivoCliente = cliente ? motivoDe(cliente.cpe) : null

  return (
    <div className="folha-offline-fundo folha-fundo" onClick={onFechar}>
      <div
        className="folha-offline folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-offline-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        {cto ? (
          <>
            <div className="folha-offline-topo">
              <i style={{ background: corMaisProxima(cto.dp.cor)?.hex ?? '#555555' }} aria-hidden="true" />
              <h2 id="folha-offline-titulo">{cto.dp.name}</h2>
              <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
                <LuX size={20} />
              </button>
            </div>
            <p className="folha-offline-resumo">
              <b>{cto.cpes.length} offline</b>
              {` · ${cto.cpes.filter((c) => grupoOffline(instanteDaQueda(c)) === 'hoje').length} hoje`}
              {distancia(minhaLocalizacao, cto) && ` · ${distancia(minhaLocalizacao, cto)}`}
            </p>
            <div className="folha-offline-acoes">
              <a className="botao botao-secundario acao-ir" href={rotaPara(cto)} target="_blank" rel="noopener noreferrer">
                <LuNavigation size={18} /> Rota
              </a>
              <button type="button" className="botao botao-secundario acao-rede" onClick={() => setPortasAbertas((v) => !v)}>
                <LuGrid3X3 size={18} /> {portasAbertas ? 'Ocultar portas' : 'Ver portas'}
              </button>
            </div>
            {portasAbertas && (
              <PortasCto dpPk={cto.dp.pk} limite={cto.dp.limite} porta="" cpePk={undefined} onEscolherPorta={() => {}} />
            )}
            <h3 className="folha-offline-subtitulo">Offline nesta CTO</h3>
            <ul className="folha-offline-lista">
              {cto.cpes.map((cpe) => (
                <li key={cpe.pk}>
                  <div>
                    <strong>{cpe.client_complete_name || cpe.username}</strong>
                    <span>
                      {cpe.dp_port != null ? `Porta ${cpe.dp_port} · ` : ''}
                      <Tempo cpe={cpe} />
                      {motivoDe(cpe) && ` · ${motivoDe(cpe)!.titulo}`}
                    </span>
                  </div>
                  <Link className="botao botao-secundario acao-rede" to={`/conexao?cpe_pk=${cpe.pk}`} viewTransition>
                    <LuWifi size={18} /> Conexão
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          cliente && (
            <>
              <div className="folha-offline-topo">
                <h2 id="folha-offline-titulo">{cliente.cpe.client_complete_name || cliente.cpe.username}</h2>
                <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
                  <LuX size={20} />
                </button>
              </div>
              <p className="folha-offline-resumo">
                {cliente.cpe.username && <span className="folha-offline-mono">{cliente.cpe.username}</span>}
                {cliente.cpe.username && ' · '}
                <Tempo cpe={cliente.cpe} />
                {distancia(minhaLocalizacao, cliente) && ` · ${distancia(minhaLocalizacao, cliente)}`}
              </p>
              <p className="folha-offline-resumo">
                {cliente.cpe.dp_name
                  ? `${cliente.cpe.dp_name}${cliente.cpe.dp_port != null ? ` · porta ${cliente.cpe.dp_port}` : ''}`
                  : 'Sem CTO gravada'}
              </p>
              {motivoCliente && <SeloMotivo motivo={motivoCliente} passo />}
              <div className="folha-offline-acoes">
                <a className="botao botao-secundario acao-ir" href={rotaPara(cliente)} target="_blank" rel="noopener noreferrer">
                  <LuNavigation size={18} /> Rota
                </a>
                <Link className="botao botao-secundario acao-rede" to={`/conexao?cpe_pk=${cliente.cpe.pk}`} viewTransition>
                  <LuWifi size={18} /> Conexão
                </Link>
              </div>
            </>
          )
        )}
      </div>
    </div>
  )
}
