import { useState } from 'react'
import { LuSend } from 'react-icons/lu'
import { pedirApoio, tecnicosParaApoio, type TecnicoApoio } from '../../api/campo'
import { Folha, Item, LinhaMarcavel, Opcoes, textoDoErro } from '../../components/Campo'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { horaCurta } from '../../utils/campoTexto'

const MOTIVOS = ['Fusão', 'Escada', 'OTDR', 'Material', 'Segurança', 'Outro'] as const
type Motivo = (typeof MOTIVOS)[number]

const PRECISO: Record<Motivo, string> = {
  Fusão: 'Preciso de fusão',
  Escada: 'Preciso de escada',
  OTDR: 'Preciso do OTDR',
  Material: 'Preciso de material',
  Segurança: 'Preciso de apoio por segurança',
  Outro: 'Preciso de apoio',
}

const mensagemDe = (motivo: Motivo, local: string) => `${PRECISO[motivo]}${local ? ` em ${local}` : ''}.`

function situacao(t: TecnicoApoio): string {
  if (!t.avisos) return 'Avisos desligados no celular'
  if (t.atendendo_desde) return `Em atendimento desde ${horaCurta(t.atendendo_desde)}`
  return t.proxima ? `Livre · próxima OS às ${horaCurta(t.proxima)}` : 'Livre'
}

/** Aviso no celular de quem pode ajudar, com o cliente, a CTO e a localização. */
export default function PedirApoio({ ticketPk, osPk, local, onFechar }: { ticketPk: number; osPk: number; local: string; onFechar: () => void }) {
  const { toast } = useToast()
  const { dados, erro } = useConsulta('', tecnicosParaApoio, 'Não foi possível listar os técnicos.')
  const [motivo, setMotivo] = useState<Motivo>('Fusão')
  const [mensagem, setMensagem] = useState(() => mensagemDe('Fusão', local))
  const [para, setPara] = useState<string[]>([])
  const [escritorio, setEscritorio] = useState(false)
  const [enviando, setEnviando] = useState(false)

  function escolher(novo: Motivo) {
    // Só troca o texto que o técnico não mudou.
    if (mensagem === mensagemDe(motivo, local)) setMensagem(mensagemDe(novo, local))
    setMotivo(novo)
  }

  async function enviar() {
    setEnviando(true)
    try {
      const { enviados } = await pedirApoio({ para, escritorio, motivo, mensagem: mensagem.trim(), ticket_pk: ticketPk, op_os_pk: osPk })
      toast(`Pedido enviado para ${enviados} ${enviados === 1 ? 'pessoa' : 'pessoas'}.`, 'sucesso')
      onFechar()
    } catch (ex) {
      toast(textoDoErro(ex, 'Pedido não enviado. Verificar a internet.'))
      setEnviando(false)
    }
  }

  return (
    <Folha titulo="Pedir apoio" travada={mensagem !== mensagemDe(motivo, local)} onFechar={onFechar}>
      <Opcoes rotulo="Motivo do apoio" opcoes={MOTIVOS} valor={motivo} onEscolher={escolher} />
      <div>
        <span className="campo-rotulo">Enviar para</span>
        {!dados && !erro && <Skeleton height={112} />}
        {erro && <p className="campo-texto">{erro}</p>}
        {dados && (
          <ul className="campo-lista">
            {dados.results.map((t) => {
              const marcado = para.includes(t.usuario)
              return (
                <LinhaMarcavel
                  key={t.usuario}
                  marcado={marcado}
                  titulo={t.nome}
                  detalhe={situacao(t)}
                  desabilitada={!t.avisos}
                  onAlternar={() => setPara(marcado ? para.filter((p) => p !== t.usuario) : [...para, t.usuario])}
                />
              )
            })}
            {dados.escritorio && (
              <LinhaMarcavel marcado={escritorio} titulo="Escritório" detalhe="Todos do suporte" onAlternar={() => setEscritorio(!escritorio)} />
            )}
            {dados.results.length === 0 && !dados.escritorio && <Item titulo="Ninguém com avisos ligados" />}
          </ul>
        )}
      </div>
      <label>
        <span className="campo-rotulo">Mensagem</span>
        <textarea className="campo campo-area" rows={3} maxLength={500} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
      </label>
      <p className="campo-nota">Vão junto o cliente, a CTO e a localização.</p>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button
          type="button"
          className="botao botao-primario"
          disabled={enviando || !mensagem.trim() || (para.length === 0 && !escritorio)}
          aria-busy={enviando}
          onClick={() => void enviar()}
        >
          <LuSend size={18} /> {enviando ? 'Enviando…' : 'Enviar'}
        </button>
      </div>
    </Folha>
  )
}
