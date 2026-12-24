import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { IconType } from 'react-icons'
import { LuCable, LuChevronRight, LuUser, LuWifi } from 'react-icons/lu'
import type { ResultadosBusca } from '../hooks/useBuscaUnica'
import { CORES } from '../utils/cores'
import { linhaCliente, linhaConexao, linhaOnu, type LinhaBusca } from '../utils/linhasBusca'
import './GruposBusca.css'

/** Lista suspensa sob o campo de busca. Tocar não tira o foco do campo: ela fecharia antes de abrir o resultado. */
export function ListaBusca({ children }: { children: ReactNode }) {
  return (
    <div className="lista-busca" onMouseDown={(e) => e.preventDefault()}>
      {children}
    </div>
  )
}

/** Um grupo de resultados: título com a quantidade e linhas que abrem uma tela (`para`) ou escolhem (`aoTocar`). */
export function GrupoBusca({
  titulo,
  icone: Icone,
  cor,
  linhas,
  limite = Infinity,
  mais = false,
  contar = true,
  seta = true,
}: {
  titulo: string
  icone: IconType
  cor: string
  linhas: (LinhaBusca & { para?: string; aoTocar?: () => void })[]
  /** Quantas mostrar; acima disso a quantidade ganha "+". */
  limite?: number
  mais?: boolean
  contar?: boolean
  /** Sem seta quando tocar só preenche o campo. */
  seta?: boolean
}) {
  if (linhas.length === 0) return null
  const visiveis = linhas.slice(0, limite)
  return (
    <section className="busca-cliente-grupo">
      <h2>
        {titulo} {contar && <b>{`${visiveis.length}${mais || linhas.length > limite ? '+' : ''}`}</b>}
      </h2>
      <ul className="busca-cliente-lista">
        {visiveis.map((linha) => {
          const conteudo = (
            <>
              {linha.ponto ? (
                <i className="mapa-ctos-ponto" style={{ background: linha.ponto }} aria-hidden="true" />
              ) : linha.simbolo ? (
                <i className={linha.simbolo} aria-hidden="true" />
              ) : (
                <Icone size={20} style={{ color: cor }} aria-hidden="true" />
              )}
              <span className="item-duas-linhas">
                <strong>{linha.titulo}</strong>
                {(linha.detalhe || linha.livres != null) && (
                  <small>
                    {linha.livres != null && (
                      <b className={`vagas-cto${linha.livres <= 0 ? ' vagas-cto-lotada' : linha.livres <= 2 ? ' vagas-cto-poucas' : ''}`}>
                        {linha.livres <= 0 ? 'Lotada' : linha.livres === 1 ? '1 livre' : `${linha.livres} livres`}
                      </b>
                    )}
                    {linha.livres != null && linha.detalhe && ' · '}
                    {linha.detalhe}
                  </small>
                )}
              </span>
              {seta && <LuChevronRight size={20} className="busca-cliente-seta" aria-hidden="true" />}
            </>
          )
          return (
            <li key={linha.chave}>
              {linha.para ? (
                <Link to={linha.para} className="busca-cliente-link" viewTransition>
                  {conteudo}
                </Link>
              ) : (
                <button type="button" className="busca-cliente-link" onClick={linha.aoTocar}>
                  {conteudo}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Nome comum demais: a busca devolve só os primeiros. */
export function AvisoMaisClientes({ quantidade }: { quantidade: number }) {
  return (
    <p className="busca-cliente-mais" role="status">
      Mais de {quantidade} clientes. Digite o sobrenome, o CPF ou o contrato.
    </p>
  )
}

/** Trecho de usuário comum demais, idem. */
export function AvisoMaisConexoes({ quantidade }: { quantidade: number }) {
  return (
    <p className="busca-cliente-mais" role="status">
      Mais de {quantidade} conexões. Digite mais letras do usuário.
    </p>
  )
}

/** Resultados da busca, iguais na lista do Início e na tela Buscar. */
export default function GruposBusca({
  clientes,
  conexoes,
  onus,
  mais,
  maisConexoes,
}: Pick<ResultadosBusca, 'clientes' | 'conexoes' | 'onus' | 'mais' | 'maisConexoes'>) {
  return (
    <>
      {mais && <AvisoMaisClientes quantidade={clientes.length} />}
      <GrupoBusca
        titulo="Clientes"
        icone={LuUser}
        cor={CORES.cliente}
        mais={mais}
        linhas={clientes.map((r) => ({ ...linhaCliente(r), para: `/clientes/${r.client_pk}` }))}
      />
      {/* Com muitos clientes, o aviso deles já pede para refinar. */}
      {maisConexoes && !mais && <AvisoMaisConexoes quantidade={conexoes.length} />}
      <GrupoBusca
        titulo="Conexões PPPoE"
        icone={LuWifi}
        cor={CORES.conexao}
        mais={maisConexoes}
        linhas={conexoes.map((cpe) => ({ ...linhaConexao(cpe), para: `/conexao?cpe_pk=${cpe.pk}` }))}
      />
      <GrupoBusca
        titulo="ONU"
        icone={LuCable}
        cor={CORES.onu}
        linhas={onus.map((onu) => ({ ...linhaOnu(onu), para: `/onu?serial=${encodeURIComponent(onu.sn ?? '')}` }))}
      />
    </>
  )
}
