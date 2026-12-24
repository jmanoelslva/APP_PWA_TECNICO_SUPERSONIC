import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ItemProjetoDto } from '../api/client'
import { mensagemRompimento } from '../utils/marcaRompimento'
import FormRompimento from './FormRompimento'

// 0,001 grau de latitude ≈ 111,2 m.
const item = (nome: string, pasta: string, ...coords: [number, number][]): ItemProjetoDto => ({
  tipo: coords.length > 1 ? 'linha' : 'ponto', nome, pasta, cor: null, coords,
})
const cabo = item('X-H01-12FO-240M', 'DERIVACAO', [0, 0], [0.002, 0])
const seguinte = item('X-H01-06FO-120M', 'DERIVACAO', [0.002, 0], [0.002, 0.001])
const itens = [
  cabo, seguinte, item('X-SPL-H01', 'SPLITTER_1_NIVEL', [0, 0]),
  item('X-CTO-1.1', 'CTO', [0.001, 0]), item('X-CTO-1.2', 'CTO', [0.002, 0]),
]

function abrir() {
  const onMarcar = vi.fn()
  render(<FormRompimento cabo={cabo} itens={itens} onMarcar={onMarcar} />)
  const preencher = (rotulo: string, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } })
  return { onMarcar, preencher, marcar: () => fireEvent.click(screen.getByRole('button', { name: 'Marcar no mapa' })) }
}

describe('rompimento pelo OTDR', () => {
  it('passa do fim: o técnico escolhe o cabo seguinte e a marca sai nele', () => {
    const { onMarcar, preencher, marcar } = abrir()
    preencher('Distância (m)', '300')
    marcar()
    expect(screen.getByRole('status').textContent).toContain('Passa 60 m do fim de X-H01-12FO-240M.')
    expect(onMarcar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /X-H01-06FO-120M/ }))
    const marca = onMarcar.mock.calls[0][0]
    expect(marca).toMatchObject({ cabo: 'X-H01-06FO-120M', texto: '300 m de X-SPL-H01 · a 56 m de X-CTO-1.2' })
    expect(marca.textoFaixa).toMatch(/entre X-CTO-1.2 e o fim do cabo$/)
    expect(mensagemRompimento(marca)).toContain('query=0.002000,0.000500')
  })

  it('medição pelo outro lado: soma menor que o projeto é recusada; a certa marca o ponto', () => {
    const { onMarcar, preencher, marcar } = abrir()
    preencher('Distância (m)', '115')
    preencher('Segunda leitura (opcional)', 'lado')
    preencher('Distância até o rompimento (m)', '50')
    marcar()
    expect(screen.getByRole('alert').textContent).toContain('X-CTO-1.2 está a 222 m no projeto e as leituras somam 165 m.')
    preencher('Distância até o rompimento (m)', '115')
    marcar()
    expect(onMarcar.mock.calls[0][0].ponto.lat).toBeCloseTo(0.001, 5)
  })
})
