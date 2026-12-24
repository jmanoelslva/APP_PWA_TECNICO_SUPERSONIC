import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BuscaUsuarioPppoe from './BuscaUsuarioPppoe'

const buscarCpe = vi.fn()
vi.mock('../../components/Toast/useToast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../../api/client', () => ({ ApiError: class extends Error {}, buscarCpe: (f: unknown) => buscarCpe(f) }))

describe('busca por PPPoE', () => {
  const onEscolher = vi.fn()
  beforeEach(() => {
    onEscolher.mockClear()
    render(<BuscaUsuarioPppoe onEscolher={onEscolher} />)
  })
  const buscar = (texto: string) => {
    fireEvent.change(screen.getByLabelText('Usuário PPPoE'), { target: { value: texto } })
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
  }

  it('trecho não abre a conexão de outro cliente: fica na lista', async () => {
    buscarCpe.mockImplementation(async (f: { exato?: boolean }) => ({ results: f.exato ? [] : [{ pk: 1, username: 'ana.maria' }] }))
    buscar('maria')
    expect(await screen.findByText('ana.maria')).toBeTruthy()
    expect(onEscolher).not.toHaveBeenCalled()
  })

  it('usuário idêntico abre direto', async () => {
    buscarCpe.mockImplementation(async (f: { exato?: boolean }) => ({ results: f.exato ? [{ pk: 7, username: 'maria' }] : [] }))
    buscar('maria')
    await waitFor(() => expect(onEscolher).toHaveBeenCalledWith({ cpe_pk: '7' }))
  })
})
