import { useMemo, useState } from 'react'
import { LuGitCompareArrows, LuTrash2, LuX } from 'react-icons/lu'
import { ApiError, aplicarControllrNoProjeto, type DpDto, type ItemProjetoDto } from '../api/client'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { carregarProjetoRede } from '../hooks/useProjetoRede'
import { formatarDistancia } from '../pages/conexao/localizacao'
import { compararCtos, ctosLongeDoCabo, ctosRenomeadas, diferencasCtos, pontoDoItem, type Coordenada } from '../utils/projetoRede'
import { useToast } from './Toast/useToast'

interface Linha {
  nome: string
  textos: string[]
  ponto: Coordenada | null
}

const doDp = (dp: DpDto): Coordenada | null => (dp.lat != null && dp.lng != null ? { lat: dp.lat, lng: dp.lng } : null)

/** Admin: CTOs diferentes entre o projeto e o Controllr. Atualizar grava no projeto; o Controllr não muda. */
export default function FolhaConferencia({
  itens,
  dps,
  onIr,
  onFechar,
}: {
  itens: ItemProjetoDto[]
  dps: DpDto[]
  onIr: (ponto: Coordenada) => void
  onFechar: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const { toast } = useToast()
  // 'tudo' ou o nome da CTO a remover do projeto.
  const [confirmando, setConfirmando] = useState<{ tudo: true } | { remover: string } | null>(null)
  const [gravando, setGravando] = useState(false)

  const { grupos, aplicar, quantas } = useMemo(() => {
    const divergencias = compararCtos(itens, dps)
    const renomeadas = ctosRenomeadas(divergencias)
    const soNoProjeto = divergencias.soNoProjeto.filter((i) => !renomeadas.some((r) => r.item === i))
    const soNoControllr = divergencias.soNoControllr.filter((dp) => !renomeadas.some((r) => r.dp === dp))
    const diferentes = diferencasCtos(itens, dps)
    const listas: { titulo: string; remover?: boolean; linhas: Linha[] }[] = [
      { titulo: 'Dados diferentes', linhas: diferentes.map((d) => ({ nome: d.dp.name, textos: d.textos, ponto: doDp(d.dp) })) },
      {
        titulo: 'Nome trocado no Controllr',
        linhas: renomeadas.map((r) => ({
          nome: r.dp.name,
          textos: [`No projeto: ${r.item.nome}, a ${formatarDistancia(r.metros)}`],
          ponto: doDp(r.dp),
        })),
      },
      { titulo: 'Só no Controllr', linhas: soNoControllr.map((dp) => ({ nome: dp.name, textos: dp.lat == null ? ['Sem posição'] : [], ponto: doDp(dp) })) },
      { titulo: 'Só no projeto', remover: true, linhas: soNoProjeto.map((i) => ({ nome: i.nome, textos: [], ponto: pontoDoItem(i) })) },
      {
        titulo: 'Longe do cabo',
        linhas: ctosLongeDoCabo(itens, dps).map((l) => ({
          nome: l.dp.name,
          textos: [`${formatarDistancia(l.metros)} do cabo mais próximo`],
          ponto: doDp(l.dp),
        })),
      },
    ]
    const ctos = [
      ...diferentes.filter((d) => d.textos.some((t) => !t.startsWith('Sem posição'))).map((d) => d.dp.name),
      ...soNoControllr.filter((dp) => dp.lat != null).map((dp) => dp.name),
    ]
    return {
      grupos: listas.filter((g) => g.linhas.length > 0),
      aplicar: { ctos, renomear: renomeadas.map((r) => ({ de: r.item.nome, para: r.dp.name })) },
      quantas: new Set([...ctos, ...renomeadas.map((r) => r.dp.name)]).size,
    }
  }, [itens, dps])

  async function gravar(dados: Parameters<typeof aplicarControllrNoProjeto>[0]) {
    setGravando(true)
    try {
      const { ajustes } = await aplicarControllrNoProjeto(dados)
      await carregarProjetoRede(true)
      const fora = ajustes.fora ? ` ${ajustes.fora} sem ramal no projeto ${ajustes.fora === 1 ? 'ficou' : 'ficaram'} de fora.` : ''
      toast(`Projeto atualizado.${fora}`, 'sucesso')
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Não foi possível atualizar o projeto.')
    } finally {
      setGravando(false)
      setConfirmando(null)
    }
  }

  const remover = confirmando && 'remover' in confirmando ? confirmando.remover : null
  return (
    <div className="folha-fundo" onClick={onFechar}>
      <div
        className="folha folha-projeto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-conferencia-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folha-projeto-topo">
          <h2 id="folha-conferencia-titulo">Projeto e Controllr</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>
        {grupos.length === 0 && <p className="folha-projeto-resumo">Sem diferenças em {dps.length} CTOs.</p>}
        {grupos.map((g) => (
          <div key={g.titulo}>
            <h3>
              {g.titulo}: {g.linhas.length}
            </h3>
            <ul className="folha-projeto-lista">
              {g.linhas.map((l, i) => (
                <li key={`${l.nome}-${i}`} className={g.remover ? 'folha-projeto-com-acao' : undefined}>
                  <button type="button" disabled={!l.ponto} onClick={() => l.ponto && onIr(l.ponto)}>
                    <span className="item-duas-linhas">
                      <strong>{l.nome}</strong>
                      {l.textos.map((t) => (
                        <small key={t}>{t}</small>
                      ))}
                    </span>
                  </button>
                  {g.remover && (
                    <button
                      type="button"
                      className="botao-icone botao-icone-fantasma"
                      disabled={gravando}
                      onClick={() => setConfirmando({ remover: l.nome })}
                      aria-label={`Remover ${l.nome} do projeto`}
                    >
                      <LuTrash2 size={18} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {g.remover && remover && (
              <Confirmacao
                texto={`Remover ${remover} do projeto da rede? O Controllr não muda.`}
                acao={gravando ? 'Removendo…' : 'Remover'}
                gravando={gravando}
                onCancelar={() => setConfirmando(null)}
                onConfirmar={() => void gravar({ remover: [remover] })}
              />
            )}
          </div>
        ))}
        {quantas > 0 &&
          (confirmando && 'tudo' in confirmando ? (
            <Confirmacao
              texto={`Gravar no projeto os dados do Controllr de ${quantas} ${quantas === 1 ? 'CTO' : 'CTOs'}?`}
              acao={gravando ? 'Atualizando…' : 'Atualizar'}
              gravando={gravando}
              onCancelar={() => setConfirmando(null)}
              onConfirmar={() => void gravar(aplicar)}
            />
          ) : (
            <button type="button" className="botao botao-primario botao-largo" disabled={gravando} onClick={() => setConfirmando({ tudo: true })}>
              <LuGitCompareArrows size={18} /> Atualizar projeto
            </button>
          ))}
      </div>
    </div>
  )
}

function Confirmacao({
  texto,
  acao,
  gravando,
  onCancelar,
  onConfirmar,
}: {
  texto: string
  acao: string
  gravando: boolean
  onCancelar: () => void
  onConfirmar: () => void
}) {
  return (
    <>
      <p className="folha-projeto-descricao">{texto}</p>
      <div className="folha-projeto-acoes">
        <button type="button" className="botao botao-secundario" disabled={gravando} onClick={onCancelar}>
          Cancelar
        </button>
        <button type="button" className="botao botao-primario" disabled={gravando} onClick={onConfirmar}>
          {acao}
        </button>
      </div>
    </>
  )
}
