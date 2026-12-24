import { useState } from 'react'
import { LuChevronRight, LuTriangleAlert, LuUnplug } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import { listarRompimentos, type CaboRepetido, type RompimentoResumo } from '../../api/campo'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Aviso, Cartao, ConteudoItem, Ponto } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useConsulta } from '../../hooks/useConsulta'
import { segundosEntre } from '../../utils/auditoria'
import { diaCurto, duracaoCurta, mesExtenso, nomeCurto } from '../../utils/campoTexto'
import { CORES } from '../../utils/cores'

const VERIFICAR: Record<string, string> = {
  Caminhão: 'Verificar a altura do cabo.',
  Poda: 'Verificar as árvores no trajeto.',
  Poste: 'Verificar a fixação e os postes do trecho.',
  Vandalismo: 'Verificar outro trajeto ou reforço.',
  Animal: 'Verificar a proteção do cabo.',
}

function textoRepetido(r: CaboRepetido): string {
  if (!r.causa) return 'Sem causa registrada.'
  return `${r.causa}${r.vezes_causa === r.vezes ? ` ${r.vezes === 2 ? 'nas duas' : `nas ${r.vezes}`}` : ` em ${r.vezes_causa}`}. ${VERIFICAR[r.causa] ?? ''}`.trim()
}

function detalhe(r: RompimentoResumo): string {
  const perto = r.perto ? `a ${r.perto_m ?? 0} m de ${r.perto}` : r.texto
  const fim = r.concluido_em ? `reparo em ${duracaoCurta(segundosEntre(r.criado_em, r.concluido_em))}` : r.equipe_em ? 'equipe no local' : 'aguardando equipe'
  return `${r.causa ?? 'Sem causa'} · ${perto}\n${diaCurto(r.criado_em)} · ${fim} · ${nomeCurto(r.tecnico)}`
}

/** Rompimentos registrados: em aberto e concluídos, por mês. */
export default function Rompimentos() {
  const { dados, erro, recarregar } = useConsulta('', listarRompimentos, 'Não foi possível carregar os rompimentos.')
  const [escolhida, setEscolhida] = useState<'abertos' | 'concluidos' | null>(null)
  const abertos = dados?.results.filter((r) => !r.concluido_em) ?? []
  const concluidos = dados?.results.filter((r) => r.concluido_em) ?? []
  // Sem nada em aberto, abre no histórico.
  const situacao = escolhida ?? (abertos.length > 0 ? 'abertos' : 'concluidos')
  const lista = situacao === 'abertos' ? abertos : concluidos
  const meses = [...new Set(lista.map((r) => r.criado_em.slice(0, 7)))]
  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuUnplug} cor={CORES.offline} titulo="Rompimentos" />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && (
          <>
            <FiltroSegmentado
              rotulo="Situação"
              opcoes={[
                { chave: 'abertos', rotulo: 'Abertos', quantidade: abertos.length },
                { chave: 'concluidos', rotulo: 'Concluídos', quantidade: concluidos.length },
              ]}
              ativa={situacao}
              onEscolher={setEscolhida}
              cor={CORES.offline}
            />
            {dados.repetidos.map((r) => (
              <Aviso key={r.cabo} tipo="atencao" icone={LuTriangleAlert} titulo={`${r.cabo} rompeu ${r.vezes} vezes em ${dados.meses} meses`}>
                {textoRepetido(r)}
              </Aviso>
            ))}
            {lista.length === 0 && (
              <EstadoVazio
                icone={LuUnplug}
                titulo={situacao === 'abertos' ? 'Nenhum rompimento em aberto' : 'Nenhum rompimento concluído'}
                subtitulo="Para registrar: Rede óptica, tocar no cabo, medir pelo OTDR e tocar em Registrar rompimento."
                acao={{ rotulo: 'Abrir a Rede óptica', to: '/rede' }}
              />
            )}
            {meses.map((mes) => (
              <Cartao key={mes} titulo={mesExtenso(mes)}>
                <ul className="campo-lista">
                  {lista
                    .filter((r) => r.criado_em.startsWith(mes))
                    .map((r) => (
                      <li key={r.id} className="campo-item">
                        <Link to={`/rompimentos/${r.id}`} className="campo-item-abrir" viewTransition>
                          <ConteudoItem icone={<Ponto cor={r.concluido_em ? 'var(--cor-sucesso)' : 'var(--cor-erro)'} />} titulo={r.cabo} detalhe={detalhe(r)} />
                          <LuChevronRight size={20} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                </ul>
              </Cartao>
            ))}
          </>
        )}
      </div>
    </PullToRefresh>
  )
}
