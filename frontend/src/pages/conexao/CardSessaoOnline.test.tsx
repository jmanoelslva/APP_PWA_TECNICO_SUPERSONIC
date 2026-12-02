import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import CardSessaoOnline from './CardSessaoOnline'

describe('CardSessaoOnline', () => {
  it('agrupa os campos, destaca tempo e consumo e junta NAS igual ao Circuit ID', () => {
    render(
      <MemoryRouter>
        <CardSessaoOnline
          sessao={{
            session_v4_ip: '100.64.1.223', session_acct_time: 1080, nas_name: 'RT-BNG-VSJ', nas_addr: '10.99.99.93',
            session_nas_port_id: 'D01146A83630', session_circuit_id: 'D01146A83630', session_callingid: 'D8:07:B6:99:ED:1B',
            stats: { total: { rx_byte: 6, tx_byte: 16 } }, contract_status: 1,
          }}
          carregando={false}
          lidaEm={Date.now()}
          onAtualizar={() => {}}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Online há 18 min')).toBeTruthy()
    expect(screen.getByText('Endereços')).toBeTruthy()
    expect(screen.getByText('Porta NAS · Circuit ID')).toBeTruthy()
    expect(screen.queryByText('Circuit ID')).toBeNull()
    expect(screen.getByText('MAC da CPE')).toBeTruthy()
    expect(screen.getByText('Contrato')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Atualizar/ })).toBeTruthy()
  })
})
