import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { listarTodasOrdensServico } from '../api/client'
import { ToastProvider } from '../components/Toast/ToastContext'
import Suporte from './Suporte'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  listarTodasOrdensServico: vi.fn(),
}))
vi.mock('../auth/useSessao', () => ({ useSessao: () => ({ tecnico: { username: 'ana' } }) }))
vi.mock('../components/PullToRefresh', () => ({
  default: ({ aoAtualizar, children }: { aoAtualizar: () => void; children: ReactNode }) => (
    <>
      <button onClick={aoAtualizar}>puxar</button>
      {children}
    </>
  ),
}))

it('falha ao atualizar mantém a última lista e avisa', async () => {
  const listar = vi.mocked(listarTodasOrdensServico)
  listar.mockResolvedValueOnce([
    { op_pk: 1, ticket_pk: 1, task_name: 'Instalação', client_complete_name: 'ANA LIMA', op_date_sched: '2020-01-02 08:00:00' },
  ] as never)
  listar.mockRejectedValueOnce(new Error('rede'))
  render(
    <MemoryRouter>
      <ToastProvider>
        <Suporte />
      </ToastProvider>
    </MemoryRouter>,
  )
  await screen.findByText('ANA LIMA')
  fireEvent.click(screen.getByText('puxar'))
  expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível atualizar')
  expect(screen.getByText('ANA LIMA')).toBeTruthy()
})

const Onde = () => {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}

it.each([['no nome do cliente', 'ANA LIMA'], ['no título', 'Instalação'], ['na hora', '08:00']])('toque %s abre a OS', async (_, texto) => {
  vi.mocked(listarTodasOrdensServico).mockResolvedValueOnce([
    { op_pk: 2, ticket_pk: 9, task_name: 'Instalação', client_complete_name: 'ANA LIMA', op_date_sched: '2020-01-02 08:00:00' },
  ] as never)
  render(
    <MemoryRouter initialEntries={['/suporte']}>
      <ToastProvider>
        <Suporte />
      </ToastProvider>
      <Onde />
    </MemoryRouter>,
  )
  await screen.findByText('ANA LIMA')
  fireEvent.click(screen.getByText(texto, { selector: 'li *' }))
  expect(document.querySelector('output')?.textContent).toBe('/os/9?os=2')
})

it('"Perto de mim" ordena pela distância e deixa as sem localização no fim', async () => {
  const os = (op_pk: number, client_complete_name: string, address_latitude?: string) => ({
    op_pk, ticket_pk: op_pk, client_complete_name, op_date_sched: '2020-01-02 08:00:00', address_latitude, address_longitude: address_latitude && '-36.5',
  })
  vi.mocked(listarTodasOrdensServico).mockResolvedValueOnce([os(1, 'SEM LOCAL'), os(2, 'LONGE', '-10.9'), os(3, 'PERTO', '-10.21')] as never)
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: {
      watchPosition: (ok: PositionCallback) => {
        setTimeout(() => ok({ coords: { latitude: -10.2, longitude: -36.5, accuracy: 20 }, timestamp: Date.now() } as GeolocationPosition))
        return 1
      },
      clearWatch: () => {},
    },
  })
  render(
    <MemoryRouter>
      <ToastProvider>
        <Suporte />
      </ToastProvider>
    </MemoryRouter>,
  )
  const nomes = () => screen.getAllByText(/^(SEM LOCAL|LONGE|PERTO)$/).map((n) => n.textContent)
  await screen.findByText('PERTO')
  fireEvent.click(screen.getByRole('button', { name: 'Perto de mim' }))
  await screen.findByText(/Mais perto primeiro/)
  expect(nomes()).toEqual(['PERTO', 'LONGE', 'SEM LOCAL'])
  expect(screen.getByText('1,1 km')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Perto de mim' }))
  expect(screen.queryByText(/Mais perto primeiro/)).toBeNull()
  vi.unstubAllGlobals()
})
