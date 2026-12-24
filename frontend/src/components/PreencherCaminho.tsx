import { useEffect, useRef, useState } from 'react'
import { LuBox, LuWifi } from 'react-icons/lu'
import { ApiError, buscarClientes, buscarCpe, listarDps, type DpDto } from '../api/client'
import { usePermissao } from '../auth/usePermissao'
import { itensDoProjeto } from '../hooks/useProjetoRede'
import { caminhoDaCto, caminhoDoCliente, camposSemDado, type CaminhoLido } from '../utils/caminhoOptico'
import { detectarTipoBusca } from '../utils/formatacao'
import { nomeCombina } from '../utils/projetoRede'
import { CORES } from '../utils/cores'
import { linhaCto } from '../utils/linhasBusca'
import { GrupoBusca, ListaBusca } from './GruposBusca'
import '../pages/Conexao.css'

const QTD_CTOS = 5
const QTD_CONEXOES = 20

interface Conexao {
  pk: number
  usuario: string
  cliente: string
}

/** Busca do cliente ou da CTO que preenche a calculadora de potência. */
export default function PreencherCaminho({ aoPreencher }: { aoPreencher: (caminho: CaminhoLido) => void }) {
  const { pode } = usePermissao()
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [falhou, setFalhou] = useState(false)
  const [ctos, setCtos] = useState<DpDto[]>([])
  const [conexoes, setConexoes] = useState<Conexao[]>([])
  const [situacao, setSituacao] = useState<{ texto: string; erro?: boolean; lendo?: boolean } | null>(null)
  // Muda a cada escolha: resposta de escolha anterior é descartada.
  const pedido = useRef(0)
  // Lista de CTOs lida uma vez por abertura da tela; falha é tentada de novo.
  const listaCtos = useRef<DpDto[] | null>(null)

  useEffect(() => {
    const termo = busca.trim()
    setCtos([])
    setConexoes([])
    if (termo.length < 2) return
    let cancelado = false
    setBuscando(true)
    const temporizador = setTimeout(async () => {
      const [dps, clientes, cpes] = await Promise.allSettled([
        listaCtos.current ?? listarDps().then((r) => (listaCtos.current = r.results)),
        buscarClientes(detectarTipoBusca(termo)),
        /\s/.test(termo) ? Promise.resolve({ results: [] }) : buscarCpe({ username: termo }),
      ])
      if (cancelado) return
      const achadas = new Map<number, Conexao>()
      if (cpes.status === 'fulfilled') {
        for (const c of cpes.value.results) if (c.pk && c.username) achadas.set(c.pk, { pk: c.pk, usuario: c.username, cliente: c.client_complete_name ?? '' })
      }
      if (clientes.status === 'fulfilled') {
        for (const { cliente, cpes: lista } of clientes.value.results) {
          for (const c of lista) if (c.cpe_pk && c.cpe_username) achadas.set(c.cpe_pk, { pk: c.cpe_pk, usuario: c.cpe_username, cliente: cliente.client_complete_name ?? '' })
        }
      }
      setCtos(dps.status === 'fulfilled' ? dps.value.filter((d) => nomeCombina(d.name, termo)) : [])
      // PPPoE idêntico primeiro: um trecho dele pode estar em outros usuários.
      const identico = (c: Conexao) => Number(c.usuario.toLowerCase() === termo.toLowerCase())
      setConexoes([...achadas.values()].sort((a, b) => identico(b) - identico(a)))
      setFalhou([dps, clientes, cpes].some((r) => r.status === 'rejected'))
      setBuscando(false)
    }, 350)
    return () => {
      cancelado = true
      clearTimeout(temporizador)
    }
  }, [busca])

  async function escolher(nome: string, ler: () => Promise<{ detalhe: string; caminho: CaminhoLido; comSinal: boolean }>) {
    const meu = ++pedido.current
    setAberta(false)
    setSituacao({ texto: `Lendo ${nome}…`, lendo: true })
    try {
      const { detalhe, caminho, comSinal } = await ler()
      if (meu !== pedido.current) return
      aoPreencher(caminho)
      setSituacao({ texto: `${detalhe}. Confira ${new Intl.ListFormat('pt-BR').format([...camposSemDado(caminho, comSinal), 'conectores', 'emendas'])}.` })
    } catch (excecao) {
      if (meu !== pedido.current) return
      setSituacao({ texto: excecao instanceof ApiError ? excecao.message : `Não foi possível ler ${nome}.`, erro: true })
    }
  }

  // Sem acesso à Rede óptica, o splitter 1 fica para conferir.
  const projeto = () => (pode('tela_rede') ? itensDoProjeto() : Promise.resolve([]))

  return (
    <div className="potencia-card">
      <div className="conexao-combobox">
        <label className="potencia-campo">
          <span>Preencher pelo cliente ou pela CTO</span>
          <input
            className="campo"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value)
              setAberta(true)
            }}
            onFocus={() => setAberta(true)}
            onBlur={() => setTimeout(() => setAberta(false), 150)}
            placeholder="Nome, CPF, PPPoE ou CTO"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        {aberta && busca.trim().length >= 2 && (
          <ListaBusca>
            {buscando && <p className="lista-busca-aviso">Buscando…</p>}
            <GrupoBusca
              titulo="CTOs"
              icone={LuBox}
              cor={CORES.conexao}
              limite={QTD_CTOS}
              linhas={ctos.map((dp) => ({
                ...linhaCto(dp),
                aoTocar: () =>
                  void escolher(dp.name, async () => ({ detalhe: `Dados da ${dp.name}`, caminho: await caminhoDaCto(dp, projeto()), comSinal: false })),
              }))}
            />
            <GrupoBusca
              titulo="Conexões PPPoE"
              icone={LuWifi}
              cor={CORES.conexao}
              limite={QTD_CONEXOES}
              linhas={conexoes.map((c) => ({
                chave: `cpe-${c.pk}`,
                titulo: c.usuario,
                detalhe: c.cliente,
                aoTocar: () =>
                  void escolher(c.usuario, async () => {
                    const { cto, caminho } = await caminhoDoCliente(c.pk, projeto())
                    return { detalhe: `Dados de ${c.usuario}, ${cto ? `na ${cto}` : 'sem CTO gravada'}`, caminho, comSinal: true }
                  }),
              }))}
            />
            {!buscando && ctos.length + conexoes.length === 0 && !falhou && <p className="lista-busca-aviso">Nada encontrado.</p>}
            {!buscando && falhou && <p className="lista-busca-aviso">Parte da busca não respondeu. Tente novamente.</p>}
          </ListaBusca>
        )}
      </div>
      <p className={`potencia-aviso${situacao?.erro ? ' potencia-aviso-ruim' : ''}`} aria-live="polite" aria-busy={situacao?.lendo}>
        {situacao?.texto ?? 'Traz o sinal lido, a distância, a potência da PON e os splitters.'}
      </p>
    </div>
  )
}
