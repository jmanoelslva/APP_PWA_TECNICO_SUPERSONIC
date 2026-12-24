import { LuHandHelping, LuNavigation, LuWrench } from 'react-icons/lu'
import { Link, useParams } from 'react-router-dom'
import { lerApoio } from '../../api/campo'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import Skeleton from '../../components/Skeleton'
import { useConsulta } from '../../hooks/useConsulta'
import { CORES } from '../../utils/cores'
import { caminhoOs, quandoOs } from '../../utils/minhasOs'

/** Pedido de apoio aberto pelo aviso do celular. */
export default function Apoio() {
  const { id = '' } = useParams()
  const { dados, erro, recarregar } = useConsulta(id, () => lerApoio(id), 'Não foi possível abrir o pedido.')
  const a = dados?.apoio
  return (
    <div className="campo-tela tela-entrada">
      <CabecalhoTela icone={LuHandHelping} cor={CORES.suporte} titulo="Pedido de apoio" />
      {erro && !a && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
      {!a && !erro && <Skeleton height={200} />}
      {a && (
        <Cartao titulo={`${a.de} precisa de apoio`} extra={quandoOs(a.criado_em)}>
          <p className="campo-texto">{a.mensagem}</p>
          <dl className="campo-dados">
            <div><dt>Motivo</dt><dd>{a.motivo}</dd></div>
            {a.cliente && <div><dt>Cliente</dt><dd>{a.cliente}</dd></div>}
            {a.cto && <div><dt>CTO</dt><dd>{a.cto}</dd></div>}
          </dl>
          <div className="campo-par">
            {a.lat != null && a.lng != null && (
              <a className="botao botao-secundario acao-ir" href={`https://www.google.com/maps/dir/?api=1&destination=${a.lat}%2C${a.lng}`} target="_blank" rel="noreferrer">
                <LuNavigation size={18} /> Rota
              </a>
            )}
            {a.ticket_pk && (
              <Link className="botao botao-primario" to={caminhoOs(a.ticket_pk, a.op_pk)} viewTransition>
                <LuWrench size={18} /> Abrir OS
              </Link>
            )}
          </div>
        </Cartao>
      )}
    </div>
  )
}
