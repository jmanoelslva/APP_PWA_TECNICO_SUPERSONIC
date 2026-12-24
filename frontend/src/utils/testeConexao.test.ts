import { expect, it } from 'vitest'
import { resumirConexao } from './testeConexao'

it('respostas rápidas e estáveis: boa', () => {
  expect(resumirConexao([20, 22, 21, 23])).toMatchObject({ nivel: 'boa', mediana: 22, variacao: 2, semResposta: 0, total: 4 })
})
it('uma sem resposta ou variação alta: instável', () => {
  expect(resumirConexao([20, null, 21, 23]).nivel).toBe('alerta')
  expect(resumirConexao([20, 90, 20, 90]).nivel).toBe('alerta')
})
it('duas sem resposta: ruim', () => {
  expect(resumirConexao([20, null, null, 23])).toMatchObject({ nivel: 'critica', semResposta: 2 })
})
it('nenhuma resposta: sem números inventados', () => {
  expect(resumirConexao([null, null])).toMatchObject({ nivel: 'critica', mediana: null, variacao: null })
})
