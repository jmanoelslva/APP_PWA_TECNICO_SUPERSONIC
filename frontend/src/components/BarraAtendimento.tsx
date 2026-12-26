import { useEffect, useState, type CSSProperties } from 'react'
import type { IconType } from 'react-icons'
import { LuCable, LuReceipt, LuUser, LuWifi, LuWrench } from 'react-icons/lu'
import { useLocation, useNavigate } from 'react-router-dom'
import { listarTodasOrdensServico, type OrdemServicoDto } from '../api/client'
import { usePermissao } from '../auth/usePermissao'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { caminhoOs, quandoOs } from '../utils/minhasOs'
import { useToast } from './Toast/useToast'
import BotaoVoltar from './BotaoVoltar'
import {
  EVENTO_ATENDIMENTO,
  destinosAtendimento,
  esquecerOs,
  lerAtendimento,
  mesmoAtendimento,
  osDoCliente,
  registrarAtendimento,
  type Atendimento,
  type DadosAtendimento,
  type TelaAtendimento,
} from '../utils/atendimento'
import { CORES } from '../utils/cores'
import { telaAnterior } from '../utils/navegacaoAbas'
import './BarraAtendimento.css'

const ITENS: { tela: TelaAtendimento; rotulo: string; Icone: IconType; cor: string }[] = [
  { tela: 'cliente', rotulo: 'Cliente', Icone: LuUser, cor: CORES.cliente },
  { tela: 'os', rotulo: 'OS', Icone: LuWrench, cor: CORES.suporte },
  { tela: 'conexao', rotulo: 'Conexão', Icone: LuWifi, cor: CORES.conexao },
  { tela: 'onu', rotulo: 'ONU', Icone: LuCable, cor: CORES.onu },
  { tela: 'financeiro', rotulo: 'Financeiro', Icone: LuReceipt, cor: CORES.financeiro },
]

/** Barra do atendimento (Cliente, OS, Conexão, ONU, Financeiro). Troca com replace: Voltar volta à origem. `dados` null
   enquanto carrega. */
export default function BarraAtendimento({ tela, dados }: { tela: TelaAtendimento; dados: DadosAtendimento | null }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [atendimento, setAtendimento] = useState<Atendimento | null>(() => lerAtendimento())
  const [buscandoOs, setBuscandoOs] = useState(false)
  // Cliente com mais de uma OS aberta: escolha numa janela, sem sair do atendimento.
  const [escolherOs, setEscolherOs] = useState<OrdemServicoDto[] | null>(null)
  useFecharComVoltar(escolherOs !== null, () => setEscolherOs(null))
  const chave = dados ? JSON.stringify(dados) : ''

  useEffect(() => {
    if (!dados) return
    registrarAtendimento(dados, tela, location.pathname + location.search)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, tela, location.pathname, location.search])

  useEffect(() => {
    const atualizar = () => setAtendimento(lerAtendimento())
    window.addEventListener(EVENTO_ATENDIMENTO, atualizar)
    return () => window.removeEventListener(EVENTO_ATENDIMENTO, atualizar)
  }, [])

  // Até registrar, vale o que a tela sabe (não mostra o cliente anterior).
  const valido = !!dados && mesmoAtendimento(atendimento, dados)
  const atual = valido ? atendimento : dados ? { ...dados, em: 0 } : null
  const destinos = destinosAtendimento(atual)
  const { pode } = usePermissao()
  const itens = ITENS.filter((item) => (item.tela === tela || destinos[item.tela]) && (item.tela !== 'financeiro' || pode('fin_ver')))
  // Seta só sem atalhos para mostrar. Conexão e ONU abertas pela aba do rodapé não têm para onde voltar.
  const comVoltar = telaAnterior(location.pathname) !== null || location.search !== ''
  // Carregando: guarda o lugar da barra.
  if (!atual) return comVoltar ? <div className="barra-atendimento"><div className="barra-atendimento-itens" /></div> : null
  if (itens.length < 2) {
    return comVoltar ? (
      <div className="barra-atendimento">
        <div className="barra-atendimento-itens">
          <BotaoVoltar />
        </div>
      </div>
    ) : null
  }

  // A OS guardada pode já ter sido fechada: confere nas OS abertas do cliente. Se a consulta falhar, abre a guardada.
  async function abrirOs(para: string) {
    if (atual?.clientPk == null) {
      navigate(para, { replace: true, viewTransition: true })
      return
    }
    const lembrada = atual.ticketPk
    setBuscandoOs(true)
    try {
      const escolha = osDoCliente(await listarTodasOrdensServico({ minhas: false, abertas: true }), atual.clientPk, atual)
      if (lembrada != null && !(escolha.tipo === 'uma' && escolha.ticketPk === lembrada)) esquecerOs(lembrada)
      if (escolha.tipo === 'uma') navigate(caminhoOs(escolha.ticketPk, escolha.osPk), { replace: true, viewTransition: true })
      else if (escolha.tipo === 'varias') setEscolherOs(escolha.ordens)
      else toast('Este cliente não tem OS em aberto.', 'info')
    } catch {
      if (lembrada != null) navigate(para, { replace: true, viewTransition: true })
      else toast('Não foi possível buscar as OS do cliente agora.')
    } finally {
      setBuscandoOs(false)
    }
  }

  return (
    <div className="barra-atendimento">
      <nav className="barra-atendimento-itens" aria-label="Telas do atendimento">
        {itens.map(({ tela: destino, rotulo, Icone, cor }) => {
          const ativo = destino === tela
          return (
            <button
              key={destino}
              type="button"
              className="barra-atendimento-item"
              data-ativo={ativo}
              aria-current={ativo ? 'page' : undefined}
              aria-busy={destino === 'os' && buscandoOs ? true : undefined}
              disabled={destino === 'os' && buscandoOs}
              style={{ '--item-cor': cor } as CSSProperties}
              onClick={() => {
                const para = destinos[destino]
                if (ativo || !para) return
                if (destino === 'os') void abrirOs(para)
                else navigate(para, { replace: true, viewTransition: true })
              }}
            >
              <Icone size={20} aria-hidden />
              {rotulo}
            </button>
          )
        })}
      </nav>

      {escolherOs && (
        <div className="barra-atendimento-os-fundo folha-fundo" onClick={() => setEscolherOs(null)}>
          <div
            className="barra-atendimento-os folha"
            role="dialog"
            aria-label="OS em aberto do cliente"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>OS em aberto</h2>
            <ul>
              {escolherOs.map((os) => (
                <li key={os.op_pk ?? os.ticket_pk}>
                  <button
                    type="button"
                    onClick={() => {
                      // Fecha a janela (history.back) antes de trocar de tela.
                      let feito = false
                      const trocar = () => {
                        if (feito) return
                        feito = true
                        window.removeEventListener('popstate', trocar)
                        navigate(caminhoOs(os.ticket_pk as number, os.op_pk), { replace: true, state: { os }, viewTransition: true })
                      }
                      window.addEventListener('popstate', trocar)
                      setTimeout(trocar, 400)
                      setEscolherOs(null)
                    }}
                  >
                    <strong>{os.task_name ?? os.op_desc ?? `OS ${os.op_number ?? os.ticket_pk}`}</strong>
                    <span>{quandoOs(os.op_date_sched) ?? 'Sem data'}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="botao botao-secundario botao-largo" onClick={() => setEscolherOs(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
