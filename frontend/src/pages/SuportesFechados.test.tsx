import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { listarSuportesFechados } from '../api/client'
import SuportesFechados from './SuportesFechados'

let admin = true
vi.mock('../auth/useSessao', () => ({ useSessao: () => ({ tecnico: { admin } }) }))
vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  listarSuportesFechados: vi.fn(),
}))

const abrir = () => render(<MemoryRouter><SuportesFechados /></MemoryRouter>)

it('quem não é admin não consulta', () => {
  admin = false
  abrir()
  expect(screen.getByText('Só o admin vê os suportes fechados')).toBeTruthy()
  expect(listarSuportesFechados).not.toHaveBeenCalled()
})

it('lista, soma a página seguinte sem repetir e abre o chamado', async () => {
  admin = true
  const t = (ticket_pk: number) => ({ ticket_pk, ticket_title: `Chamado ${ticket_pk}`, ticket_date_close: '2026-12-20 10:00:00' })
  vi.mocked(listarSuportesFechados)
    .mockResolvedValueOnce({ results: [t(2), t(1)], total: 3, mais: true })
    .mockResolvedValueOnce({ results: [t(1), t(0)], total: 3, mais: false })
  abrir()
  expect((await screen.findByText('Chamado 2')).closest('a')?.getAttribute('href')).toBe('/suporte/2')
  fireEvent.click(screen.getByText('Ver mais'))
  await screen.findByText('Chamado 0')
  expect(screen.getAllByText('Chamado 1')).toHaveLength(1)
  expect(vi.mocked(listarSuportesFechados).mock.lastCall?.[0].inicio).toBe(2)
})
