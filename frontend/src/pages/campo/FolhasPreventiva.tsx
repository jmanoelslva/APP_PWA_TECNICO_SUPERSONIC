import { useState } from 'react'
import { agendarPreventiva, cancelarPreventiva, concluirPreventiva, tecnicosPreventiva, type PreventivaDto, type PreventivaSugerida } from '../../api/campo'
import { Folha, textoDoErro } from '../../components/Campo'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { hojeServidor as hoje } from '../../utils/campoTexto'

export function FolhaAgendar({ sugerida, onFechar, onAgendada }: { sugerida: PreventivaSugerida; onFechar: () => void; onAgendada: () => void }) {
  const { toast } = useToast()
  const { dados: tecnicos, erro } = useConsulta('', () => tecnicosPreventiva().then((r) => r.results), 'Não foi possível listar os técnicos.')
  const [tecnico, setTecnico] = useState('')
  const [data, setData] = useState(hoje)
  const [gravando, setGravando] = useState(false)

  async function gravar() {
    setGravando(true)
    try {
      await agendarPreventiva({ alvo: sugerida.alvo, nome: sugerida.nome, motivo: sugerida.grupo, detalhe: sugerida.detalhe, tecnico, data })
      onAgendada()
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível agendar.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo="Agendar preventiva" onFechar={onFechar}>
      <p className="campo-texto">{sugerida.nome}. {sugerida.grupo}: {sugerida.detalhe}.</p>
      <label>
        <span className="campo-rotulo">Técnico</span>
        <select className="campo" value={tecnico} onChange={(e) => setTecnico(e.target.value)}>
          <option value="">{erro ?? 'Escolher'}</option>
          {tecnicos?.map((t) => (
            <option key={t.usuario} value={t.usuario}>{t.nome}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="campo-rotulo">Data</span>
        <input className="campo" type="date" min={hoje()} value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <p className="campo-nota">O técnico recebe um aviso no celular. A preventiva fica no app e não abre OS no Controllr.</p>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button type="button" className="botao botao-primario" disabled={!tecnico || !data || gravando} aria-busy={gravando} onClick={() => void gravar()}>
          Agendar
        </button>
      </div>
    </Folha>
  )
}

export function FolhaConcluir({
  preventiva,
  podeCancelar,
  onFechar,
  onPronto,
}: {
  preventiva: PreventivaDto
  podeCancelar: boolean
  onFechar: () => void
  onPronto: (texto: string) => void
}) {
  const { toast } = useToast()
  const [resultado, setResultado] = useState('')
  const [gravando, setGravando] = useState(false)

  async function agir(acao: () => Promise<unknown>, pronto: string) {
    setGravando(true)
    try {
      await acao()
      onPronto(pronto)
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível gravar.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo="Concluir preventiva" travada={!!resultado.trim()} onFechar={onFechar}>
      <p className="campo-texto">{preventiva.nome}. {preventiva.motivo}.</p>
      <label>
        <span className="campo-rotulo">O que foi feito</span>
        <textarea className="campo campo-area" maxLength={300} rows={3} value={resultado} onChange={(e) => setResultado(e.target.value)} placeholder="ex.: Conector da entrada refeito, sinal voltou a −21 dBm." />
      </label>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Voltar</button>
        <button
          type="button"
          className="botao botao-primario"
          disabled={resultado.trim().length < 3 || gravando}
          aria-busy={gravando}
          onClick={() => void agir(() => concluirPreventiva(preventiva.id, resultado.trim()), 'Preventiva concluída.')}
        >
          Concluir
        </button>
      </div>
      {podeCancelar && (
        <button type="button" className="botao botao-perigo" disabled={gravando} onClick={() => void agir(() => cancelarPreventiva(preventiva.id), 'Agendamento cancelado.')}>
          Cancelar agendamento
        </button>
      )}
    </Folha>
  )
}
