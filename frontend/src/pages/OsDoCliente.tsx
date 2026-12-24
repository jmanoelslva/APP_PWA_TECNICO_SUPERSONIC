import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LuChevronRight } from 'react-icons/lu'
import { ApiError, listarOsDoCliente, type OrdemServicoDto } from '../api/client'
import EstadoErro from '../components/EstadoErro'
import Skeleton from '../components/Skeleton'
import { formatarDataHora } from '../utils/formatacao'
import { caminhoOs } from '../utils/minhasOs'

/** Todas as OS do cliente (abertas, fechadas e canceladas). Só para o admin (o servidor confere). */

type Situacao = 'aberta' | 'finalizada' | 'fechada' | 'cancelada'

function situacao(os: OrdemServicoDto): Situacao {
  if (os.op_date_cancel) return 'cancelada'
  if (os.op_date_close) return 'fechada'
  if (os.etapa === 'finalizada') return 'finalizada'
  return 'aberta'
}

const ROTULO: Record<Situacao, string> = { aberta: 'Aberta', finalizada: 'Finalizada', fechada: 'Fechada', cancelada: 'Cancelada' }

export default function OsDoCliente({ clientPk }: { clientPk: number }) {
  const [ordens, setOrdens] = useState<OrdemServicoDto[] | null>(null)
  const [mais, setMais] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    let cancelado = false
    setErro(null)
    setOrdens(null)
    setMais(false)
    listarOsDoCliente(clientPk)
      .then((r) => {
        if (cancelado) return
        setOrdens(r.results)
        setMais(r.mais)
      })
      .catch((e) => !cancelado && setErro(e instanceof ApiError ? e.message : 'Não foi possível carregar as OS do cliente.'))
    return () => {
      cancelado = true
    }
  }, [clientPk, recarga])

  return (
    <section className="detalhe-cliente-secao">
      <h2>Todas as OS{ordens ? ` (${ordens.length}${mais ? '+' : ''})` : ''}</h2>
      {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => setRecarga((n) => n + 1)} />}
      {!erro && !ordens && (
        <div className="detalhe-cliente-item">
          <Skeleton width="60%" height={15} />
          <Skeleton width="40%" height={12} />
        </div>
      )}
      {!erro && ordens?.length === 0 && <p className="detalhe-cliente-vazio">Nenhuma OS para este cliente.</p>}
      {!erro &&
        ordens?.map((os) => {
          const s = situacao(os)
          const quando = s === 'cancelada' ? os.op_date_cancel : s === 'fechada' ? os.op_date_close : os.op_date_sched
          return (
            <Link key={os.op_pk} to={caminhoOs(os.ticket_pk as number, os.op_pk)} className="detalhe-cliente-item detalhe-cliente-os" viewTransition>
              <div className="detalhe-cliente-os-texto">
                <div className="detalhe-cliente-item-topo">
                  <strong>{os.task_name?.trim() || `OS #${os.op_pk}`}</strong>
                  <span className="detalhe-cliente-os-situacao" data-situacao={s}>
                    {ROTULO[s]}
                  </span>
                </div>
                <p>
                  Chamado #{os.ticket_pk}
                  {os.staff_username ? ` · ${os.staff_username}` : ''}
                </p>
                {quando && (
                  <p>
                    {s === 'fechada' ? 'Fechada em' : s === 'cancelada' ? 'Cancelada em' : 'Agendada para'} {formatarDataHora(quando)}
                  </p>
                )}
              </div>
              <LuChevronRight size={20} aria-hidden="true" />
            </Link>
          )
        })}
      {mais && <p className="detalhe-cliente-vazio">Mostrando as 200 mais recentes.</p>}
    </section>
  )
}
