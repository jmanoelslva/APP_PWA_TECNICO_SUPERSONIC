import { useEffect, useState, type ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { LuBellRing, LuDownload, LuLogOut, LuMapPin, LuMoon, LuSun, LuSunMedium, LuSunMoon, LuType } from 'react-icons/lu'
import { useTema } from '../hooks/useTema'
import type { EscolhaTema } from '../utils/tema'
import { iniciais } from '../utils/formatacao'
import type { useAvisos } from '../hooks/useAvisos'
import './FolhaConfiguracoes.css'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { estadoLocalizacao, pedirLocalizacao, type EstadoLocalizacao } from '../utils/localizacaoAuditoria'

const DICA_LOCALIZACAO: Record<EstadoLocalizacao, string> = {
  permitida: 'Registrada nas ações de campo · desliga só nas permissões do navegador',
  perguntar: 'Registrada nas ações de campo (OS, conexão, ONU, CTO, endereço)',
  negada: 'Bloqueada · libere no cadeado da barra de endereço › Permissões › Localização',
  'sem-suporte': 'Este aparelho não informa a localização',
}

/** Interruptor da localização, como o de avisos: ligar pede a permissão; desligar só pelo navegador. */
function InterruptorLocalizacao({ aberta }: { aberta: boolean }) {
  const [estado, setEstado] = useState<EstadoLocalizacao | null>(null)
  const [pedindo, setPedindo] = useState(false)
  useEffect(() => {
    if (aberta) void estadoLocalizacao().then(setEstado)
  }, [aberta])
  if (!estado) return null
  return (
    <Interruptor
      icone={<LuMapPin size={20} />}
      titulo="Localização"
      dica={DICA_LOCALIZACAO[estado]}
      dicaAlerta={estado === 'negada'}
      ligado={estado === 'permitida'}
      desabilitado={pedindo || estado === 'sem-suporte'}
      onAlternar={() => {
        if (estado !== 'perguntar') return
        setPedindo(true)
        void pedirLocalizacao()
          .then(setEstado)
          .finally(() => setPedindo(false))
      }}
    />
  )
}

function Interruptor({
  icone,
  titulo,
  dica,
  dicaAlerta,
  ligado,
  desabilitado,
  onAlternar,
}: {
  icone: ReactNode
  titulo: string
  dica?: string | null
  dicaAlerta?: boolean
  ligado: boolean
  desabilitado?: boolean
  onAlternar: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      className="folha-config-linha"
      disabled={desabilitado}
      onClick={onAlternar}
    >
      <span className="folha-config-icone">{icone}</span>
      <span className="folha-config-texto">
        {titulo}
        {dica && <small className={dicaAlerta ? 'folha-config-dica-alerta' : undefined}>{dica}</small>}
      </span>
      <span className="interruptor folha-config-interruptor" data-ligado={ligado} aria-hidden="true" />
    </button>
  )
}

const OPCOES_TEMA: { valor: EscolhaTema; rotulo: string; Icone: IconType }[] = [
  { valor: 'light', rotulo: 'Claro', Icone: LuSun },
  { valor: 'dark', rotulo: 'Escuro', Icone: LuMoon },
  { valor: 'auto', rotulo: 'Automático', Icone: LuSunMoon },
]

/** Configurações (pelo avatar): aparência, avisos, instalar, sair e versão. */
export default function FolhaConfiguracoes({
  aberto,
  usuario,
  nome,
  avisos,
  dicaAvisos,
  podeInstalar,
  onInstalar,
  onSair,
  onFechar,
}: {
  aberto: boolean
  usuario: string | undefined
  /** Nome no Controllr: as iniciais do avatar saem dele, como no Início. */
  nome?: string | null
  avisos: ReturnType<typeof useAvisos>
  dicaAvisos: string | null
  podeInstalar: boolean
  onInstalar: () => void
  onSair: () => void
  onFechar: () => void
}) {
  const { escolha, escolherTema, sol, alternarSol, grande, alternarTextoGrande } = useTema()
  // "Voltar" do celular fecha a janela.
  useFecharComVoltar(aberto, onFechar)
  if (!aberto) return null
  const avisosLigados = avisos.estado === 'ligado'
  const mostrarAvisos = avisos.estado !== 'indisponivel' && avisos.estado !== 'carregando'

  return (
    <div className="folha-config-fundo folha-fundo" onClick={onFechar}>
      <div
        className="folha-config folha"
        role="dialog"
        aria-modal="true"
        aria-label="Configurações"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="folha-config-perfil">
          <span className="folha-config-avatar" aria-hidden="true">
            {iniciais(nome?.trim() || usuario)}
          </span>
          <div>
            <h2>Configurações</h2>
            {usuario && <p className="folha-config-usuario">Conectado como {usuario}</p>}
          </div>
        </div>

        <h3 id="folha-config-tema">Aparência</h3>
        {/* Automático segue o tema do celular (claro de dia, escuro à noite). */}
        <div className="folha-config-segmentos" role="radiogroup" aria-labelledby="folha-config-tema">
          {OPCOES_TEMA.map((opcao) => (
            <button
              key={opcao.valor}
              type="button"
              role="radio"
              aria-checked={escolha === opcao.valor}
              className="folha-config-segmento"
              onClick={() => escolherTema(opcao.valor)}
            >
              <opcao.Icone size={20} aria-hidden="true" />
              {opcao.rotulo}
            </button>
          ))}
        </div>
        <div className="folha-config-grupo">
          <Interruptor
            icone={<LuSunMedium size={20} />}
            titulo="Modo sol"
            dica="Alto contraste para tela no sol"
            ligado={sol}
            onAlternar={alternarSol}
          />
          <Interruptor
            icone={<LuType size={20} />}
            titulo="Texto grande"
            dica="Amplia todo o app"
            ligado={grande}
            onAlternar={alternarTextoGrande}
          />
        </div>

        {mostrarAvisos && (
          <>
            <h3>Avisos</h3>
            <div className="folha-config-grupo">
              <Interruptor
                icone={<LuBellRing size={20} />}
                titulo="Avisos de OS nova"
                dica={dicaAvisos}
                ligado={avisosLigados}
                desabilitado={avisos.ocupado || avisos.estado === 'instalar' || avisos.estado === 'sem-suporte'}
                onAlternar={() => {
                  if (avisos.estado === 'bloqueado') return
                  void (avisosLigados ? avisos.desligar() : avisos.ligar())
                }}
              />
            </div>
          </>
        )}

        <h3>Permissões</h3>
        <div className="folha-config-grupo">
          <InterruptorLocalizacao aberta={aberto} />
        </div>

        {podeInstalar && (
          <div className="folha-config-grupo folha-config-acoes">
            <button type="button" className="folha-config-linha" onClick={onInstalar}>
              <span className="folha-config-icone">
                <LuDownload size={20} />
              </span>
              <span className="folha-config-texto">Instalar app na tela inicial</span>
            </button>
          </div>
        )}

        <div className="folha-config-grupo folha-config-acoes">
          <button type="button" className="folha-config-linha folha-config-sair" onClick={onSair}>
            <span className="folha-config-icone">
              <LuLogOut size={20} />
            </span>
            <span className="folha-config-texto">Sair da conta</span>
          </button>
        </div>

        <p className="folha-config-versao">App Técnico SUPERSONIC · v{__APP_VERSION__}</p>
      </div>
    </div>
  )
}
