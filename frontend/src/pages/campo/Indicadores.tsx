import { useState } from 'react'
import { LuChartColumn, LuLock } from 'react-icons/lu'
import { lerIndicadores, type IndicadoresDto, type PeriodoDias } from '../../api/campo'
import { useSessao } from '../../auth/useSessao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, Item, Ponto } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useConsulta } from '../../hooks/useConsulta'
import { diaCurto, duracaoCurta } from '../../utils/campoTexto'
import { CORES } from '../../utils/cores'

function comparar(atual: number, anterior: number): string {
  const dif = atual - anterior
  return dif === 0 ? 'Igual ao período anterior' : `${Math.abs(dif)} a ${dif > 0 ? 'mais' : 'menos'} que no anterior`
}

function compararTempo(atual: number | null, anterior: number | null): string {
  if (atual == null) return 'Sem início registrado'
  if (anterior == null) return 'Sem período anterior'
  const min = Math.round((atual - anterior) / 60)
  return min === 0 ? 'Igual ao período anterior' : `${duracaoCurta(Math.abs(min) * 60)} a ${min > 0 ? 'mais' : 'menos'}`
}

/** Números das OS e da rede no período, contra o período anterior. Só para o admin (o servidor confere). */
export default function Indicadores() {
  const admin = useSessao().tecnico?.admin === true
  if (!admin) {
    return (
      <div className="tela-bloqueada tela-entrada">
        <EstadoVazio icone={LuLock} titulo="Só o admin abre os indicadores" />
      </div>
    )
  }
  return <Conteudo />
}

function Conteudo() {
  const [dias, setDias] = useState<PeriodoDias>('30')
  const { dados, erro, recarregar } = useConsulta(dias, () => lerIndicadores(dias), 'Não foi possível carregar os indicadores.')
  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuChartColumn} cor={CORES.ferramentas} titulo="Indicadores" />
        <FiltroSegmentado
          rotulo="Período"
          opcoes={[{ chave: '7', rotulo: 'Semana' }, { chave: '30', rotulo: 'Mês' }, { chave: '90', rotulo: 'Trimestre' }]}
          ativa={dias}
          onEscolher={setDias}
          cor={CORES.ferramentas}
        />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && <Numeros dados={dados} />}
      </div>
    </PullToRefresh>
  )
}

function Numeros({ dados }: { dados: IndicadoresDto }) {
  const { atual, anterior } = dados
  const maior = Math.max(1, ...dados.causas.map((c) => c.total))
  return (
    <>
      <div className="campo-numeros">
        <div>
          <strong>{atual.finalizadas}</strong>
          <span>OS finalizadas</span>
          <small>{comparar(atual.finalizadas, anterior.finalizadas)}</small>
        </div>
        <div>
          <strong>{atual.tempo_medio_s == null ? '—' : duracaoCurta(atual.tempo_medio_s)}</strong>
          <span>Tempo médio</span>
          <small>{compararTempo(atual.tempo_medio_s, anterior.tempo_medio_s)}</small>
        </div>
        <div>
          <strong>{atual.finalizadas ? `${Math.round((atual.voltaram / atual.finalizadas) * 100)}%` : '—'}</strong>
          <span>Voltaram em 30 dias</span>
          <small>{atual.voltaram} de {atual.finalizadas}</small>
        </div>
        <div>
          <strong>{atual.rompimentos}</strong>
          <span>Rompimentos</span>
          <small>{atual.reparo_medio_s == null ? 'Nenhum reparo concluído' : `Reparo médio: ${duracaoCurta(atual.reparo_medio_s)}`}</small>
        </div>
      </div>
      <Cartao titulo="Causas">
        {dados.causas.map((c) => (
          <div key={c.nome} className="campo-barra">
            <span>{c.nome}</span>
            <i style={{ width: `${(c.total / maior) * 100}%` }} aria-hidden="true" />
            <strong>{c.total}</strong>
          </div>
        ))}
        {dados.sem_causa > 0 && <p className="campo-nota">{dados.sem_causa} OS sem causa registrada. Instalação e retirada não pedem causa.</p>}
        {dados.causas.length === 0 && dados.sem_causa === 0 && <p className="campo-nota">Nenhuma OS finalizada no período.</p>}
      </Cartao>
      {dados.ctos.length > 0 && (
        <Cartao titulo="CTOs com mais OS">
          <ul className="campo-lista">
            {dados.ctos.map((c) => (
              <Item
                key={c.nome}
                icone={<Ponto cor={c.piorando ? 'var(--cor-erro)' : 'var(--cor-ferramentas)'} />}
                titulo={c.nome}
                detalhe={[c.piorando && 'Sinal piorando', c.reincidentes > 0 && `${c.reincidentes} ${c.reincidentes === 1 ? 'cliente reincidente' : 'clientes reincidentes'}`].filter(Boolean).join(' · ')}
              >
                <span className="campo-valor">{c.total}</span>
              </Item>
            ))}
          </ul>
        </Cartao>
      )}
      <p className="campo-nota">De {diaCurto(dados.de)} a {diaCurto(dados.ate)}, pelas OS finalizadas no app.</p>
    </>
  )
}
