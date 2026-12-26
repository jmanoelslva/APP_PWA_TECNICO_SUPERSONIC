import { useCallback, useEffect, useRef, useState } from 'react'
import { LuArchiveRestore, LuCloud, LuDatabaseBackup, LuDownload, LuHistory, LuKeyRound, LuPlus, LuServer, LuUpload } from 'react-icons/lu'
import {
  conferirBackup,
  definirSenhaBackup,
  descartarBackup,
  enviarBackup,
  gerarBackup,
  importarBackup,
  fazerBackupAgora,
  lerBackup,
  linkBaixarBackup,
  servidorRespondendo,
  type BackupGerado,
  type EstadoBackup,
  type ResumoBackup,
} from '../api/client'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoErro from '../components/EstadoErro'
import { Acoes, CampoSenha, Erro, Folha, Linha } from '../components/PartesBackup'
import Skeleton from '../components/Skeleton'
import Spinner from '../components/Spinner'
import { useToast } from '../components/Toast/useToast'
import { mensagemErro as mensagem, useAcao } from '../hooks/useAcaoBackup'
import { erroNovaSenha, itensDoResumo, nomeDestino, resumoEnvio, situacaoDestino } from '../utils/backup'
import { CORES } from '../utils/cores'
import { formatarTamanho } from '../utils/firmwares'
import { formatarDataHora } from '../utils/formatacao'
import { FolhaConectar, FolhaDestino } from './BackupDestinos'
import './Backup.css'

type Janela = 'senha' | 'baixar' | 'anterior' | 'importar' | 'novo'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Backup dos dados do app (só admin): baixar, importar e senha que cifra os arquivos. */
export default function Backup() {
  const { toast } = useToast()
  const [estado, setEstado] = useState<EstadoBackup | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [janela, setJanela] = useState<Janela | null>(null)
  const [envio, setEnvio] = useState<{ nome: string; fracao: number } | null>(null)
  const [reiniciando, setReiniciando] = useState(false)
  const [destino, setDestino] = useState<string | null>(null)
  const [pedindo, setPedindo] = useState(false)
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

  const servico = estado && !('falha' in estado.envio) ? estado.envio : null
  const fazendo = !!servico && (servico.pedido || servico.andamento)
  useEffect(() => {
    if (!fazendo) return
    const relogio = setInterval(() => void lerBackup().then(setEstado).catch(() => undefined), 4000)
    return () => clearInterval(relogio)
  }, [fazendo])

  async function fazerAgora() {
    setPedindo(true)
    try {
      await fazerBackupAgora()
      setEstado(await lerBackup())
    } catch (ex) {
      toast(mensagem(ex, 'Não foi possível iniciar o backup.'), 'erro')
    } finally {
      setPedindo(false)
    }
  }

  function concluirDestino(texto: string) {
    setDestino(null)
    setJanela(null)
    toast(texto, 'sucesso')
    carregar()
  }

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

  const resumo = servico && resumoEnvio(servico)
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
            <h2>Backup diário</h2>
            {'falha' in estado.envio ? (
              <p className="backup-nota backup-alerta">{estado.envio.falha}</p>
            ) : (
              <>
                <p className="backup-valor">
                  {estado.envio.destinos.servidor?.quando ? formatarDataHora(estado.envio.destinos.servidor.quando) : 'Nenhum backup ainda'}
                  {estado.envio.bytes && <span>{formatarTamanho(estado.envio.bytes)}</span>}
                </p>
                {resumo && <p className={`backup-nota${resumo.alerta ? ' backup-alerta' : ''}`}>{resumo.texto}</p>}
                {estado.diario && Object.keys(estado.envio.contas).length === 0 && (
                  <p className="backup-nota">
                    Até conectar um destino, continua o envio anterior ao MEGA. Último: {formatarDataHora(estado.diario.quando)}.
                  </p>
                )}
                {estado.senha_definida && (
                  <button
                    type="button"
                    className="botao botao-primario botao-largo"
                    disabled={pedindo || fazendo}
                    aria-busy={pedindo || fazendo}
                    onClick={() => void fazerAgora()}
                  >
                    <LuDatabaseBackup size={20} aria-hidden="true" />
                    {pedindo || fazendo ? 'Fazendo backup…' : 'Fazer backup agora'}
                  </button>
                )}
              </>
            )}
          </section>

          {servico && (
            <ul className="backup-cartao backup-lista" aria-label="Onde o backup fica">
              {['servidor', ...Object.keys(servico.contas)].map((d) => {
                const { texto, alerta } = situacaoDestino(servico, d)
                return (
                  <Linha
                    key={d}
                    Icone={d === 'servidor' || d.startsWith('ftp') ? LuServer : LuCloud}
                    nome={nomeDestino(d)}
                    descricao={texto}
                    alerta={alerta}
                    onAbrir={() => setDestino(d)}
                  />
                )
              })}
              <Linha Icone={LuPlus} nome="Adicionar destino" descricao="MEGA, Google Drive ou servidor FTP" onAbrir={() => setJanela('novo')} />
            </ul>
          )}

          <section className="backup-cartao">
            <h2>Baixar backup</h2>
            <p className="backup-nota">Banco de campo, fotos, permissões, projeto da rede, auditoria e configurações, num arquivo cifrado.</p>
            {estado.senha_definida ? (
              <button type="button" className="botao botao-secundario botao-largo" onClick={() => setJanela('baixar')}>
                <LuDownload size={20} aria-hidden="true" />
                Baixar backup agora
              </button>
            ) : (
              <>
                <p className="backup-nota">Para baixar e para o backup diário, defina antes a senha de backup.</p>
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

      {servico && destino && (
        <FolhaDestino key={destino} destino={destino} estado={servico} onFechar={() => setDestino(null)} onPronto={concluirDestino} />
      )}
      {janela === 'novo' && <FolhaConectar onFechar={() => setJanela(null)} onPronto={concluirDestino} />}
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
