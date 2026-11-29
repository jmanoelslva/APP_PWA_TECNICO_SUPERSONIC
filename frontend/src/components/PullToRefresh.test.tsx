import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PullToRefresh from './PullToRefresh'

function puxar(alvo: Element, dedos = 1) {
  const toque = (y: number) => Array.from({ length: dedos }, () => ({ clientX: 0, clientY: y }))
  fireEvent.touchStart(alvo, { touches: toque(0) })
  fireEvent.touchMove(alvo, { touches: toque(300) })
  fireEvent.touchEnd(alvo, { touches: [] })
}

function montar() {
  const aoAtualizar = vi.fn(async () => {})
  render(
    <PullToRefresh aoAtualizar={aoAtualizar}>
      <p>Lista</p>
      <div data-sem-arrastar>Mapa</div>
    </PullToRefresh>,
  )
  return aoAtualizar
}

describe('PullToRefresh', () => {
  it('puxar a tela atualiza', async () => {
    const aoAtualizar = montar()
    await act(async () => puxar(screen.getByText('Lista')))
    expect(aoAtualizar).toHaveBeenCalledTimes(1)
  })

  it('gesto no mapa (data-sem-arrastar) não atualiza', async () => {
    const aoAtualizar = montar()
    await act(async () => puxar(screen.getByText('Mapa')))
    expect(aoAtualizar).not.toHaveBeenCalled()
  })

  it('pinça com dois dedos não atualiza', async () => {
    const aoAtualizar = montar()
    await act(async () => puxar(screen.getByText('Lista'), 2))
    expect(aoAtualizar).not.toHaveBeenCalled()
  })
})
