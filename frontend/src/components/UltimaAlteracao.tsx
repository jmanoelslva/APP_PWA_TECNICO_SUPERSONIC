import { useEffect, useState } from 'react'
import { LuUndo2 } from 'react-icons/lu'
import { ApiError, buscarUltimaAlteracaoProjeto, desfazerAlteracaoProjeto, type AlteracaoProjeto } from '../api/client'
import { carregarProjetoRede } from '../hooks/useProjetoRede'
import { formatarDataHora } from '../utils/formatacao'
import { useToast } from './Toast/useToast'

/** Admin: última gravação no projeto da rede, com desfazer. */
export default function UltimaAlteracao() {
  const { toast } = useToast()
  const [ultima, setUltima] = useState<AlteracaoProjeto | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [desfazendo, setDesfazendo] = useState(false)

  function ler() {
    // Sem resposta, a seção não aparece.
    buscarUltimaAlteracaoProjeto()
      .then((r) => setUltima(r.ultima))
      .catch(() => setUltima(null))
  }
  useEffect(ler, [])

  if (!ultima) return null

  async function desfazer(id: string) {
    setDesfazendo(true)
    try {
      await desfazerAlteracaoProjeto(id)
      toast('Alteração desfeita no projeto.', 'sucesso')
      await carregarProjetoRede(true)
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Não foi possível desfazer.')
    } finally {
      setDesfazendo(false)
      setConfirmando(false)
      ler()
    }
  }

  return (
    <>
      <h3>Última alteração</h3>
      <p className="folha-projeto-resumo">
        {ultima.texto} · {ultima.usuario} · {formatarDataHora(ultima.quando)}
      </p>
      {confirmando ? (
        <>
          <p className="folha-projeto-descricao">Voltar o projeto para antes desta alteração? O Controllr não muda.</p>
          <div className="folha-projeto-acoes">
            <button type="button" className="botao botao-secundario" disabled={desfazendo} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
            <button type="button" className="botao botao-primario" disabled={desfazendo} onClick={() => void desfazer(ultima.id)}>
              {desfazendo ? 'Desfazendo…' : 'Desfazer'}
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="botao botao-secundario botao-largo" onClick={() => setConfirmando(true)}>
          <LuUndo2 size={18} /> Desfazer
        </button>
      )}
    </>
  )
}
