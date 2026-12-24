import { beforeEach, describe, expect, it } from 'vitest'
import { ApiError, SessaoExpiradaError } from '../api/client'
import {
  FOTOS_DESINSTALACAO,
  FOTOS_FIBRA,
  fotosDaTarefa,
  fotosFaltando,
  lerDispensas,
  lerFotos,
  lerMiniaturas,
  nomeArquivoFoto,
  salvarDispensas,
  salvarFotos,
  concluirFotoDaFila,
  fotosExcluidas,
  salvarMiniaturas,
  textoSinal,
  textoDispensas,
} from './checklistSaida'
import { decidirAposFalha, ehFalhaDeRede } from './filaAnexos'
import { deveComprimir, dimensoesReduzidas } from './imagem'

describe('dimensoesReduzidas', () => {
  it('reduz pelo lado maior sem distorcer', () => {
    expect(dimensoesReduzidas(4000, 3000)).toEqual({ largura: 1600, altura: 1200 })
    expect(dimensoesReduzidas(3000, 4000)).toEqual({ largura: 1200, altura: 1600 })
  })

  it('nunca amplia', () => {
    expect(dimensoesReduzidas(800, 600)).toEqual({ largura: 800, altura: 600 })
  })
})

describe('deveComprimir', () => {
  it('só imagem comum e grande', () => {
    expect(deveComprimir({ type: 'image/jpeg', size: 3_000_000 })).toBe(true)
    expect(deveComprimir({ type: 'image/jpeg', size: 100_000 })).toBe(false)
    expect(deveComprimir({ type: 'application/pdf', size: 3_000_000 })).toBe(false)
    expect(deveComprimir({ type: 'image/heic', size: 3_000_000 })).toBe(false)
  })
})

describe('fila de anexos', () => {
  it('mantém sem rede, sessão expirada ou erro do servidor', () => {
    expect(decidirAposFalha(new TypeError('Failed to fetch'))).toBe('manter')
    expect(decidirAposFalha(new SessaoExpiradaError())).toBe('manter')
    expect(decidirAposFalha(new ApiError('falhou', 502))).toBe('manter')
  })

  it('descarta o que o servidor recusou', () => {
    expect(decidirAposFalha(new ApiError('grande demais', 413))).toBe('descartar')
  })

  it('recusa do Controllr fica na fila até 24 h', () => {
    expect(decidirAposFalha(new ApiError('recusado', 400), 60_000)).toBe('proximo')
    expect(decidirAposFalha(new ApiError('recusado', 400), 25 * 3_600_000)).toBe('descartar')
    expect(decidirAposFalha(new TypeError('Failed to fetch'), 25 * 3_600_000)).toBe('manter')
  })

  it('reconhece falha de rede', () => {
    expect(ehFalhaDeRede(new TypeError('Failed to fetch'))).toBe(true)
    expect(ehFalhaDeRede(new ApiError('x', 400))).toBe(false)
    expect(ehFalhaDeRede(new SessaoExpiradaError())).toBe(false)
  })
})

describe('sinal na descrição', () => {
  it('com e sem leitura', () => {
    expect(textoSinal(-19.8)).toBe('Sinal da ONU: -19,8 dBm.')
    expect(textoSinal(null)).toBe('')
  })
})

describe('fotos obrigatórias', () => {
  beforeEach(() => localStorage.clear())

  it('lista o que falta, na ordem; dispensa com motivo conta', () => {
    expect(fotosFaltando(FOTOS_FIBRA, {})).toHaveLength(FOTOS_FIBRA.length)
    const todas = Object.fromEntries(FOTOS_FIBRA.map((f) => [f.chave, null]))
    expect(fotosFaltando(FOTOS_FIBRA, todas)).toEqual([])
    const { 'mac-onu': _, ...semMacOnu } = todas
    expect(fotosFaltando(FOTOS_FIBRA, semMacOnu).map((f) => f.chave)).toEqual(['mac-onu'])
    expect(fotosFaltando(FOTOS_FIBRA, semMacOnu, { 'mac-onu': 'Cliente ausente' })).toEqual([])
  })

  it('escolhe as fotos pela Tarefa', () => {
    expect(fotosDaTarefa(22)).toEqual({ fotos: FOTOS_FIBRA, obrigatorias: true })
    expect(fotosDaTarefa(31).obrigatorias).toBe(true)
    expect(fotosDaTarefa(54).obrigatorias).toBe(true)
    expect(fotosDaTarefa(52)).toEqual({ fotos: FOTOS_DESINSTALACAO, obrigatorias: true })
    expect(fotosDaTarefa(51).fotos).toBe(FOTOS_DESINSTALACAO)
    expect(fotosDaTarefa(21).obrigatorias).toBe(false)
    expect(fotosDaTarefa(57).obrigatorias).toBe(false)
    expect(fotosDaTarefa(undefined).obrigatorias).toBe(false)
  })

  it('texto e armazenamento das dispensas', () => {
    expect(textoDispensas(FOTOS_FIBRA, { 'mac-onu': 'Cliente ausente', 'cto-aberta': 'CTO sem acesso' })).toBe(
      'Fotos não tiradas: CTO aberta (CTO sem acesso); Etiqueta da ONU (Cliente ausente).',
    )
    expect(textoDispensas(FOTOS_FIBRA, {})).toBe('')
    salvarDispensas(10, { 'cto-aberta': 'CTO sem acesso', vazio: ' ' })
    expect(lerDispensas(10)).toEqual({ 'cto-aberta': 'CTO sem acesso' })
    salvarDispensas(10, {})
    expect(lerDispensas(10)).toEqual({})
  })

  it('nome do arquivo com o número da OS', () => {
    expect(nomeArquivoFoto('cto-aberta', '20261105000013', 'x.jpg')).toBe('cto-aberta-20261105000013.jpg')
  })

  it('guarda por OS, inclusive o id da fila', () => {
    salvarFotos(10, { 'cto-aberta': null, 'cto-fechada': 7 })
    expect(lerFotos(10)).toEqual({ 'cto-aberta': null, 'cto-fechada': 7 })
    expect(lerFotos(11)).toEqual({})
    salvarFotos(10, {})
    expect(lerFotos(10)).toEqual({})
  })

  it('foto apagada do chamado volta a faltar', () => {
    const marcadas = { a: 'a.jpg', b: 'b.jpg', fila: 7, antiga: null }
    expect(fotosExcluidas(marcadas, marcadas, new Set(['a.jpg']))).toEqual(['b'])
    // Enviada ou refeita durante a consulta: a lista ainda não tem a nova.
    expect(fotosExcluidas({}, marcadas, new Set())).toEqual([])
    expect(fotosExcluidas({ a: 'velha.jpg' }, { a: 'nova.jpg' }, new Set(['velha.jpg']))).toEqual([])
  })

  it('foto da fila grava o nome; recusada volta a faltar; etapa refeita não muda', () => {
    salvarFotos(10, { a: 7, b: 8, c: 'c.jpg' })
    concluirFotoDaFila(10, 'a', 7, true, 'a.jpg')
    concluirFotoDaFila(10, 'b', 8, false)
    concluirFotoDaFila(10, 'c', 9, true, 'outra.jpg')
    expect(lerFotos(10)).toEqual({ a: 'a.jpg', c: 'c.jpg' })
    concluirFotoDaFila(11, 'a', 7, true, 'a.jpg')
    expect(lerFotos(11)).toEqual({})
  })

  it('nomeia o arquivo pela etapa', () => {
    expect(nomeArquivoFoto('cto-aberta', 55, 'IMG_2026.JPEG')).toBe('cto-aberta-55.jpeg')
    expect(nomeArquivoFoto('mac-onu', 55, 'foto')).toBe('mac-onu-55.jpg')
  })
})

describe('miniaturas das fotos', () => {
  beforeEach(() => localStorage.clear())

  it('guarda por OS e apaga as de OS paradas há mais de 3 dias', () => {
    const dia = 24 * 60 * 60 * 1000
    salvarMiniaturas(1, { 'cto-aberta': 'data:image/jpeg;base64,AAA' }, 0)
    salvarMiniaturas(2, { 'mac-onu': 'data:image/jpeg;base64,BBB' }, 2 * dia)
    expect(lerMiniaturas(1)).toEqual({ 'cto-aberta': 'data:image/jpeg;base64,AAA' })
    salvarMiniaturas(3, { instalacao: 'data:image/jpeg;base64,CCC' }, 4 * dia)
    expect(lerMiniaturas(1)).toEqual({})
    expect(lerMiniaturas(2)).toEqual({ 'mac-onu': 'data:image/jpeg;base64,BBB' })
    salvarMiniaturas(3, {}, 4 * dia)
    expect(lerMiniaturas(3)).toEqual({})
  })

  it('ignora o que não é imagem', () => {
    localStorage.setItem('supersonic-tecnico-fotos-mini-9', JSON.stringify({ em: 1, fotos: { a: 'javascript:x', b: 'data:image/png;base64,Z' } }))
    expect(lerMiniaturas(9)).toEqual({ b: 'data:image/png;base64,Z' })
  })
})

describe('fotos da fibra', () => {
  it('na ordem do serviço: CTO antes do cliente, cada uma com dica e motivos', () => {
    const locais = FOTOS_FIBRA.map((f) => f.local)
    expect(locais.lastIndexOf('cto')).toBeLessThan(locais.indexOf('cliente'))
    for (const foto of [...FOTOS_FIBRA, ...FOTOS_DESINSTALACAO]) {
      expect(foto.dica).not.toBe('')
      expect(foto.motivos.at(-1)).toBe('Outro')
    }
  })
})
