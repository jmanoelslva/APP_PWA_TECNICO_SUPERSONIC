import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { useVerMais } from './useVerMais'

const naEntrada = (key: string) => ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={[{ pathname: '/offline', key }]}>{children}</MemoryRouter>
)
beforeEach(() => sessionStorage.clear())

it('mostra 20 por vez e filtro novo volta ao começo', () => {
  const { result, rerender } = renderHook(({ f }) => useVerMais('t', f), { wrapper: naEntrada('a'), initialProps: { f: '' } })
  act(() => result.current[1]())
  expect(result.current[0]).toBe(40)
  rerender({ f: 'maria' })
  expect(result.current[0]).toBe(20)
})

it('voltar para a mesma entrada mantém a quantidade; visita nova não', () => {
  const { result } = renderHook(() => useVerMais('t', ''), { wrapper: naEntrada('a') })
  act(() => result.current[1]())
  expect(renderHook(() => useVerMais('t', ''), { wrapper: naEntrada('a') }).result.current[0]).toBe(40)
  expect(renderHook(() => useVerMais('t', ''), { wrapper: naEntrada('b') }).result.current[0]).toBe(20)
})
