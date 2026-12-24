import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listarTodasOrdensServico } from '../api/client'
import BarraAtendimento from './BarraAtendimento'
import { ToastProvider } from './Toast/ToastContext'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  listarTodasOrdensServico: vi.fn(),
}))

const Caminho = () => <output>{useLocation().pathname}</output>

const ATENDIMENTO = { clientPk: 5, cliente: 'Ana Ribeiro', cpePk: 70, pppoe: 'ana', em: Date.now() }

function montar(dados: Parameters<typeof BarraAtendimento>[0]['dados']) {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <BarraAtendimento tela="onu" dados={dados} />
        <Caminho />
      </ToastProvider>
    </MemoryRouter>,
  )
}

describe('BarraAtendimento', () => {
  beforeEach(() => {
    localStorage.setItem('supersonic-tecnico-atendimento', JSON.stringify(ATENDIMENTO))
  })

  it('ONU não encontrada (só o PPPoE do endereço): a barra continua com as cinco telas', () => {
    montar({ pppoe: 'ana' })
    expect(screen.getAllByRole('button')).toHaveLength(5)
  })

  it('PPPoE de outro cliente: não mostra o atendimento anterior', () => {
    montar({ pppoe: 'bruno' })
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  describe('botão OS com uma OS guardada', () => {
    beforeEach(() => {
      localStorage.setItem('supersonic-tecnico-atendimento', JSON.stringify({ ...ATENDIMENTO, ticketPk: 9 }))
      montar({ pppoe: 'ana' })
    })
    const tocarOs = () => fireEvent.click(screen.getByRole('button', { name: 'OS' }))

    it('continua aberta: abre a guardada', async () => {
      vi.mocked(listarTodasOrdensServico).mockResolvedValue([{ client_pk: 5, ticket_pk: 8 }, { client_pk: 5, ticket_pk: 9 }])
      tocarOs()
      expect(await screen.findByText('/os/9')).toBeTruthy()
    })

    it('já fechada: avisa, não abre e esquece', async () => {
      vi.mocked(listarTodasOrdensServico).mockResolvedValue([])
      tocarOs()
      expect(await screen.findByText('Este cliente não tem OS em aberto.')).toBeTruthy()
      expect(screen.queryByText('/os/9')).toBeNull()
      expect(JSON.parse(localStorage.getItem('supersonic-tecnico-atendimento')!).ticketPk).toBeUndefined()
    })

    it('consulta falhou: abre a guardada', async () => {
      vi.mocked(listarTodasOrdensServico).mockRejectedValue(new Error('rede'))
      tocarOs()
      expect(await screen.findByText('/os/9')).toBeTruthy()
    })
  })
})
