import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LuUser, LuUsers } from 'react-icons/lu'
import CabecalhoTela from '../components/CabecalhoTela'
import CampoBusca from '../components/CampoBusca'
import EstadoVazio from '../components/EstadoVazio'
import GruposBusca, { GrupoBusca } from '../components/GruposBusca'
import LeitorCodigoBarras from '../components/LeitorCodigoBarras'
import Skeleton from '../components/Skeleton'
import { useBuscaUnica } from '../hooks/useBuscaUnica'
import { lerRecentes, limparRecentes, type ClienteRecente } from '../utils/buscaUnica'
import { CORES } from '../utils/cores'
import './Home.css'
import './BuscaCliente.css'

/** Busca completa (Enter no Início). Termo em ?busca=. */
export default function BuscaCliente() {
  const [params, setParams] = useSearchParams()
  const [busca, setBusca] = useState(params.get('busca') ?? '')
  const [aviso, setAviso] = useState<string | null>(null)
  const [lendoCodigo, setLendoCodigo] = useState(false)
  const [recentes, setRecentes] = useState<ClienteRecente[]>(lerRecentes)
  const { clientes, onus, conexoes, mais, maisConexoes, total, buscando, buscado, erro } = useBuscaUnica(busca)

  // O termo fica no endereço: Voltar traz a mesma busca.
  useEffect(() => {
    if (buscado) setParams({ busca: buscado }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscado])

  function aoBuscar(evento: FormEvent) {
    evento.preventDefault()
    if (busca.trim().length < 2) {
      setAviso('Digite um nome, contrato, CPF/CNPJ, serial da ONU ou login PPPoE.')
      return
    }
    // A busca já roda sozinha; Enter só fecha o teclado.
    ;(document.activeElement as HTMLElement | null)?.blur()
  }

  const mensagem = erro ?? aviso

  return (
    <div className="busca-cliente-tela tela-entrada">
      <CabecalhoTela icone={LuUsers} cor={CORES.cliente} titulo="Buscar" />

      <form className="busca-cliente-form" onSubmit={aoBuscar} role="search">
        <CampoBusca
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value)
            setAviso(null)
          }}
          onLer={() => setLendoCodigo(true)}
        />
        {mensagem && (
          <p className="busca-cliente-erro" role="alert">
            {mensagem}
          </p>
        )}
      </form>

      {buscando && (
        <ul className="busca-cliente-lista">
          {[0, 1].map((i) => (
            <li key={i} className="busca-cliente-carregando">
              <Skeleton width="60%" height={15} />
              <Skeleton width="40%" height={12} />
            </li>
          ))}
        </ul>
      )}

      {!buscando && !buscado && recentes.length > 0 && (
        <div className="busca-cliente-recentes">
          <button
            type="button"
            className="botao botao-fantasma botao-pequeno"
            onClick={() => {
              limparRecentes()
              setRecentes([])
            }}
          >
            Limpar
          </button>
          <GrupoBusca
            titulo="Abertos por último"
            contar={false}
            icone={LuUser}
            cor={CORES.cliente}
            linhas={recentes.map((c) => ({ chave: String(c.pk), para: `/clientes/${c.pk}`, titulo: c.nome }))}
          />
        </div>
      )}

      {!buscando && buscado && !erro && total === 0 && (
        <EstadoVazio icone={LuUsers} titulo="Nada encontrado" subtitulo="Confira os dados e tente novamente." />
      )}

      {!buscando && <GruposBusca clientes={clientes} conexoes={conexoes} onus={onus} mais={mais} maisConexoes={maisConexoes} />}

      {lendoCodigo && (
        <LeitorCodigoBarras
          onDetectado={(valor) => {
            setLendoCodigo(false)
            setBusca(valor.trim())
          }}
          onFechar={() => setLendoCodigo(false)}
        />
      )}
    </div>
  )
}
