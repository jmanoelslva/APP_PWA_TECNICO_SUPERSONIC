import { useState } from 'react'
import { LuCheck, LuClipboardCheck, LuLocateFixed, LuPencil, LuTriangleAlert } from 'react-icons/lu'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { lerRegistroOs, salvarRegistroOs, type RegistroOs } from '../../api/campo'
import { buscarCpe, buscarDetalheCliente, buscarOnu, listarDps, listarOrdensServico } from '../../api/client'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Aviso, Cartao, LinhaMarcavel, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import ModalEditarEndereco, { type AbaEndereco } from '../../components/ModalEditarEndereco'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { CORES } from '../../utils/cores'
import { escolherEndereco, escolherOs } from '../../utils/dadosDaOs'
import { formatarTelefone } from '../../utils/formatacao'
import { caminhoOs, enderecoCurto, telefonesDoCliente } from '../../utils/minhasOs'
import { PREFIXO_RASCUNHO } from '../../utils/rascunhoFinalizacao'
import { distanciaMetros, formatarDistancia } from '../conexao/localizacao'
import '../DetalheOrdemServico.css'

// Drop não passa disso: casa ou CTO marcada no lugar errado.
const LONGE_DA_CTO_M = 300

async function ler(ticketPk: number, osPk: number) {
  const { results } = await listarOrdensServico({ ticketPk, minhas: false, abertas: false, limit: 200 })
  const os = escolherOs(results, osPk)
  if (!os?.op_pk || !os.client_pk) throw new Error('OS sem cliente.')
  const [cliente, conexoes, dps, registro] = await Promise.all([
    buscarDetalheCliente(os.client_pk),
    buscarCpe(os.cpe_pk ? { cpe_pk: os.cpe_pk } : os.contract_pk ? { contract_pk: os.contract_pk } : { client_pk: os.client_pk }),
    listarDps().then((r) => r.results).catch(() => []),
    lerRegistroOs(ticketPk, os.op_pk).then((r) => r.registro.conferencia).catch(() => ({})),
  ])
  const cpe = conexoes.results[0] ?? null
  const onu = cpe?.username ? await buscarOnu({ username: cpe.username }).then((r) => r.results[0] ?? null).catch(() => null) : null
  return {
    os,
    osPk: os.op_pk,
    endereco: escolherEndereco(os, cliente.enderecos).endereco,
    telefones: telefonesDoCliente(cliente.telefones ?? [], cliente.cliente.client_phones),
    cpe,
    onu,
    dp: dps.find((d) => d.pk === cpe?.dp_pk) ?? null,
    conferido: registro as RegistroOs['conferencia'],
  }
}

/** Dados do cadastro conferidos com o que está na casa e na CTO. */
export default function Conferir() {
  const ticketPk = Number(useParams().ticketPk)
  const [params] = useSearchParams()
  const osPedida = Number(params.get('os'))
  const navigate = useNavigate()
  const { toast } = useToast()
  const { dados, erro, recarregar } = useConsulta(`${ticketPk}|${osPedida}`, () => ler(ticketPk, osPedida), 'Não foi possível carregar o cadastro.')
  // Marcas desta visita: sobrevivem à ida até a tela que corrige.
  const chave = `${PREFIXO_RASCUNHO}conferencia-${osPedida}`
  const [marcas, setMarcas] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(chave) ?? '{}') as Record<string, boolean>
    } catch {
      return {}
    }
  })
  const [editando, setEditando] = useState<AbaEndereco | null>(null)
  const [salvando, setSalvando] = useState(false)

  if (!dados) {
    return (
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuClipboardCheck} cor={CORES.cliente} titulo="Conferir cadastro" />
        {erro ? <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} /> : <Skeleton height={200} />}
      </div>
    )
  }

  const { os, osPk, endereco, telefones, cpe, onu, dp, conferido } = dados
  const lat = Number(endereco?.address_latitude)
  const lng = Number(endereco?.address_longitude)
  const metros = lat && lng && dp?.lat != null && dp.lng != null ? distanciaMetros(lat, lng, dp.lat, dp.lng) : null
  const volta = `&voltar_os=${ticketPk}`
  const irCto = cpe?.pk ? () => navigate(`/conexao?cpe_pk=${cpe.pk}&aba=cto${volta}`, { viewTransition: true }) : undefined
  const grupos = [
    {
      titulo: 'Na casa',
      itens: [
        { chave: 'telefone', rotulo: 'Telefone', valor: telefones.map(formatarTelefone).join(', '), corrigir: () => navigate(`/clientes/${os.client_pk}`, { viewTransition: true }) },
        { chave: 'endereco', rotulo: 'Endereço', valor: enderecoCurto(endereco ?? os), corrigir: endereco ? () => setEditando('endereco') : undefined },
        {
          chave: 'localizacao',
          rotulo: 'Localização',
          valor: lat && lng ? (metros == null ? 'Gravada no cadastro' : `A ${formatarDistancia(metros)} da CTO`) : '',
          corrigir: endereco ? () => setEditando('localizacao') : undefined,
        },
        {
          chave: 'onu',
          rotulo: 'ONU',
          valor: onu?.sn ? `Serial ${onu.sn}: conferir na etiqueta` : '',
          corrigir: cpe?.username ? () => navigate(`/onu?username=${encodeURIComponent(cpe.username!)}&aba=equipamento${volta}`, { viewTransition: true }) : undefined,
        },
      ],
    },
    {
      titulo: 'Na CTO',
      itens: [
        { chave: 'cto', rotulo: 'CTO', valor: cpe?.dp_name ?? '', corrigir: irCto },
        { chave: 'porta', rotulo: 'Porta', valor: cpe?.dp_port ? `Gravada ${cpe.dp_port}` : '', corrigir: irCto },
      ],
    },
  ]
  // Dado mudou depois de conferido: conferir de novo.
  const feito = (i: { chave: string; valor: string }) =>
    !!i.valor && (marcas[i.chave] ?? (conferido[i.chave]?.ok === true && conferido[i.chave].detalhe === i.valor.slice(0, 120)))

  function marcar(item: string, ok: boolean) {
    const novas = { ...marcas, [item]: ok }
    setMarcas(novas)
    try {
      localStorage.setItem(chave, JSON.stringify(novas))
    } catch {
      // sem armazenamento: vale nesta tela
    }
  }

  async function salvar() {
    setSalvando(true)
    try {
      const conferencia = Object.fromEntries(
        grupos.flatMap((g) => g.itens).map((i) => [i.chave, { ok: feito(i), detalhe: i.valor.slice(0, 120) || null }]),
      )
      await salvarRegistroOs(ticketPk, osPk, { conferencia })
      localStorage.removeItem(chave)
      toast('Conferência salva.', 'sucesso')
      navigate(caminhoOs(ticketPk, osPk), { replace: true })
    } catch (ex) {
      toast(textoDoErro(ex, 'Conferência não salva. Verificar a internet.'))
      setSalvando(false)
    }
  }

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuClipboardCheck} cor={CORES.cliente} titulo="Conferir cadastro" />
        <p className="campo-texto">{os.client_complete_name}</p>
        {metros != null && metros > LONGE_DA_CTO_M && (
          <Aviso tipo="atencao" icone={LuTriangleAlert} titulo={`Localização a ${formatarDistancia(metros)} da CTO`}>
            Verificar a CTO gravada e marcar a casa novamente.
          </Aviso>
        )}
        {grupos.map(({ titulo, itens }) => (
          <Cartao key={titulo} titulo={titulo} extra={`${itens.filter(feito).length} de ${itens.length}`}>
            <ul className="campo-lista">
              {itens.map((item) => {
                const ok = feito(item)
                const Icone = item.chave === 'localizacao' ? LuLocateFixed : LuPencil
                return (
                  <LinhaMarcavel
                    key={item.chave}
                    marcado={ok}
                    titulo={item.rotulo}
                    detalhe={item.valor || 'Não gravado'}
                    desabilitada={!item.valor}
                    onAlternar={() => marcar(item.chave, !ok)}
                  >
                    {ok ? (
                      <span className="campo-selo">Conferido</span>
                    ) : (
                      item.corrigir && (
                        <button type="button" className="campo-mini" aria-label={`Corrigir ${item.rotulo}`} onClick={item.corrigir}>
                          <Icone size={20} />
                        </button>
                      )
                    )}
                  </LinhaMarcavel>
                )
              })}
            </ul>
          </Cartao>
        ))}
        <p className="campo-nota">Tocar na linha quando o dado estiver certo. O botão ao lado abre a correção.</p>
        <div className="detalhe-ordem-barra-acao">
          <button type="button" className="botao botao-primario botao-bloco detalhe-ordem-barra-botao" disabled={salvando} aria-busy={salvando} onClick={() => void salvar()}>
            <LuCheck size={20} /> Salvar conferência
          </button>
        </div>
        {editando && endereco && (
          <ModalEditarEndereco
            endereco={endereco}
            abaInicial={editando}
            onFechar={() => setEditando(null)}
            onSalvo={() => {
              setEditando(null)
              toast('Endereço atualizado com sucesso.', 'sucesso')
              void recarregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}
