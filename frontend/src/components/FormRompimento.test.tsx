import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ItemProjetoDto } from '../api/client'
import { guardarMarcas, juntarMarcas, lerMarcas, mensagemRompimento, soltarMarca } from '../utils/marcaRompimento'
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

function abrir(gps: { lat: number; lng: number } | null = null, precisaoM: number | null = null) {
  const onMarcar = vi.fn()
  const onPedirPonto = vi.fn()
  render(
    <FormRompimento cabo={cabo} itens={itens} minhaLocalizacao={gps} precisaoM={precisaoM} onPedirPonto={onPedirPonto} onMarcar={onMarcar} />,
  )
  const preencher = (rotulo: string, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } })
  return { onMarcar, onPedirPonto, preencher, marcar: () => fireEvent.click(screen.getByRole('button', { name: 'Marcar no mapa' })) }
}

describe('rompimento pelo OTDR', () => {
  it('passa do fim: o técnico escolhe o cabo seguinte e a marca sai nele', () => {
    const { onMarcar, preencher, marcar } = abrir()
    preencher('Distância (m)', '300')
    marcar()
    expect(screen.getByRole('status').textContent).toContain('Passa 60 m do fim de X-H01-12FO-240M.')
    expect(onMarcar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /X-H01-06FO-120M/ }))
    const [marca] = onMarcar.mock.calls[0][0]
    expect(marca).toMatchObject({ cabo: 'X-H01-06FO-120M', texto: '300 m de X-SPL-H01 · a 56 m de X-CTO-1.2' })
    expect(marca.textoFaixa).toMatch(/entre X-CTO-1.2 e o fim do cabo$/)
    expect(mensagemRompimento(marca)).toContain('query=0.002000,0.000500')
  })

  it('medição pelo outro lado: soma menor que o projeto marca dois pontos; a certa marca um', () => {
    const { onMarcar, preencher, marcar } = abrir()
    preencher('Distância (m)', '115')
    preencher('Segunda leitura (opcional)', 'lado')
    preencher('Distância até o rompimento (m)', '50')
    marcar()
    const [perto, longe] = onMarcar.mock.calls[0][0]
    expect(perto.aviso).toContain('Possíveis dois rompimentos: X-CTO-1.2 está a 222 m no projeto e as leituras somam 165 m.')
    expect(perto.ponto.lat).toBeCloseTo(0.00096, 5)
    expect(longe.ponto.lat).toBeCloseTo(0.00158, 5)
    expect(longe.texto).toMatch(/^50 m de X-CTO-1.2 /)
    onMarcar.mockClear()
    preencher('Distância até o rompimento (m)', '115')
    marcar()
    expect(onMarcar.mock.calls[0][0][0].ponto.lat).toBeCloseTo(0.001, 5)
  })

  it('minha localização: mede do ponto da rota até o destino, para os dois lados', () => {
    // 11 m ao lado do cabo, no meio do primeiro vão.
    const { onMarcar, preencher, marcar } = abrir({ lat: 0.0005, lng: 0.0001 }, 8)
    preencher('Medido em', 'gps')
    expect(screen.getByText('Precisão de 8 m, a 11 m do cabo')).toBeTruthy()
    preencher('Distância (m)', '60')
    marcar()
    expect(screen.getByRole('alert').textContent).toBe('Escolha o destino.')
    preencher('Destino', '2')
    marcar()
    const [marca] = onMarcar.mock.calls[0][0]
    expect(marca.ponto.lat).toBeCloseTo(0.0005 + 60 / 1.0793 / 111195, 5)
    expect(marca.texto).toMatch(/^60 m do local da medição · a \d+ m de X-CTO-1.1$/)
    expect(marca.textoFaixa).toMatch(/entre o local da medição e X-CTO-1.2$/)
    expect(marca.medidoEm.lat).toBeCloseTo(0.0005, 6)
    expect(marca.aviso).toBeUndefined()
    fireEvent.change(screen.getByLabelText('Destino'), { target: { value: '0' } })
    marcar()
    const [volta] = onMarcar.mock.calls[1][0]
    expect(volta.ponto.lat).toBeCloseTo(0, 5)
    expect(volta.aviso).toContain('A faixa alcança o destino (X-SPL-H01)')
  })

  it('destino dentro da precisão do GPS: não adivinha o lado', () => {
    const { onMarcar, preencher, marcar } = abrir({ lat: 0.00095, lng: 0 }, 12)
    preencher('Medido em', 'gps')
    preencher('Destino', '1')
    preencher('Distância (m)', '60')
    marcar()
    expect(screen.getByRole('alert').textContent).toContain('X-CTO-1.1 está a 6 m, dentro da precisão do GPS.')
    expect(onMarcar).not.toHaveBeenCalled()
  })

  it('cabe na reserva: marca no fim do cabo sem escolher outro', () => {
    const { onMarcar, preencher, marcar } = abrir()
    preencher('Medido em', '1')
    preencher('Distância (m)', '125')
    marcar()
    expect(screen.getByRole('status').textContent).toContain('A diferença cabe na reserva do cabo.')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar no fim deste cabo' }))
    expect(onMarcar.mock.calls[0][0][0].ponto.lat).toBeCloseTo(0.002, 5)
  })

  it('soma muito acima do cabo avisa; pelo outro lado não fala em fim da fibra', () => {
    const { onMarcar, preencher, marcar } = abrir({ lat: 0.0005, lng: 0 }, 5)
    preencher('Medido em', 'gps')
    preencher('Destino', '2')
    preencher('Distância (m)', '165')
    preencher('Segunda leitura (opcional)', 'lado')
    preencher('Distância até o rompimento (m)', '5')
    marcar()
    expect(onMarcar.mock.calls[0][0][0].aviso).toBeUndefined()
    preencher('Distância até o rompimento (m)', '300')
    marcar()
    expect(onMarcar.mock.calls[1][0][0].aviso).toMatch(/^As leituras somam 465 m, e até X-CTO-1.2 o projeto tem no máximo 184 m/)
  })

  it('longe do cabo, GPS impreciso ou sem GPS: não calcula', () => {
    for (const [gps, precisao, texto] of [
      [{ lat: 0.0005, lng: 0.001 }, 5, 'Você está a 111 m deste cabo.'],
      [{ lat: 0.0005, lng: 0 }, 80, 'Precisão do GPS: 80 m.'],
      [null, null, 'Sem localização do GPS.'],
    ] as const) {
      const { onMarcar, preencher, marcar } = abrir(gps, precisao)
      preencher('Medido em', 'gps')
      preencher('Distância (m)', '60')
      marcar()
      expect(screen.getByRole('alert').textContent).toContain(texto)
      expect(onMarcar).not.toHaveBeenCalled()
      cleanup()
    }
  })

  it('ponto escolhido no mapa vale no lugar do GPS', () => {
    const { onMarcar, onPedirPonto, preencher, marcar } = abrir()
    preencher('Medido em', 'mapa')
    preencher('Destino', '2')
    act(() => onPedirPonto.mock.calls[0][0]({ lat: 0.0015, lng: 0 }))
    expect(screen.getByText(/^A 56 m de X-CTO-1/)).toBeTruthy()
    preencher('Distância (m)', '20')
    marcar()
    expect(onMarcar.mock.calls[0][0][0].ponto.lat).toBeCloseTo(0.0015 + 20 / 1.0793 / 111195, 5)
  })

  it('marcas: a repetida no mesmo local substitui; a registrada fica', () => {
    const marca = (lat: number, registro?: number) => ({ ponto: { lat, lng: 0 }, faixa: [], cabo: 'X', texto: '', textoFaixa: '', perto: '', pertoM: 0, registro })
    expect(juntarMarcas([marca(0), marca(0.001)], [marca(0.00105)]).map((m) => m.ponto.lat)).toEqual([0, 0.00105])
    expect(juntarMarcas([marca(0, 7)], [marca(0)])).toHaveLength(2)
    expect(juntarMarcas([marca(0)], [{ ...marca(0), cabo: 'Y' }])).toHaveLength(2)
    guardarMarcas([marca(0, 7), marca(0.001)])
    soltarMarca(7)
    expect(lerMarcas().map((m) => m.registro)).toEqual([undefined])
  })
})
