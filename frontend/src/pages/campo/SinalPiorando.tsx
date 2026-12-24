import { useState } from 'react'
import { LuTrendingDown } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import { lerSinalPiorando, type PeriodoDias } from '../../api/campo'
import { listarDps } from '../../api/client'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, ConteudoItem, Ponto } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useConsulta } from '../../hooks/useConsulta'
import { diaCurto } from '../../utils/campoTexto'
import { corMaisProxima } from '../../utils/coresFibra'
import { CORES } from '../../utils/cores'
import { formatarDbm } from '../../utils/formatacao'

/** Pontos do minigráfico em 64×28. */
function tracado(valores: number[]): string {
  const [min, max] = [Math.min(...valores), Math.max(...valores)]
  const faixa = max - min || 1
  return valores.map((v, i) => `${(2 + (i * 60) / Math.max(1, valores.length - 1)).toFixed(1)},${(3 + ((max - v) / faixa) * 22).toFixed(1)}`).join(' ')
}

function Queda({ pontos, db }: { pontos: number[]; db: number }) {
  return (
    <>
      <svg className="campo-traco" width="64" height="28" viewBox="0 0 64 28" aria-hidden="true">
        <polyline points={tracado(pontos)} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="campo-valor ruim">{formatarDbm(db)} dB</span>
    </>
  )
}

/** CTOs e clientes com o sinal caindo, pelas leituras diárias. */
export default function SinalPiorando() {
  const [dias, setDias] = useState<PeriodoDias>('30')
  const { dados, erro, recarregar } = useConsulta(dias, () => lerSinalPiorando(dias), 'Não foi possível carregar o sinal.')
  const { dados: dps } = useConsulta('', () => listarDps().then((r) => r.results), '')
  const cor = (pk: number) => corMaisProxima(dps?.find((d) => d.pk === pk)?.cor)?.hex ?? '#808080'
  const deParaTexto = (i: { de: number; para: number }) => `${formatarDbm(i.de)} para ${formatarDbm(i.para)} dBm`
  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuTrendingDown} cor={CORES.ferramentas} titulo="Sinal piorando" />
        <FiltroSegmentado
          rotulo="Período"
          opcoes={[{ chave: '7', rotulo: '7 dias' }, { chave: '30', rotulo: '30 dias' }, { chave: '90', rotulo: '90 dias' }]}
          ativa={dias}
          onEscolher={setDias}
          cor={CORES.ferramentas}
        />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && dados.ctos.length + dados.clientes.length === 0 && (
          <EstadoVazio
            icone={LuTrendingDown}
            titulo={dados.desde ? 'Nenhum sinal piorando' : 'Ainda sem leituras'}
            subtitulo={dados.desde ? 'Nenhuma queda de 2 dB ou mais no período.' : 'A primeira leitura é feita às 5h.'}
          />
        )}
        {dados && dados.ctos.length > 0 && (
          <Cartao titulo="CTO inteira: verificar a CTO e o cabo">
            <ul className="campo-lista">
              {dados.ctos.map((c) => (
                <li key={c.dp_pk} className="campo-item">
                  <Link to={`/ficha/cto/${c.dp_pk}`} className="campo-item-abrir" viewTransition>
                    <ConteudoItem icone={<Ponto cor={cor(c.dp_pk)} />} titulo={c.nome} detalhe={`${c.piores} de ${c.total} clientes\n${deParaTexto(c)}`} />
                    <Queda pontos={c.pontos} db={c.db} />
                  </Link>
                </li>
              ))}
            </ul>
          </Cartao>
        )}
        {dados && dados.clientes.length > 0 && (
          <Cartao titulo="Um cliente: verificar o drop">
            <ul className="campo-lista">
              {dados.clientes.map((c) => (
                <li key={c.cpe_pk} className="campo-item">
                  <Link to={`/conexao?cpe_pk=${c.cpe_pk}`} className="campo-item-abrir" viewTransition>
                    <ConteudoItem
                      icone={<Ponto cor={cor(c.dp_pk)} />}
                      titulo={c.nome}
                      detalhe={`${c.cliente ?? 'Sem nome'}\n${c.porta ? `Porta ${c.porta}` : 'Sem porta'}\n${deParaTexto(c)}`}
                    />
                    <Queda pontos={c.pontos} db={c.db} />
                  </Link>
                </li>
              ))}
            </ul>
          </Cartao>
        )}
        {dados?.desde && <p className="campo-nota">Leituras guardadas pelo app todos os dias, às 5h, desde {diaCurto(dados.desde)}.</p>}
      </div>
    </PullToRefresh>
  )
}
