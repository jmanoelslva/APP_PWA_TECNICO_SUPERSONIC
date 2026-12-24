import { useState } from 'react'
import { LuInfo, LuPhone, LuSend, LuUsers } from 'react-icons/lu'
import { useParams } from 'react-router-dom'
import { lerRompimento } from '../../api/campo'
import { buscarCpe, buscarDetalheCliente, listarDps, type CpeDto, type DpDto } from '../../api/client'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Aviso, Cartao, ConteudoItem, Item, Ponto, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { itensDoProjeto } from '../../hooks/useProjetoRede'
import { conexoesEmUso, ctosAfetadas, estaOnline, mensagemAfetados } from '../../utils/clientesAfetados'
import { corMaisProxima } from '../../utils/coresFibra'
import { CORES } from '../../utils/cores'
import { linkLigar } from '../../utils/formatacao'
import { quandoOs, telefonesDoCliente } from '../../utils/minhasOs'

type Situacao = 'afetados' | 'offline' | 'online'
type Grupo = { dp: DpDto; clientes: CpeDto[]; falhou: boolean }
// CTOs consultadas ao mesmo tempo.
const PARALELO = 4

async function ler(id: string) {
  const [{ rompimento: r }, { results: dps }, itens] = await Promise.all([lerRompimento(id), listarDps(), itensDoProjeto()])
  const cabo = itens.find((i) => i.tipo === 'linha' && i.nome === r.cabo)
  const { ctos, backbone } = cabo ? ctosAfetadas(cabo, r, itens, dps) : { ctos: [], backbone: false }
  const grupos: Grupo[] = []
  for (let i = 0; i < ctos.length; i += PARALELO) {
    grupos.push(
      ...(await Promise.all(
        ctos.slice(i, i + PARALELO).map(async (dp) => {
          const lidos = await buscarCpe({ dp_pk: dp.pk }).catch(() => null)
          return { dp, clientes: conexoesEmUso(lidos?.results ?? []), falhou: !lidos }
        }),
      )),
    )
  }
  return { cabo: r.cabo, semCabo: !cabo, backbone, grupos }
}

/** CTOs e clientes depois do rompimento, com a situação de agora. */
export default function Afetados() {
  const { id = '' } = useParams()
  const { toast } = useToast()
  const { dados, erro, recarregar } = useConsulta(id, () => ler(id), 'Não foi possível consultar os clientes.')
  const [situacao, setSituacao] = useState<Situacao>('afetados')
  const [escolhida, setEscolhida] = useState<number | null>(null)
  const [ligando, setLigando] = useState<number | null>(null)

  async function ligar(cpe: CpeDto) {
    if (!cpe.client_pk) return
    setLigando(cpe.pk ?? null)
    try {
      const { telefones, cliente } = await buscarDetalheCliente(cpe.client_pk)
      const link = telefonesDoCliente(telefones ?? [], cliente.client_phones).map(linkLigar).find(Boolean)
      if (link) window.location.href = link
      else toast('Cliente sem telefone no cadastro.', 'info')
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível consultar o telefone.'))
    } finally {
      setLigando(null)
    }
  }

  const grupos = dados?.grupos ?? []
  const todos = grupos.flatMap((g) => g.clientes)
  const online = todos.filter(estaOnline)
  const comOnline = grupos.filter((g) => g.clientes.some(estaOnline))
  const naSituacao = (c: CpeDto) => situacao === 'afetados' || estaOnline(c) === (situacao === 'online')
  const comClientes = grupos.filter((g) => g.clientes.some(naSituacao))
  const aberta = comClientes.find((g) => g.dp.pk === escolhida) ?? comClientes[0]
  const lista = aberta?.clientes.filter(naSituacao) ?? []

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuUsers} cor={CORES.offline} titulo="Clientes afetados" />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && (
          <>
            <p className="campo-texto">
              {dados.backbone ? `CTOs com fibra em ${dados.cabo}. O projeto não informa o lado: conferir pela situação de cada CTO.` : `Depois do rompimento em ${dados.cabo}`}
            </p>
            {grupos.length === 0 && (
              <p className="campo-texto">{dados.semCabo ? 'Este cabo não está mais no projeto da rede.' : 'Nenhuma CTO depois deste ponto no projeto.'}</p>
            )}
          </>
        )}
        {dados && grupos.length > 0 && (
          <>
            <FiltroSegmentado
              rotulo="Clientes"
              opcoes={[
                { chave: 'afetados', rotulo: dados.backbone ? 'Todos' : 'Afetados', quantidade: todos.length },
                { chave: 'offline', rotulo: 'Offline', quantidade: todos.length - online.length },
                { chave: 'online', rotulo: 'Online', quantidade: online.length },
              ]}
              ativa={situacao}
              onEscolher={setSituacao}
              cor={CORES.offline}
            />
            <Cartao titulo={dados.backbone ? 'CTOs do cabo' : 'CTOs depois do ponto'}>
              <ul className="campo-lista">
                {grupos.map((g) => {
                  const fora = g.clientes.filter((c) => !estaOnline(c)).length
                  return (
                    <li key={g.dp.pk} className="campo-item">
                      <button type="button" className="campo-item-abrir" aria-pressed={aberta === g} onClick={() => setEscolhida(g.dp.pk)}>
                        <ConteudoItem
                          icone={<Ponto cor={corMaisProxima(g.dp.cor)?.hex ?? '#808080'} />}
                          titulo={g.dp.name}
                          detalhe={g.falhou ? 'Não foi possível consultar' : g.clientes.length === 1 ? '1 cliente' : `${g.clientes.length} clientes`}
                        />
                        {g.clientes.length > 0 && <span className={`campo-valor${fora ? ' ruim' : ''}`}>{fora ? `${fora} offline` : 'Todos online'}</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Cartao>
            {!dados.backbone && online.length > 0 && online.length < todos.length && (
              <Aviso
                tipo="atencao"
                icone={LuInfo}
                titulo={`${online.length === 1 ? '1 cliente online' : `${online.length} clientes online`} em ${comOnline.map((g) => g.dp.name).join(', ')}`}
              >
                Verificar se a CTO gravada na conexão está certa.
              </Aviso>
            )}
            {aberta && (
              <Cartao titulo={aberta.dp.name} extra={`${lista.length} de ${aberta.clientes.length}`}>
                <ul className="campo-lista">
                  {lista.map((c) => (
                    <Item
                      key={c.pk}
                      titulo={c.client_complete_name ?? c.username ?? 'Sem nome'}
                      detalhe={`${c.dp_port ? `Porta ${c.dp_port}` : 'Sem porta'} · ${estaOnline(c) ? 'online' : `offline${c.date_acct ? ` desde ${quandoOs(c.date_acct)?.replace('Hoje ', '')}` : ''}`}`}
                    >
                      <button type="button" className="campo-mini" disabled={ligando !== null} aria-label={`Ligar para ${c.client_complete_name ?? c.username}`} onClick={() => void ligar(c)}>
                        <LuPhone size={20} />
                      </button>
                    </Item>
                  ))}
                </ul>
              </Cartao>
            )}
            {todos.length > online.length && (
              <a
                className="botao botao-secundario botao-largo"
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(mensagemAfetados(dados.cabo, grupos.map((g) => ({ cto: g.dp.name, clientes: g.clientes }))))}`}
              >
                <LuSend size={18} /> Enviar lista ao escritório
              </a>
            )}
          </>
        )}
      </div>
    </PullToRefresh>
  )
}
