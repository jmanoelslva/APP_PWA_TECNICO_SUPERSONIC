import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { LuArchiveRestore, LuChevronRight, LuDatabaseBackup, LuDownload, LuHistory, LuKeyRound, LuUpload } from 'react-icons/lu'
import {
  ApiError,
  conferirBackup,
  definirSenhaBackup,
  descartarBackup,
  enviarBackup,
  gerarBackup,
  importarBackup,
  lerBackup,
  linkBaixarBackup,
  servidorRespondendo,
  type BackupGerado,
  type EstadoBackup,
  type ResumoBackup,
} from '../api/client'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoErro from '../components/EstadoErro'
import Skeleton from '../components/Skeleton'
import Spinner from '../components/Spinner'
import { useToast } from '../components/Toast/useToast'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { diasSemBackup, erroNovaSenha, itensDoResumo } from '../utils/backup'
import { CORES } from '../utils/cores'
import { formatarTamanho } from '../utils/firmwares'
import { formatarDataHora } from '../utils/formatacao'
import './Backup.css'

type Janela = 'senha' | 'baixar' | 'anterior' | 'importar'

const mensagem = (ex: unknown, padrao: string) => (ex instanceof ApiError ? ex.message : padrao)
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Backup dos dados do app (só admin): baixar, importar e senha que cifra os arquivos. */
export default function Backup() {
  const { toast } = useToast()
  const [estado, setEstado] = useState<EstadoBackup | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [janela, setJanela] = useState<Janela | null>(null)
  const [envio, setEnvio] = useState<{ nome: string; fracao: number } | null>(null)
  const [reiniciando, setReiniciando] = useState(false)
  const seletor = useRef<HTMLInputElement>(null)
  const cancelar = useRef<AbortController | null>(null)

  const carregar = useCallback(() => {
    setErro(null)
    lerBackup()
      .then(setEstado)
      .catch((ex) => setErro(mensagem(ex, 'Não foi possível carregar a tela de backup.')))
  }, [])

  useEffect(() => {
    carregar()
    return () => cancelar.current?.abort()
  }, [carregar])

  async function enviar(arquivo: File) {
    if (estado && arquivo.size > estado.max_mb * 1024 * 1024) {
      toast(`Arquivo maior que ${estado.max_mb} MB.`, 'erro')
      return
    }
    const controle = new AbortController()
    cancelar.current = controle
    setEnvio({ nome: arquivo.name, fracao: 0 })
    try {
      await enviarBackup(arquivo, (fracao) => setEnvio({ nome: arquivo.name, fracao }), controle.signal)
      setJanela('importar')
    } catch (ex) {
      if (!controle.signal.aborted) toast(mensagem(ex, 'Não foi possível enviar o arquivo.'), 'erro')
    } finally {
      setEnvio(null)
    }
  }

  async function aguardarReinicio(reinicia: boolean) {
    setJanela(null)
    if (!reinicia) {
      toast('Backup importado. Reinicie o serviço no servidor para aplicar a configuração.', 'info')
      carregar()
      return
    }
    setReiniciando(true)
    await espera(4000)
    for (let i = 0; i < 40; i++) {
      if (await servidorRespondendo()) {
        window.location.reload()
        return
      }
      await espera(2000)
    }
    setReiniciando(false)
    setErro('Backup importado, mas o servidor não voltou. Verificar o serviço supersonic-tecnico-api.')
  }

  const cabecalho = <CabecalhoTela icone={LuDatabaseBackup} cor={CORES.ferramentas} titulo="Backup" />

  if (reiniciando) {
    return (
      <div className="backup-tela tela-entrada">
        {cabecalho}
        <div className="backup-cartao backup-reinicio" role="status">
          <Spinner />
          <strong>Backup importado</strong>
          <p>O servidor está reiniciando. A tela volta sozinha em alguns segundos.</p>
        </div>
      </div>
    )
  }

  const dias = estado ? diasSemBackup(estado.diario?.quando) : null
  return (
    <div className="backup-tela tela-entrada">
      {cabecalho}
      {erro ? (
        <EstadoErro mensagem={erro} onTentarDeNovo={carregar} />
      ) : !estado ? (
        <div aria-busy="true">
          <Skeleton height={300} />
        </div>
      ) : (
        <>
          <section className="backup-cartao">
            <h2>Cópia diária no MEGA</h2>
            <p className="backup-valor" data-alerta={dias === null || dias > 1}>
              {estado.diario ? formatarDataHora(estado.diario.quando) : 'Nenhum envio registrado'}
              {estado.diario && <span>{formatarTamanho(estado.diario.tamanho)}</span>}
            </p>
            {dias !== null && dias > 1 && <p className="backup-nota">Sem envio há {dias} dias. Verificar o registro no servidor.</p>}
            <p className="backup-nota">Enviada pelo servidor todo dia às 5h40. Os firmwares têm cópia separada.</p>
            {!estado.senha_definida && <p className="backup-nota backup-alerta">Sem senha de backup, a cópia segue sem cifra.</p>}
          </section>

          <section className="backup-cartao">
            <h2>Baixar backup</h2>
            <p className="backup-nota">Banco de campo, fotos, permissões, projeto da rede, auditoria e configurações, num arquivo cifrado.</p>
            {estado.senha_definida ? (
              <button type="button" className="botao botao-primario botao-largo" onClick={() => setJanela('baixar')}>
                <LuDownload size={20} aria-hidden="true" />
                Baixar backup agora
              </button>
            ) : (
              <>
                <p className="backup-nota">Para baixar, defina antes a senha de backup.</p>
                <button type="button" className="botao botao-primario botao-largo" onClick={() => setJanela('senha')}>
                  <LuKeyRound size={20} aria-hidden="true" />
                  Definir senha de backup
                </button>
              </>
            )}
            {estado.download && (
              <p className="backup-nota">
                Último download em {formatarDataHora(estado.download.quando)}, por {estado.download.usuario}.
              </p>
            )}
          </section>

          <section className="backup-cartao">
            <h2>Importar backup</h2>
            <p className="backup-nota">Troca os dados do app pelos do arquivo. Antes, o app guarda uma cópia do estado atual.</p>
            {envio ? (
              <div className="backup-envio">
                <div className="backup-envio-topo">
                  <span>{envio.nome}</span>
                  <strong>{Math.round(envio.fracao * 100)}%</strong>
                </div>
                <div
                  className="backup-envio-barra"
                  role="progressbar"
                  aria-label="Envio do backup"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(envio.fracao * 100)}
                >
                  <span style={{ transform: `scaleX(${envio.fracao})` }} />
                </div>
                <button type="button" className="botao botao-secundario botao-largo" onClick={() => cancelar.current?.abort()}>
                  Cancelar envio
                </button>
              </div>
            ) : (
              <button type="button" className="botao botao-secundario botao-largo" onClick={() => seletor.current?.click()}>
                <LuUpload size={20} aria-hidden="true" />
                Escolher arquivo
              </button>
            )}
            {/* Sem accept: o Android não reconhece .bkp e deixaria o arquivo desabilitado. */}
            <input
              ref={seletor}
              type="file"
              hidden
              aria-label="Arquivo de backup"
              onChange={(e) => {
                const arquivo = e.target.files?.[0]
                e.target.value = ''
                if (arquivo) void enviar(arquivo)
              }}
            />
            {estado.importacao && (
              <p className="backup-nota">
                Última importação em {formatarDataHora(estado.importacao.quando)}, por {estado.importacao.usuario}: backup de{' '}
                {formatarDataHora(estado.importacao.criado_em)}.
              </p>
            )}
          </section>

          {(estado.senha_definida || estado.copia_anterior !== null) && (
            <ul className="backup-cartao backup-lista">
              {estado.copia_anterior !== null && (
                <Linha
                  Icone={LuHistory}
                  nome="Cópia de antes da importação"
                  descricao={`${formatarTamanho(estado.copia_anterior)}. Importe para voltar ao estado anterior.`}
                  onAbrir={() => setJanela('anterior')}
                />
              )}
              {estado.senha_definida && (
                <Linha
                  Icone={LuKeyRound}
                  nome="Alterar senha de backup"
                  descricao="Vale para os próximos arquivos"
                  onAbrir={() => setJanela('senha')}
                />
              )}
            </ul>
          )}
        </>
      )}

      {janela === 'senha' && estado && (
        <FolhaSenha
          estado={estado}
          onFechar={() => setJanela(null)}
          onSalva={() => {
            setJanela(null)
            toast('Senha de backup salva.', 'info')
            carregar()
          }}
        />
      )}
      {(janela === 'baixar' || janela === 'anterior') && (
        <FolhaBaixar
          anterior={janela === 'anterior'}
          onFechar={() => {
            setJanela(null)
            carregar()
          }}
        />
      )}
      {janela === 'importar' && (
        <FolhaImportar
          onFechar={() => {
            setJanela(null)
            descartarBackup().catch(() => undefined)
          }}
          onImportado={(r) => void aguardarReinicio(r)}
        />
      )}
    </div>
  )
}

function Linha({ Icone, nome, descricao, onAbrir }: { Icone: typeof LuHistory; nome: string; descricao: string; onAbrir: () => void }) {
  return (
    <li>
      <button type="button" className="backup-linha" onClick={onAbrir}>
        <Icone size={22} aria-hidden="true" />
        <span>
          <strong>{nome}</strong>
          <small>{descricao}</small>
        </span>
        <LuChevronRight size={20} aria-hidden="true" />
      </button>
    </li>
  )
}

function Folha({ titulo, ocupado, onFechar, onEnviar, children }: {
  titulo: string
  ocupado: boolean
  onFechar: () => void
  onEnviar: () => void
  children: ReactNode
}) {
  // Com a operação em andamento, tocar fora não fecha.
  const fechar = () => {
    if (!ocupado) onFechar()
  }
  useFecharComVoltar(true, onFechar)
  return (
    <div className="backup-folha-fundo folha-fundo" onClick={fechar}>
      <form
        className="backup-folha folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-folha-titulo"
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (!ocupado) onEnviar()
        }}
      >
        <h2 id="backup-folha-titulo">{titulo}</h2>
        {children}
      </form>
    </div>
  )
}

function CampoSenha({ id, rotulo, ajuda, valor, onMudar, atual }: {
  id: string
  rotulo: string
  ajuda?: string
  valor: string
  onMudar: (v: string) => void
  /** Senha do Controllr: o navegador pode preencher. */
  atual?: boolean
}) {
  return (
    <div className="backup-campo">
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        name={id}
        className="campo"
        type="password"
        autoComplete={atual ? 'current-password' : 'new-password'}
        aria-describedby={ajuda ? `${id}-ajuda` : undefined}
        value={valor}
        onChange={(e) => onMudar(e.target.value)}
      />
      {ajuda && (
        <small id={`${id}-ajuda`}>{ajuda}</small>
      )}
    </div>
  )
}

function Acoes({ ocupado, rotulo, rotuloOcupado, perigo, onFechar }: {
  ocupado: boolean
  rotulo: string
  rotuloOcupado: string
  perigo?: boolean
  onFechar: () => void
}) {
  return (
    <div className="backup-folha-acoes">
      <button type="button" className="botao botao-secundario" disabled={ocupado} onClick={onFechar}>
        Cancelar
      </button>
      <button type="submit" className={`botao ${perigo ? 'botao-perigo' : 'botao-primario'}`} disabled={ocupado} aria-busy={ocupado}>
        {ocupado ? rotuloOcupado : rotulo}
      </button>
    </div>
  )
}

const Erro = ({ texto }: { texto: string | null }) =>
  texto ? (
    <p className="backup-folha-erro" role="alert">
      {texto}
    </p>
  ) : null

/** Executa uma ação da folha guardando o erro ao lado dos campos. */
function useAcao() {
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function executar(acao: () => Promise<void>) {
    setOcupado(true)
    setErro(null)
    try {
      await acao()
    } catch (ex) {
      setErro(mensagem(ex, 'Falha de conexão. Tente novamente.'))
    } finally {
      setOcupado(false)
    }
  }
  return { ocupado, erro, setErro, executar }
}

function FolhaSenha({ estado, onFechar, onSalva }: { estado: EstadoBackup; onFechar: () => void; onSalva: () => void }) {
  const [senha, setSenha] = useState('')
  const [repetida, setRepetida] = useState('')
  const [usuario, setUsuario] = useState('')
  const { ocupado, erro, setErro, executar } = useAcao()

  function salvar() {
    const problema = erroNovaSenha(senha, repetida, usuario, estado.senha_minima)
    if (problema) return setErro(problema)
    void executar(async () => {
      await definirSenhaBackup(senha, usuario)
      onSalva()
    })
  }

  return (
    <Folha titulo={estado.senha_definida ? 'Alterar senha de backup' : 'Definir senha de backup'} ocupado={ocupado} onFechar={onFechar} onEnviar={salvar}>
      <p className="backup-folha-sub">
        Guarde esta senha fora do servidor. Sem ela, nenhum backup pode ser aberto.
        {estado.senha_definida && ' Os arquivos já gerados continuam com a senha antiga.'}
      </p>
      <CampoSenha id="backup-nova" rotulo="Senha de backup" ajuda={`Pelo menos ${estado.senha_minima} caracteres`} valor={senha} onMudar={setSenha} />
      <CampoSenha id="backup-repetida" rotulo="Repita a senha de backup" valor={repetida} onMudar={setRepetida} />
      <CampoSenha id="backup-usuario" rotulo="Sua senha do Controllr" valor={usuario} onMudar={setUsuario} atual />
      <Erro texto={erro} />
      <Acoes ocupado={ocupado} rotulo="Salvar senha" rotuloOcupado="Salvando…" onFechar={onFechar} />
    </Folha>
  )
}

function FolhaBaixar({ anterior, onFechar }: { anterior: boolean; onFechar: () => void }) {
  const [usuario, setUsuario] = useState('')
  const [pronto, setPronto] = useState<BackupGerado | null>(null)
  const { ocupado, erro, setErro, executar } = useAcao()

  function gerar() {
    if (!usuario) return setErro('Informe a sua senha do Controllr.')
    void executar(async () => setPronto(await gerarBackup(usuario, anterior)))
  }

  return (
    <Folha titulo={anterior ? 'Cópia de antes da importação' : 'Baixar backup'} ocupado={ocupado} onFechar={onFechar} onEnviar={gerar}>
      {pronto ? (
        <>
          <p className="backup-arquivo">
            <strong>{pronto.nome}</strong>
            <span>{formatarTamanho(pronto.tamanho)}</span>
          </p>
          <p className="backup-folha-sub">Para abrir o arquivo é preciso a senha de backup. O link vale por 10 minutos.</p>
          <a className="botao botao-primario botao-largo" href={linkBaixarBackup(pronto.token)} download={pronto.nome}>
            <LuDownload size={20} aria-hidden="true" />
            Salvar no aparelho
          </a>
          <button type="button" className="botao botao-fantasma botao-largo" onClick={onFechar}>
            Fechar
          </button>
        </>
      ) : (
        <>
          <p className="backup-folha-sub">O arquivo sai cifrado com a senha de backup.</p>
          <CampoSenha id="backup-usuario" rotulo="Sua senha do Controllr" valor={usuario} onMudar={setUsuario} atual />
          <Erro texto={erro} />
          <Acoes ocupado={ocupado} rotulo="Gerar arquivo" rotuloOcupado="Gerando…" onFechar={onFechar} />
        </>
      )}
    </Folha>
  )
}

function FolhaImportar({ onFechar, onImportado }: { onFechar: () => void; onImportado: (reiniciando: boolean) => void }) {
  const [senha, setSenha] = useState('')
  const [usuario, setUsuario] = useState('')
  const [resumo, setResumo] = useState<ResumoBackup | null>(null)
  const { ocupado, erro, setErro, executar } = useAcao()

  function avancar() {
    if (!resumo) {
      if (!senha) return setErro('Informe a senha de backup.')
      return void executar(async () => setResumo(await conferirBackup(senha)))
    }
    if (!usuario) return setErro('Informe a sua senha do Controllr.')
    void executar(async () => onImportado((await importarBackup(usuario)).reiniciando))
  }

  return (
    <Folha titulo={resumo ? 'Importar este backup?' : 'Conferir backup'} ocupado={ocupado} onFechar={onFechar} onEnviar={avancar}>
      {resumo ? (
        <>
          <dl className="backup-resumo">
            {itensDoResumo(resumo).map(({ rotulo, valor }) => (
              <div key={rotulo}>
                <dt>{rotulo}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
          <p className="backup-folha-sub">
            <LuArchiveRestore size={18} aria-hidden="true" />
            Os dados atuais serão trocados pelos deste arquivo e o app ficará alguns segundos fora do ar.
          </p>
          <CampoSenha key="usuario" id="backup-usuario" rotulo="Sua senha do Controllr" valor={usuario} onMudar={setUsuario} atual />
        </>
      ) : (
        <>
          <p className="backup-folha-sub">Nada muda até você confirmar na próxima etapa.</p>
          <CampoSenha
            key="senha"
            id="backup-senha"
            rotulo="Senha de backup"
            ajuda="A que estava definida quando o arquivo foi gerado"
            valor={senha}
            onMudar={setSenha}
          />
        </>
      )}
      <Erro texto={erro} />
      <Acoes
        ocupado={ocupado}
        rotulo={resumo ? 'Importar' : 'Conferir'}
        rotuloOcupado={resumo ? 'Importando…' : 'Conferindo…'}
        perigo={resumo !== null}
        onFechar={onFechar}
      />
    </Folha>
  )
}
