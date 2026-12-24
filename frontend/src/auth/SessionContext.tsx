import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { aoExpirarSessao, buscarTecnicoAtual, login as apiLogin, logout as apiLogout, SessaoExpiradaError } from '../api/client'
import { definirLimiteCriticoOnu } from '../utils/formatacao'
import { useToast } from '../components/Toast/useToast'
import { limparRecentes } from '../utils/buscaUnica'
import { limparAtendimento } from '../utils/atendimento'
import { SessionContext, type TecnicoLogado } from './session-context'
import { lembrarNome } from '../utils/nomeTecnico'
import { apagarCopiaOs } from '../utils/copiaOs'
import { apagarCopiaEstoque } from '../utils/estoque'
import { definirDonoFila } from '../utils/filaAnexos'
import { definirDonoEtapas } from '../utils/filaEtapas'
import { esquecerProjetoRede } from '../hooks/useProjetoRede'

/** /auth/me com novas tentativas (2, 4, 8, 16 e 32 s): sem ele o app não sabe as permissões. */
async function buscarTecnicoComRepeticao(): Promise<Awaited<ReturnType<typeof buscarTecnicoAtual>>> {
  for (let espera = 2000; ; espera *= 2) {
    try {
      return await buscarTecnicoAtual()
    } catch (erro) {
      if (erro instanceof SessaoExpiradaError || espera > 32_000) throw erro
      await new Promise((pronto) => setTimeout(pronto, espera))
    }
  }
}

/** O cookie sobrevive ao F5: confirma com /auth/me antes de mandar ao login. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [logado, setLogado] = useState(false)
  const [verificando, setVerificando] = useState(true)
  const [semConexao, setSemConexao] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [tecnico, setTecnico] = useState<TecnicoLogado | null>(null)
  const { toast } = useToast()
  // Ref para o ouvinte registrado uma vez ler o valor atual.
  const logadoRef = useRef(false)

  useEffect(() => {
    logadoRef.current = logado
  }, [logado])

  const verificarSessao = useCallback(() => {
    setVerificando(true)
    setSemConexao(false)
    buscarTecnicoAtual()
      .then((dado) => {
        setTecnico(dado)
        lembrarNome(dado.username, dado.nome)
        definirLimiteCriticoOnu(dado.sinal_critico_onu)
        if (dado.permissoes?.tela_rede === false) esquecerProjetoRede()
        setLogado(true)
      })
      // 401: segue para o login. Sem rede ou servidor fora: a sessão pode continuar válida.
      .catch((erro) => {
        const expirou = erro instanceof SessaoExpiradaError
        if (expirou) {
          esquecerProjetoRede()
          apagarCopiaOs()
          apagarCopiaEstoque()
        }
        setSemConexao(!expirou)
      })
      .finally(() => setVerificando(false))
  }, [])

  useEffect(() => verificarSessao(), [verificarSessao])

  // A internet voltou: tenta sozinho.
  useEffect(() => {
    if (!semConexao) return
    window.addEventListener('online', verificarSessao)
    return () => window.removeEventListener('online', verificarSessao)
  }, [semConexao, verificarSessao])

  const entrar = useCallback(async (usuario: string, senha: string) => {
    setCarregando(true)
    setErro(null)
    try {
      const resposta = await apiLogin(usuario.trim(), senha)
      if (resposta.success && resposta.tecnico) {
        setSemConexao(false)
        setLogado(true)
        setTecnico({ username: resposta.tecnico.username })
        // O login não busca o nome (fica rápido); vem do /auth/me em segundo plano.
        buscarTecnicoComRepeticao()
          .then((dado) => {
            setTecnico(dado)
            lembrarNome(dado.username, dado.nome)
            definirLimiteCriticoOnu(dado.sinal_critico_onu)
            if (dado.permissoes?.tela_rede === false) esquecerProjetoRede()
          })
          .catch(() => {})
        return true
      }
      setErro(resposta.message ?? 'Usuário ou senha incorretos.')
      return false
    } catch {
      setErro('Não foi possível conectar. Tente novamente.')
      return false
    } finally {
      setCarregando(false)
    }
  }, [])

  const sair = useCallback(async () => {
    try {
      await apiLogout()
    } finally {
      // Nomes de clientes buscados não ficam no celular depois de sair.
      limparRecentes()
      limparAtendimento()
      apagarCopiaOs()
      apagarCopiaEstoque()
      esquecerProjetoRede()
      setLogado(false)
      setTecnico(null)
    }
  }, [])

  // As filas só enviam o que é do técnico da sessão.
  useEffect(() => {
    definirDonoFila(tecnico?.username ?? null)
    definirDonoEtapas(tecnico?.username ?? null)
  }, [tecnico?.username])

  // 401 de qualquer tela; só conta se já havia sessão nesta aba.
  useEffect(() => {
    aoExpirarSessao(() => {
      if (!logadoRef.current) return
      logadoRef.current = false
      toast('Sua sessão expirou. Faça login novamente.', 'info')
      sair().catch(() => {})
    })
    return () => aoExpirarSessao(null)
  }, [sair, toast])

  return (
    <SessionContext.Provider value={{ logado, verificando, semConexao, verificarSessao, carregando, erro, tecnico, entrar, sair }}>
      {children}
    </SessionContext.Provider>
  )
}
