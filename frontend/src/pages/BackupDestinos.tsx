import { useEffect, useState, type HTMLAttributes } from 'react'
import { LuPlug, LuRefreshCw, LuUnplug } from 'react-icons/lu'
import {
  ApiError,
  ajustarDestino,
  concluirDrive,
  conectarDestino,
  desconectarDestino,
  testarDestino,
  type CodigoDrive,
  type ContaDestino,
  type EstadoEnvio,
  type TipoDestino,
} from '../api/client'
import { Opcoes } from '../components/Campo'
import { Acoes, CampoSenha, Erro, Folha, Linha } from '../components/PartesBackup'
import { mensagemErro, useAcao } from '../hooks/useAcaoBackup'
import { horaEnvio, nomeDestino, proximoEnvio } from '../utils/backup'
import { formatarTamanho } from '../utils/firmwares'
import { formatarDataHora } from '../utils/formatacao'

const SEM_SENHA = 'Informe a sua senha do Controllr.'
const TIPOS = ['MEGA', 'Google Drive', 'Servidor FTP'] as const
const TIPO_DE: Record<(typeof TIPOS)[number], TipoDestino> = { MEGA: 'mega', 'Google Drive': 'drive', 'Servidor FTP': 'ftp' }

interface Retorno {
  onFechar: () => void
  onPronto: (mensagem: string) => void
}

/** Situação, horário e conta de um destino. */
export function FolhaDestino({ destino, estado, onFechar, onPronto }: { destino: string; estado: EstadoEnvio } & Retorno) {
  const atual = estado.ajustes[destino]
  const s = estado.destinos[destino] ?? {}
  const aqui = destino === 'servidor'
  const [modo, setModo] = useState<'ver' | 'conectar' | 'desconectar'>('ver')
  const [hora, setHora] = useState(atual.hora)
  const [manter, setManter] = useState(String(atual.manter ?? ''))
  const [usuario, setUsuario] = useState('')
  const [teste, setTeste] = useState<string | null>(null)
  const { ocupado, erro, setErro, executar } = useAcao()
  const mudou = hora !== atual.hora || (!aqui && manter !== String(atual.manter))

  if (modo === 'conectar') return <FolhaConectar destino={destino} onFechar={onFechar} onPronto={onPronto} />

  if (modo === 'desconectar') {
    return (
      <Folha
        titulo={`Desconectar ${nomeDestino(destino)}?`}
        ocupado={ocupado}
        onFechar={onFechar}
        onEnviar={() => {
          if (!usuario) return setErro(SEM_SENHA)
          void executar(async () => {
            await desconectarDestino(destino, usuario)
            onPronto(`${nomeDestino(destino)} desconectado.`)
          })
        }}
      >
        <p className="backup-folha-sub">Este destino deixa de receber cópias. As que já estão lá continuam guardadas.</p>
        <CampoSenha id="backup-usuario" rotulo="Sua senha do Controllr" valor={usuario} onMudar={setUsuario} atual />
        <Erro texto={erro} />
        <Acoes ocupado={ocupado} rotulo="Desconectar" rotuloOcupado="Desconectando…" perigo onFechar={onFechar} />
      </Folha>
    )
  }

  function salvar() {
    const copias = Number(manter)
    if (!aqui && !(Number.isInteger(copias) && copias >= 1 && copias <= 60)) return setErro('Guarde de 1 a 60 cópias.')
    if (!usuario) return setErro(SEM_SENHA)
    void executar(async () => {
      await ajustarDestino(destino, hora, aqui ? undefined : copias, usuario)
      onPronto('Backup diário alterado.')
    })
  }

  function testar() {
    setTeste('Testando…')
    testarDestino(destino)
      .then(({ copias }) => setTeste(`Conexão em ordem. ${copias === 1 ? '1 cópia guardada' : `${copias} cópias guardadas`}.`))
      .catch((ex) => setTeste(mensagemErro(ex, 'Falha de conexão. Tente novamente.')))
  }

  const dados = [
    ...(aqui ? [] : [['Conta', estado.contas[destino] || 'Conectada']]),
    ['Última cópia', s.quando ? formatarDataHora(s.quando) : 'Nenhuma ainda'],
    ['Próxima', proximoEnvio(estado, destino)],
    ...(s.copias ? [['Cópias guardadas', String(s.copias)]] : []),
    ...(s.free !== undefined ? [['Espaço livre', formatarTamanho(s.free)]] : []),
  ]
  return (
    <Folha titulo={nomeDestino(destino)} ocupado={ocupado} onFechar={onFechar} onEnviar={salvar}>
      <dl className="backup-resumo">
        {dados.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dt>{rotulo}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
      <Erro texto={s.erro ?? s.aviso ?? null} />
      {!aqui && (
        <ul className="backup-acoes-lista">
          <Linha Icone={LuPlug} nome="Testar conexão" descricao={teste ?? 'Confere o acesso sem enviar nada'} onAbrir={testar} />
          <Linha Icone={LuRefreshCw} nome="Conectar de novo" descricao="Para trocar a senha ou a conta" onAbrir={() => setModo('conectar')} />
          <Linha Icone={LuUnplug} nome="Desconectar" descricao="As cópias que já estão lá continuam" onAbrir={() => setModo('desconectar')} />
        </ul>
      )}
      <div className={aqui ? undefined : 'backup-dupla'}>
        <div className="backup-campo">
          <label htmlFor="backup-hora">Todo dia às</label>
          <select id="backup-hora" className="campo" value={hora} onChange={(e) => setHora(Number(e.target.value))}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{horaEnvio(h)}</option>
            ))}
          </select>
        </div>
        {!aqui && (
          <Campo id="backup-manter" rotulo="Cópias a guardar" valor={manter} onMudar={setManter} inputMode="numeric" maximo={2} />
        )}
      </div>
      {mudou && <CampoSenha id="backup-usuario" rotulo="Sua senha do Controllr" valor={usuario} onMudar={setUsuario} atual />}
      <Erro texto={erro} />
      <Acoes ocupado={ocupado} desabilitado={!mudou} voltar="Fechar" rotulo="Salvar" rotuloOcupado="Salvando…" onFechar={onFechar} />
    </Folha>
  )
}

function Campo({ id, rotulo, ajuda, valor, onMudar, maximo, tipo = 'text', exemplo, inputMode }: {
  id: string
  rotulo: string
  ajuda?: string
  valor: string
  onMudar: (v: string) => void
  maximo: number
  tipo?: 'text' | 'email'
  exemplo?: string
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode']
}) {
  return (
    <div className="backup-campo">
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        name={id}
        className="campo"
        type={tipo}
        inputMode={inputMode}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={maximo}
        placeholder={exemplo}
        aria-describedby={ajuda ? `${id}-ajuda` : undefined}
        value={valor}
        onChange={(e) => onMudar(e.target.value)}
      />
      {ajuda && <small id={`${id}-ajuda`}>{ajuda}</small>}
    </div>
  )
}

/** Conta nova ou, com `destino`, a mesma de novo. */
export function FolhaConectar({ destino, onFechar, onPronto }: { destino?: string } & Retorno) {
  const [escolhido, setEscolhido] = useState<(typeof TIPOS)[number]>('MEGA')
  const tipo = destino ? (destino.split('-')[0] as TipoDestino) : TIPO_DE[escolhido]
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [cliente, setCliente] = useState('')
  const [segredo, setSegredo] = useState('')
  const [servidor, setServidor] = useState('')
  const [porta, setPorta] = useState('21')
  const [conta, setConta] = useState('')
  const [conexao, setConexao] = useState<'FTPS, cifrada' | 'FTP, sem cifra'>('FTPS, cifrada')
  const [usuario, setUsuario] = useState('')
  const [codigo, setCodigo] = useState<CodigoDrive | null>(null)
  const { ocupado, erro, setErro, executar } = useAcao()

  function montar(): ContaDestino | null {
    if (tipo === 'mega') return email.trim() && senha ? { tipo, destino, email: email.trim(), senha } : null
    if (tipo === 'drive') return cliente.trim() && segredo.trim() ? { tipo, destino, cliente: cliente.trim(), segredo: segredo.trim() } : null
    return servidor.trim() && conta.trim() && senha
      ? { tipo, destino, servidor: servidor.trim(), porta: Number(porta), usuario: conta.trim(), senha, seguro: conexao === 'FTPS, cifrada' }
      : null
  }

  function conectar() {
    const nova = montar()
    if (!nova) return setErro('Preencha todos os campos da conta.')
    if (nova.tipo === 'ftp' && !(Number.isInteger(nova.porta) && nova.porta >= 1 && nova.porta <= 65535)) return setErro('Porta inválida. Use um número de 1 a 65535.')
    if (!usuario) return setErro(SEM_SENHA)
    void executar(async () => {
      const r = await conectarDestino(nova, usuario)
      if ('codigo' in r) setCodigo(r)
      else onPronto(`${nomeDestino(r.destino)} conectado.`)
    })
  }

  if (codigo) {
    return (
      <EsperaDrive
        codigo={codigo}
        onFechar={onFechar}
        onPronto={onPronto}
        onFalha={(texto) => {
          setCodigo(null)
          setErro(texto)
        }}
      />
    )
  }

  return (
    <Folha titulo={destino ? `Conectar ${nomeDestino(destino)} de novo` : 'Adicionar destino'} ocupado={ocupado} onFechar={onFechar} onEnviar={conectar}>
      {!destino && (
        <Opcoes
          rotulo="Tipo"
          opcoes={TIPOS}
          valor={escolhido}
          desabilitado={ocupado}
          onEscolher={(t) => {
            setEscolhido(t)
            setSenha('')
            setErro(null)
          }}
        />
      )}
      {tipo === 'mega' && (
        <>
          <p className="backup-folha-sub">
            Prefira uma conta só para o backup: o servidor passa a alcançar a conta inteira. Conta com verificação em duas etapas não funciona.
          </p>
          <Campo id="backup-email" rotulo="E-mail da conta MEGA" valor={email} onMudar={setEmail} maximo={320} tipo="email" />
          <CampoSenha id="backup-conta-senha" rotulo="Senha da conta MEGA" valor={senha} onMudar={setSenha} />
        </>
      )}
      {tipo === 'drive' && (
        <>
          <p className="backup-folha-sub">O servidor só alcança os arquivos que ele mesmo criar no Drive.</p>
          <details className="backup-passos">
            <summary>Como criar a credencial</summary>
            <ol>
              <li>
                Abra <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">console.cloud.google.com</a>, crie um projeto e ative a API do Google Drive.
              </li>
              <li>Configure a tela de consentimento como Externo e publique o aplicativo. Em modo de teste, a autorização vence em 7 dias.</li>
              <li>Crie um ID do cliente OAuth do tipo “TVs e dispositivos de entrada limitada”.</li>
              <li>Copie o ID e a chave secreta para os campos abaixo.</li>
            </ol>
          </details>
          <Campo id="backup-cliente" rotulo="ID do cliente" valor={cliente} onMudar={setCliente} maximo={320} exemplo="ex.: 000.apps.googleusercontent.com" />
          <CampoSenha id="backup-segredo" rotulo="Chave secreta do cliente" valor={segredo} onMudar={setSegredo} />
        </>
      )}
      {tipo === 'ftp' && (
        <>
          <p className="backup-folha-sub">As cópias ficam na pasta SUPERSONIC_TECNICO, dentro da pasta inicial do usuário.</p>
          <Opcoes rotulo="Conexão" opcoes={['FTPS, cifrada', 'FTP, sem cifra']} valor={conexao} onEscolher={setConexao} />
          <Campo id="backup-servidor" rotulo="Endereço" valor={servidor} onMudar={setServidor} maximo={253} exemplo="ex.: 192.0.2.10" />
          <div className="backup-dupla">
            <Campo id="backup-conta" rotulo="Usuário" valor={conta} onMudar={setConta} maximo={128} />
            <Campo id="backup-porta" rotulo="Porta" valor={porta} onMudar={setPorta} maximo={5} inputMode="numeric" />
          </div>
          <CampoSenha id="backup-conta-senha" rotulo="Senha do FTP" valor={senha} onMudar={setSenha} />
        </>
      )}
      <CampoSenha id="backup-usuario" rotulo="Sua senha do Controllr" valor={usuario} onMudar={setUsuario} atual />
      <Erro texto={erro} />
      <Acoes ocupado={ocupado} rotulo="Conectar" rotuloOcupado="Conectando…" onFechar={onFechar} />
    </Folha>
  )
}

/** O Google confirma quando a pessoa digita o código. */
function EsperaDrive({ codigo, onFechar, onPronto, onFalha }: { codigo: CodigoDrive; onFalha: (texto: string) => void } & Retorno) {
  useEffect(() => {
    let relogio: ReturnType<typeof setTimeout>
    let parado = false
    const esperar = () => {
      relogio = setTimeout(() => {
        concluirDrive()
          .then((r) => {
            if (parado) return
            if (r.conectado) onPronto(`${nomeDestino(r.destino ?? 'drive')} conectado.`)
            else esperar()
          })
          .catch((ex) => {
            if (parado) return
            // Queda de rede ao trocar de aplicativo não encerra a espera.
            if (ex instanceof ApiError && ex.status) onFalha(ex.message)
            else esperar()
          })
      }, codigo.intervalo * 1000)
    }
    esperar()
    return () => {
      parado = true
      clearTimeout(relogio)
    }
    // Um ciclo por código.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo])

  return (
    <Folha titulo="Autorize no Google" ocupado={false} onFechar={onFechar} onEnviar={() => undefined}>
      <p className="backup-folha-sub">Abra a página do Google, entre na conta que vai guardar o backup e digite o código:</p>
      <p className="backup-codigo" translate="no">{codigo.codigo}</p>
      <a className="botao botao-primario botao-largo" href={codigo.endereco} target="_blank" rel="noopener noreferrer">Abrir página do Google</a>
      <p className="backup-folha-sub" role="status">Aguardando a autorização…</p>
      <button type="button" className="botao botao-fantasma botao-largo" onClick={onFechar}>Cancelar</button>
    </Folha>
  )
}
