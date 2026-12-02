import { useLayoutEffect, useRef, useState } from 'react'
import { LuSave } from 'react-icons/lu'
import { ApiError, atualizarDetalhesCpe, type CpeDto } from '../../api/client'
import { useToast } from '../../components/Toast/useToast'
import CartaoConexao from './CartaoConexao'

/** cpe_obs, doc oficial de /aaa_ctl/cpe/update. Salvar próprio, separado da CTO. */
export default function CardObservacao({
  cpe,
  onAtualizado,
}: {
  cpe: CpeDto
  onAtualizado: (parcial: Partial<CpeDto>) => void
}) {
  const { toast } = useToast()
  const [obs, setObs] = useState(cpe.obs ?? '')
  const [salvando, setSalvando] = useState(false)
  const caixa = useRef<HTMLTextAreaElement>(null)

  // Altura = texto: cresce e encolhe ao digitar e ao mudar a largura da tela.
  useLayoutEffect(() => {
    const el = caixa.current
    if (!el) return
    const ajustar = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
    }
    ajustar()
    window.addEventListener('resize', ajustar)
    return () => window.removeEventListener('resize', ajustar)
  }, [obs])

  async function salvar() {
    if (!cpe.pk) return
    setSalvando(true)
    try {
      await atualizarDetalhesCpe(cpe.pk, { cpe_obs: obs })
      onAtualizado({ obs })
      toast('Observação atualizada.', 'sucesso')
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível atualizar a observação.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <CartaoConexao titulo="Observação do CPE">
      <div className="conexao-campo">
        <textarea
          ref={caixa}
          className="conexao-input conexao-textarea"
          value={obs}
          // Uma linha só: Enter não quebra e texto colado com quebra vira espaço; a caixa só dobra pela largura.
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          onChange={(e) => setObs(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
          enterKeyHint="done"
          placeholder="Sem observação"
          rows={1}
        />
      </div>
      <button aria-busy={salvando}
        className="botao botao-secundario botao-pequeno botao-largo"
        onClick={salvar}
        disabled={salvando}
      >
        <LuSave size={16} /> {salvando ? 'Salvando…' : 'Salvar observação'}
      </button>
    </CartaoConexao>
  )
}
