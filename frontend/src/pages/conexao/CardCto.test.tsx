import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { atualizarDetalhesCpe, type CpeDto, type DpDto } from '../../api/client'
import { ToastProvider } from '../../components/Toast/ToastContext'
import CardCto from './CardCto'

vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  atualizarDetalhesCpe: vi.fn(() => Promise.resolve({ success: true })),
}))
vi.mock('./MapaCto', () => ({ default: () => null }))
vi.mock('./PortasCto', () => ({ default: () => null }))

const cpe = { pk: 1, dp_pk: 7, dp_name: 'A-CTO-1.1', dp_port: 2 } as CpeDto
const dps = [{ pk: 7, name: 'A-CTO-1.1' }, { pk: 8, name: 'A-CTO-1.2' }] as DpDto[]

function digitar(texto: string) {
  render(
    <MemoryRouter>
      <ToastProvider>
        <CardCto cpe={cpe} dps={dps} onAtualizado={() => {}} />
      </ToastProvider>
    </MemoryRouter>,
  )
  fireEvent.change(screen.getByPlaceholderText('Buscar CTO'), { target: { value: texto } })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar CTO' }))
}

beforeEach(() => vi.mocked(atualizarDetalhesCpe).mockClear())

it('CTO digitada sem escolher não grava nada', async () => {
  digitar('A-CTO-1')
  expect(await screen.findByText('Escolha a CTO na lista antes de salvar.')).toBeTruthy()
  expect(atualizarDetalhesCpe).not.toHaveBeenCalled()
})

it('nome completo digitado vale como escolha', async () => {
  digitar('a-cto-1.2')
  await waitFor(() => expect(atualizarDetalhesCpe).toHaveBeenCalledWith(1, { dp_pk: 8, cpe_dp_port: 2 }))
})
