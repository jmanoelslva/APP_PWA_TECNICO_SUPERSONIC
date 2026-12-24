import { useState } from 'react'
import { LuShieldCheck } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import { listarPreventivas, type PreventivaDto, type PreventivaSugerida } from '../../api/campo'
import { listarDps } from '../../api/client'
import { usePermissao } from '../../auth/usePermissao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, ConteudoItem, Ponto } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { diaCurto, hojeServidor as hoje, nomeCurto } from '../../utils/campoTexto'
import { corMaisProxima } from '../../utils/coresFibra'
import { CORES } from '../../utils/cores'
import { FolhaAgendar, FolhaConcluir } from './FolhasPreventiva'

type Situacao = 'sugeridas' | 'agendadas' | 'feitas'

/** Manutenções sugeridas pelos registros do app, agendadas e feitas. */
export default function Preventivas() {
  const { pode } = usePermissao()
  const { toast } = useToast()
  const { dados, erro, recarregar } = useConsulta('', listarPreventivas, 'Não foi possível carregar as preventivas.')
  const { dados: dps } = useConsulta('', () => listarDps().then((r) => r.results), '')
  const [situacao, setSituacao] = useState<Situacao>('sugeridas')
  const [agendando, setAgendando] = useState<PreventivaSugerida | null>(null)
  const [aberta, setAberta] = useState<PreventivaDto | null>(null)
  const podeAgendar = pode('preventiva_agendar')

  const pkCto = (alvo: string) => Number(/^cto:(\d+)$/.exec(alvo)?.[1]) || null
  function linha(p: { alvo: string; nome: string }, motivo: string, detalhe: string) {
    const pk = pkCto(p.alvo)
    const conteudo = (
      <ConteudoItem
        icone={<Ponto cor={pk ? (corMaisProxima(dps?.find((d) => d.pk === pk)?.cor)?.hex ?? '#808080') : 'var(--cor-erro)'} />}
        titulo={p.nome}
        detalhe={detalhe}
      />
    )
    return (
      <Link to={`/preventivas/detalhe?${new URLSearchParams({ alvo: p.alvo, motivo })}`} className="campo-item-abrir" viewTransition>
        {conteudo}
      </Link>
    )
  }

  const grupos = [...new Set(dados?.sugeridas.map((s) => s.grupo))]
  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo="Preventivas" />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && (
          <>
            <FiltroSegmentado
              rotulo="Situação"
              opcoes={[
                { chave: 'sugeridas', rotulo: 'Sugeridas', quantidade: dados.sugeridas.length },
                { chave: 'agendadas', rotulo: 'Agendadas', quantidade: dados.agendadas.length },
                { chave: 'feitas', rotulo: 'Feitas', quantidade: dados.feitas.length },
              ]}
              ativa={situacao}
              onEscolher={setSituacao}
              cor={CORES.ferramentas}
            />
            {dados[situacao].length === 0 && (
              <EstadoVazio
                icone={LuShieldCheck}
                titulo={{ sugeridas: 'Nenhuma preventiva sugerida', agendadas: 'Nenhuma preventiva agendada', feitas: 'Nenhuma preventiva feita em 90 dias' }[situacao]}
              />
            )}
            {situacao === 'sugeridas' &&
              grupos.map((grupo) => (
                <Cartao key={grupo} titulo={grupo}>
                  <ul className="campo-lista">
                    {dados.sugeridas
                      .filter((s) => s.grupo === grupo)
                      .map((s) => (
                        <li key={s.alvo} className="campo-item">
                          {linha(s, s.grupo, s.detalhe)}
                          {podeAgendar && (
                            <button type="button" className="botao botao-secundario botao-pequeno" onClick={() => setAgendando(s)}>
                              Agendar
                            </button>
                          )}
                        </li>
                      ))}
                  </ul>
                </Cartao>
              ))}
            {situacao !== 'sugeridas' && dados[situacao].length > 0 && (
              <Cartao>
                <ul className="campo-lista">
                  {dados[situacao].map((p) => (
                    <li key={p.id} className="campo-item">
                      {linha(
                        p,
                        p.motivo,
                        p.feita_em
                          ? `${p.motivo}\n${diaCurto(p.feita_em)} · ${nomeCurto(p.feita_por)}\n${p.resultado}`
                          : `${p.motivo}${p.detalhe ? `: ${p.detalhe}` : ''}\n${p.data < hoje() ? 'Atrasada desde ' : ''}${diaCurto(p.data)} · ${nomeCurto(p.tecnico)}`,
                      )}
                      {!p.feita_em && (p.minha || podeAgendar) && (
                        <button type="button" className="botao botao-secundario botao-pequeno" onClick={() => setAberta(p)}>
                          Concluir
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </Cartao>
            )}
          </>
        )}
        {agendando && (
          <FolhaAgendar
            sugerida={agendando}
            onFechar={() => setAgendando(null)}
            onAgendada={() => {
              setAgendando(null)
              toast('Preventiva agendada.', 'sucesso')
              void recarregar()
            }}
          />
        )}
        {aberta && (
          <FolhaConcluir
            preventiva={aberta}
            podeCancelar={podeAgendar}
            onFechar={() => setAberta(null)}
            onPronto={(texto) => {
              setAberta(null)
              toast(texto, 'sucesso')
              void recarregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}
