import { useEffect, useState } from 'react'
import { ApiError, buscarClientes, buscarCpe, buscarOnu, type BuscaClienteResultado, type CpeDto, type OnuDto } from '../api/client'
import { detectarTipoBusca } from '../utils/formatacao'

export interface ResultadosBusca {
  clientes: BuscaClienteResultado[]
  onus: OnuDto[]
  conexoes: CpeDto[]
  /** Há mais clientes com este nome do que os mostrados. */
  mais: boolean
  maisConexoes: boolean
  total: number
}

const VAZIO: ResultadosBusca = { clientes: [], onus: [], conexoes: [], mais: false, maisConexoes: false, total: 0 }
const ESPERA_MS = 350

/** Cliente, ONU pelo serial e conexão pelo PPPoE, em paralelo, enquanto digita. Texto com espaço = nome. */
export function useBuscaUnica(busca: string) {
  const termo = busca.trim()
  const [resultados, setResultados] = useState(VAZIO)
  const [buscando, setBuscando] = useState(false)
  // Termo da última resposta: '' = ainda não buscou.
  const [buscado, setBuscado] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    setErro(null)
    if (termo.length < 2) {
      setResultados(VAZIO)
      setBuscando(false)
      setBuscado('')
      return
    }
    let cancelado = false
    setBuscando(true)
    const temporizador = setTimeout(async () => {
      const semEspaco = !/\s/.test(termo)
      const [clientes, onus, conexoes] = await Promise.allSettled([
        buscarClientes(detectarTipoBusca(termo)),
        semEspaco ? buscarOnu({ serial: termo }) : { results: [] as OnuDto[] },
        semEspaco ? buscarCpe({ username: termo }) : { results: [] as CpeDto[], mais: false },
      ])
      if (cancelado) return
      const novos = {
        clientes: clientes.status === 'fulfilled' ? clientes.value.results : [],
        onus: onus.status === 'fulfilled' ? onus.value.results : [],
        conexoes: conexoes.status === 'fulfilled' ? conexoes.value.results : [],
        mais: clientes.status === 'fulfilled' && !!clientes.value.mais,
        maisConexoes: conexoes.status === 'fulfilled' && !!conexoes.value.mais,
      }
      const total = novos.clientes.length + novos.onus.length + novos.conexoes.length
      const falha = [clientes, onus, conexoes].find((r) => r.status === 'rejected')
      setResultados({ ...novos, total })
      if (falha) {
        setErro(
          total > 0
            ? 'Parte da busca não respondeu.'
            : falha.reason instanceof ApiError
              ? falha.reason.message
              : 'Não foi possível buscar agora.',
        )
      }
      setBuscado(termo)
      setBuscando(false)
    }, ESPERA_MS)
    return () => {
      cancelado = true
      clearTimeout(temporizador)
    }
  }, [termo])

  return { ...resultados, buscando, buscado, erro }
}
