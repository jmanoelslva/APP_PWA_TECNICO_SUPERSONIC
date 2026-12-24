import { expect, it } from 'vitest'
import { roteiroSemFotosRepetidas } from './checklistSaida'
import { montarRoteiro } from './registroOs'

const chaves = (servico: string, obrigatorias: boolean) =>
  roteiroSemFotosRepetidas(montarRoteiro(servico, {}, [], null), obrigatorias)?.itens.map((i) => i.chave)

it('com fotos obrigatórias, o roteiro não pede as mesmas', () => {
  expect(chaves('2.2 Instalação Fibra', true)).toEqual(['cto', 'onu', 'wifi', 'foto_velocidade', 'local'])
  expect(chaves('5.1 Desinstalação', true)).toEqual(['antigo', 'drop'])
  expect(chaves('2.2 Instalação Fibra', false)).toContain('foto_cto')
})
