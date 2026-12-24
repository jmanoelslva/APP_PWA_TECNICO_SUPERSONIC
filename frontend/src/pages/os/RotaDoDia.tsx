import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { LuArrowDown, LuArrowUp, LuArrowUpDown, LuCheck, LuMap, LuMapPinOff, LuNavigation, LuRoute } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import { listarTodasOrdensServico } from '../../api/client'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, ConteudoItem } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useConsulta } from '../../hooks/useConsulta'
import { CORES } from '../../utils/cores'
import { caminhoOs, osDoDia } from '../../utils/minhasOs'
import type { Coordenada } from '../../utils/projetoRede'
import { linkRotaDoDia, melhorOrdem, mover, paradasDoDia, trechosDaRota, type Parada } from '../../utils/rotaDia'
import { formatarDistancia, obterMelhorLocalizacao } from '../conexao/localizacao'

const MapaPontos = lazy(() => import('../../components/MapaPontos'))
const PRECISAO_M = 100

/** Ordem das OS de hoje do técnico, com o caminho no Google Maps. */
export default function RotaDoDia() {
  const { dados, erro, recarregar } = useConsulta(
    '',
    async () => osDoDia(await listarTodasOrdensServico({ minhas: true, abertas: true })).map((i) => i.os),
    'Não foi possível carregar as OS.',
  )
  const [origem, setOrigem] = useState<Coordenada | null>(null)
  // Ordem escolhida à mão (op_pk).
  const [manual, setManual] = useState<number[] | null>(null)
  const [mudando, setMudando] = useState(false)

  useEffect(() => {
    if (!navigator.geolocation) return
    let cancelado = false
    obterMelhorLocalizacao({ pararComPrecisaoM: PRECISAO_M })
      .then(({ coords }) => !cancelado && setOrigem({ lat: coords.latitude, lng: coords.longitude }))
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [])

  const { ordem, semLocal } = useMemo(() => {
    const { paradas, semLocal } = paradasDoDia(dados ?? [])
    const melhor = melhorOrdem(paradas, origem)
    if (!manual) return { ordem: melhor, semLocal }
    const posicao = (p: Parada) => (manual.includes(p.os.op_pk!) ? manual.indexOf(p.os.op_pk!) : manual.length)
    return { ordem: [...melhor].sort((a, b) => posicao(a) - posicao(b)), semLocal }
  }, [dados, origem, manual])
  const trechos = trechosDaRota(ordem, origem)
  const total = trechos.reduce<number>((soma, t) => soma + (t ?? 0), 0)
  const maps = linkRotaDoDia(ordem)

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuRoute} cor={CORES.suporte} titulo="Rota do dia" />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados?.length === 0 && <EstadoVazio icone={LuRoute} titulo="Nenhuma OS para hoje" acao={{ rotulo: 'Ver todas as OS', to: '/suporte' }} />}
        {ordem.length > 0 && (
          <>
            <Suspense fallback={<Skeleton height={200} />}>
              <MapaPontos
                pontos={ordem.map((p, i) => ({ lat: p.lat, lng: p.lng, rotulo: String(i + 1) }))}
                descricao={`Mapa com as ${ordem.length} paradas do dia`}
              />
            </Suspense>
            <Cartao
              titulo={`${ordem.length} OS ${manual ? 'na ordem escolhida' : 'na melhor ordem'}`}
              extra={total > 0 ? formatarDistancia(total) : undefined}
            >
              <ul className="campo-lista">
                {ordem.map((p, i) => {
                  const nome = p.os.client_complete_name ?? 'Cliente'
                  const trecho = trechos[i]
                  return (
                    <li key={p.os.op_pk} className="campo-item">
                      <Link to={caminhoOs(p.os.ticket_pk!, p.os.op_pk)} state={{ os: p.os }} className="campo-item-abrir" viewTransition>
                        <ConteudoItem
                          icone={<span className="campo-pino">{i + 1}</span>}
                          titulo={nome}
                          detalhe={`${p.os.task_name ?? 'OS'}\n${p.hora ? `Marcada para ${p.hora}` : 'Sem horário'}${trecho == null ? '' : ` · ${i === 0 ? 'a' : 'mais'} ${formatarDistancia(trecho)}`}`}
                        />
                      </Link>
                      {mudando ? (
                        <span className="campo-quantidade">
                          {([[-1, 'Subir', LuArrowUp], [1, 'Descer', LuArrowDown]] as const).map(([passo, rotulo, Icone]) => (
                            <button
                              key={passo}
                              type="button"
                              className="campo-mini"
                              aria-label={`${rotulo} ${nome}`}
                              disabled={!ordem[i + passo]}
                              onClick={() => setManual(mover(ordem.map((o) => o.os.op_pk!), i, i + passo))}
                            >
                              <Icone size={20} />
                            </button>
                          ))}
                        </span>
                      ) : (
                        <a
                          className="campo-mini"
                          href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat}%2C${p.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Rota até ${nome}`}
                        >
                          <LuNavigation size={20} />
                        </a>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Cartao>
            <div className="campo-par">
              <button type="button" className="botao botao-secundario" disabled={ordem.length < 2} onClick={() => setMudando(!mudando)}>
                {mudando ? <LuCheck size={18} /> : <LuArrowUpDown size={18} />} {mudando ? 'Pronto' : 'Mudar ordem'}
              </button>
              <a className="botao botao-primario" href={maps ?? undefined} target="_blank" rel="noreferrer">
                <LuMap size={18} /> Abrir no Maps
              </a>
            </div>
            {manual && (
              <button type="button" className="botao botao-secundario botao-largo" style={{ marginTop: 8 }} onClick={() => setManual(null)}>
                Voltar à melhor ordem
              </button>
            )}
            <p className="campo-nota" style={{ marginTop: 12 }}>
              Distâncias em linha reta{origem ? '' : '. Sem a sua localização, a rota começa na primeira OS'}.
              {ordem.length > 9 && ' O Maps recebe as 9 primeiras paradas.'}
            </p>
          </>
        )}
        {semLocal.length > 0 && (
          <Cartao titulo="Sem localização no cadastro">
            <ul className="campo-lista">
              {semLocal.map((os) => (
                <li key={os.op_pk} className="campo-item">
                  <Link to={caminhoOs(os.ticket_pk!, os.op_pk)} state={{ os }} className="campo-item-abrir" viewTransition>
                    <ConteudoItem icone={<LuMapPinOff size={20} />} titulo={os.client_complete_name ?? 'Cliente'} detalhe={[os.task_name, os.address_neighborhood].filter(Boolean).join(' · ')} />
                  </Link>
                </li>
              ))}
            </ul>
          </Cartao>
        )}
      </div>
    </PullToRefresh>
  )
}
