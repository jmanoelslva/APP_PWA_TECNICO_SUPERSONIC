import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ItemMaterial } from '../../api/campo'
import CartaoMaterial, { FolhaItem } from './CartaoMaterial'

vi.mock('../../auth/useSessao', () => ({ useSessao: () => ({ tecnico: null }) }))

function Tela() {
  const [material, setMaterial] = useState<ItemMaterial[]>([{ nome: 'Fibra', quantidade: 5, unidade: 'm' }])
  return <CartaoMaterial material={material} onMudar={setMaterial} />
}
const valor = () => (screen.queryByLabelText('Quantidade de Fibra, em m') as HTMLInputElement | null)?.value
const passar = (ms: number) => {
  for (let i = 0; i < ms; i += 10) act(() => void vi.advanceTimersByTime(10))
}

beforeEach(() => {
  vi.useFakeTimers()
  render(<Tela />)
})
afterEach(() => vi.useRealTimers())

it('toque soma um; pressionado repete até soltar, sem somar no clique final', () => {
  const mais = screen.getByLabelText('Aumentar Fibra')
  fireEvent.pointerDown(mais, { button: 0 })
  passar(100)
  fireEvent.pointerUp(mais)
  fireEvent.click(mais, { detail: 1 })
  passar(1000)
  expect(valor()).toBe('6')
  fireEvent.pointerDown(mais, { button: 0 })
  passar(3000)
  fireEvent.pointerUp(mais)
  fireEvent.click(mais, { detail: 1 })
  const parou = Number(valor())
  expect(parou).toBeGreaterThan(25)
  passar(1000)
  expect(Number(valor())).toBe(parou)
})

it('diminuindo pressionado, para no zero', () => {
  fireEvent.pointerDown(screen.getByLabelText('Diminuir Fibra'), { button: 0 })
  passar(3000)
  expect(valor()).toBeUndefined()
})

it('nome digitado igual ao de um material do estoque sai do saldo', () => {
  const incluir = vi.fn()
  render(<FolhaItem produtos={[{ product_pk: 7, nome: 'Conector APC', unidade: '', saldo: 6 }]} onFechar={() => undefined} onIncluir={incluir} />)
  fireEvent.change(screen.getByLabelText('Material'), { target: { value: 'outro' } })
  fireEvent.change(screen.getByLabelText('Item'), { target: { value: 'conector apc' } })
  fireEvent.click(screen.getByText('Incluir'))
  expect(incluir).toHaveBeenCalledWith({ nome: 'Conector APC', quantidade: 1, unidade: '', product_pk: 7 })
})
