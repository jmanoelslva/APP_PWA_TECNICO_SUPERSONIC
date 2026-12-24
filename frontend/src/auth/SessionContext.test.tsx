import { act, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSessao } from './useSessao'
import { SessionProvider } from './SessionContext'
import { buscarTecnicoAtual, SessaoExpiradaError } from '../api/client'

let ouvinteExpirou: (() => void) | null = null
const logout = vi.fn(async () => ({ success: true }))
const removerAvisos = vi.fn()

vi.mock('../components/Toast/useToast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../api/client', () => ({
  SessaoExpiradaError: class extends Error {},
  buscarTecnicoAtual: vi.fn(async () => ({ username: 'anderson' })),
  login: vi.fn(),
  logout: () => logout(),
  removerAvisos: (...args: unknown[]) => removerAvisos(...args),
  aoExpirarSessao: (f: (() => void) | null) => {
    ouvinteExpirou = f
  },
}))

let sessao: ReturnType<typeof useSessao>
function Espia() {
  sessao = useSessao()
  return null
}

async function montar() {
  await act(async () => {
    render(
      <SessionProvider>
        <Espia />
      </SessionProvider>,
    )
  })
  expect(sessao.logado).toBe(true)
}

describe('sair não desliga os avisos de OS', () => {
  it('"Sair" encerra a sessão e mantém os avisos neste celular', async () => {
    await montar()
    await act(() => sessao.sair())
    expect(logout).toHaveBeenCalledTimes(1)
    expect(sessao.logado).toBe(false)
    expect(removerAvisos).not.toHaveBeenCalled()
  })

  it('sessão expirada também mantém os avisos', async () => {
    await montar()
    await act(async () => ouvinteExpirou?.())
    expect(sessao.logado).toBe(false)
    expect(removerAvisos).not.toHaveBeenCalled()
  })
})

describe('abrir o app sem sessão confirmada', () => {
  async function abrir() {
    await act(async () => {
      render(
        <SessionProvider>
          <Espia />
        </SessionProvider>,
      )
    })
  }

  it('sem rede não é sessão encerrada; volta sozinho quando a internet volta', async () => {
    vi.mocked(buscarTecnicoAtual).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await abrir()
    expect(sessao).toMatchObject({ logado: false, semConexao: true, verificando: false })
    await act(async () => void window.dispatchEvent(new Event('online')))
    expect(sessao).toMatchObject({ logado: true, semConexao: false })
  })

  it('401 segue para o login', async () => {
    vi.mocked(buscarTecnicoAtual).mockRejectedValueOnce(new SessaoExpiradaError())
    await abrir()
    expect(sessao).toMatchObject({ logado: false, semConexao: false })
  })
})
