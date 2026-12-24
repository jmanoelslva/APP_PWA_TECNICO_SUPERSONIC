import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { consultarMeuIp } from '../api/client'
import Ferramentas from './Ferramentas'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  acessoAuditoria: vi.fn().mockResolvedValue({ permitido: false }),
  consultarMeuIp: vi.fn(),
}))
vi.mock('../auth/useSessao', () => ({ useSessao: () => ({ tecnico: { admin: false } }) }))
vi.mock('../auth/usePermissao', () => ({ usePermissao: () => ({ pode: () => true }) }))
vi.mock('../hooks/useCopiar', () => ({ useCopiar: () => vi.fn() }))
vi.mock('../utils/ipPublico', () => ({ buscarIpsPublicos: vi.fn().mockResolvedValue({ ipv4: '203.0.113.7', ipv6: null }) }))

it('mostra o IP mesmo sem a localização e avisa que não há IPv6', async () => {
  vi.mocked(consultarMeuIp).mockRejectedValue(new Error('502'))
  render(
    <MemoryRouter>
      <Ferramentas />
    </MemoryRouter>,
  )
  expect(screen.queryByRole('tab', { name: 'Admin' })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Testes' }))
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }))
  expect(await screen.findByText('203.0.113.7')).toBeTruthy()
  expect(screen.getByText(/o serviço não respondeu/)).toBeTruthy()
  expect(screen.getByText('IPv6 não detectado nesta rede.')).toBeTruthy()
  // Trocar de guia não perde o resultado.
  fireEvent.click(screen.getByRole('tab', { name: 'Campo' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Testes' }))
  expect(screen.getByText('203.0.113.7')).toBeTruthy()
})
