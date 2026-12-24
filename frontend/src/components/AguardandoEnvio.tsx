import { LuCamera, LuCheck } from 'react-icons/lu'
import { useAnexosNaFila } from '../hooks/useAnexosNaFila'
import { useEtapasNaFila } from '../hooks/useEtapasNaFila'
import { horaCurta } from '../utils/campoTexto'
import { NOME_ETAPA } from '../utils/filaEtapas'
import { Cartao, Item } from './Campo'

const SALVA = { '--selo-cor': 'var(--funcao-ir)' } as React.CSSProperties
const RECUSADA = { '--selo-cor': 'var(--cor-erro)' } as React.CSSProperties

/** Etapas e fotos feitas sem internet, ainda no aparelho. */
export default function AguardandoEnvio() {
  const etapas = useEtapasNaFila()
  const anexos = useAnexosNaFila()
  if (etapas.length + anexos === 0) return null
  return (
    <Cartao titulo="Aguardando envio">
      <ul className="campo-lista">
        {etapas.map((e) => (
          <Item key={e.id} icone={<LuCheck size={22} aria-hidden="true" />} titulo={NOME_ETAPA[e.etapa]} detalhe={`${e.cliente} · ${horaCurta(e.feitoEm)}${e.recusa ? `\n${e.recusa}` : ''}`}>
            <span className="campo-selo" style={e.recusa ? RECUSADA : SALVA}>{e.recusa ? 'Recusada' : 'Salva'}</span>
          </Item>
        ))}
        {anexos > 0 && (
          <Item icone={<LuCamera size={22} aria-hidden="true" />} titulo={anexos === 1 ? '1 anexo' : `${anexos} anexos`}>
            <span className="campo-selo" style={SALVA}>{anexos === 1 ? 'Salvo' : 'Salvos'}</span>
          </Item>
        )}
      </ul>
      <p className="campo-nota">O envio é feito quando a internet voltar. Não feche a sessão antes disso.</p>
    </Cartao>
  )
}
