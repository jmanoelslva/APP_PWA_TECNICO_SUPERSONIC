import { useState } from 'react'
import { LuUser, LuUsers } from 'react-icons/lu'
import { buscarVizinhos, type Vizinho } from '../../api/campo'
import { Aviso, Cartao, Item, Ponto } from '../../components/Campo'
import Skeleton from '../../components/Skeleton'
import { useConsulta } from '../../hooks/useConsulta'
import { formatarDbm } from '../../utils/formatacao'
import { lerVizinhos } from '../../utils/vizinhos'

const VISIVEIS = 5

/** Quem mais está na CTO do cliente, com a situação de agora. */
export default function VizinhosCto({ cpePk }: { cpePk: number }) {
  const { dados, erro, recarregar } = useConsulta(String(cpePk), () => buscarVizinhos(cpePk), 'Não foi possível consultar os vizinhos.')
  const [todos, setTodos] = useState(false)
  if (!dados) {
    return (
      <Cartao titulo="Vizinhos da CTO">
        {erro ? (
          <>
            <p className="campo-texto">{erro}</p>
            <button type="button" className="botao botao-secundario botao-largo" onClick={() => void recarregar()}>Repetir</button>
          </>
        ) : (
          <Skeleton height={120} />
        )}
      </Cartao>
    )
  }
  if (!dados.cto) return null
  // O cliente da OS primeiro.
  const lista = [...dados.results].sort((a, b) => Number(b.cpe_pk === cpePk) - Number(a.cpe_pk === cpePk))
  const aviso = lerVizinhos(dados.results, cpePk)
  const visiveis = todos ? lista : lista.slice(0, VISIVEIS)
  const valor = (v: Vizinho) => (v.online ? (v.rx == null ? 'Online' : `${formatarDbm(v.rx)} dBm`) : 'Offline')
  return (
    <>
      {aviso && (
        <Aviso tipo={aviso.soEste ? 'info' : 'atencao'} icone={aviso.soEste ? LuUser : LuUsers} titulo={aviso.titulo}>
          {aviso.texto}
        </Aviso>
      )}
      <Cartao titulo={`Vizinhos em ${dados.cto}`} extra={`${lista.filter((v) => v.online).length} de ${lista.length} online`}>
        <ul className="campo-lista">
          {visiveis.map((v) => (
            <Item
              key={v.cpe_pk}
              icone={<Ponto cor={v.online ? 'var(--cor-sucesso)' : 'var(--cor-erro)'} />}
              titulo={v.cliente ?? 'Sem nome'}
              detalhe={`${v.porta ? `Porta ${v.porta}` : 'Sem porta'} · ${v.cpe_pk === cpePk ? 'esta OS' : v.online ? 'online' : 'offline'}`}
            >
              <span className={`campo-valor${v.online ? '' : ' ruim'}`}>{valor(v)}</span>
            </Item>
          ))}
        </ul>
        {lista.length > visiveis.length && (
          <button type="button" className="botao botao-secundario botao-largo" onClick={() => setTodos(true)}>
            {lista.length - visiveis.length === 1 ? 'Ver o outro' : `Ver os outros ${lista.length - visiveis.length}`}
          </button>
        )}
      </Cartao>
    </>
  )
}
