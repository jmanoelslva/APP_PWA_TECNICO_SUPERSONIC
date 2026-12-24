import { beforeEach, expect, it, vi } from 'vitest'
import { buscarCpe, buscarHistoricoSinal, buscarOnu, listarDps, type DpDto, type ItemProjetoDto } from '../api/client'
import { caminhoDaCto, caminhoDoCliente, camposSemDado, splittersDaCto } from './caminhoOptico'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  buscarCpe: vi.fn(), buscarOnu: vi.fn(), buscarHistoricoSinal: vi.fn(), listarDps: vi.fn(),
}))

const dp = { pk: 1, name: 'SPE-CTO-8.3', limite: 16 } as DpDto
const spl = (nome: string, descricao: string) => ({ tipo: 'ponto', pasta: 'SPLITTER_1_NIVEL', nome, descricao, coords: [[0, 0]] }) as unknown as ItemProjetoDto
const itens = [spl('SPE-SPL-H01', 'SPLITTER 1:8'), spl('SPE-SPL-H08', 'ref: H08\nSPLITTER 1:16'), spl('SPE-SPL-H06', '')]

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(listarDps).mockResolvedValue({ success: true, results: [dp] })
  vi.mocked(buscarHistoricoSinal).mockResolvedValue({ pon: { tx: 5.2 } } as never)
})

it('splitter 1 do ramal no projeto e splitter 2 pela capacidade da CTO', () => {
  expect(splittersDaCto('SPE-CTO-8.3', [dp], itens)).toEqual({ splitter1: '1:16', splitter2: '1:16' })
  expect(splittersDaCto('SPE-CTO-6.1', [], itens)).toEqual({ splitter1: null, splitter2: null })
  expect(splittersDaCto(null, [], itens)).toEqual({ splitter1: null, splitter2: null })
})

it('cliente: sinal, distância e TX do Coletor quando o Controllr não tem', async () => {
  vi.mocked(buscarCpe).mockResolvedValue({ success: true, results: [{ pk: 9, username: 'ana', dp_name: 'SPE-CTO-8.3' }] })
  vi.mocked(buscarOnu).mockResolvedValue({ success: true, results: [{ sn: 'X', omddm_rx_power: -21.4, distance: 2.3 }] })
  const { cto, caminho } = await caminhoDoCliente(9, Promise.resolve(itens))
  expect(cto).toBe('SPE-CTO-8.3')
  expect(caminho).toEqual({ potenciaOlt: 5.2, distanciaKm: 2.3, lido: -21.4, splitter1: '1:16', splitter2: '1:16' })
  expect(camposSemDado(caminho, true)).toEqual([])
})

it('cliente sem ONU: nada é inventado', async () => {
  vi.mocked(buscarCpe).mockResolvedValue({ success: true, results: [{ pk: 9, username: 'ana' }] })
  vi.mocked(buscarOnu).mockResolvedValue({ success: true, results: [] })
  const { caminho } = await caminhoDoCliente(9, Promise.reject(new Error('sem projeto')))
  expect(camposSemDado(caminho, true)).toHaveLength(5)
})

it('CTO: distância do primeiro cliente medido, sem usar o sinal dele', async () => {
  vi.mocked(buscarCpe).mockResolvedValue({ success: true, results: [{ username: 'a' }, { username: 'b' }] })
  vi.mocked(buscarOnu)
    .mockResolvedValueOnce({ success: true, results: [{ sn: 'A', distance: 0 }] })
    .mockResolvedValueOnce({ success: true, results: [{ sn: 'B', distance: 1.7, omddm_rx_power: -20 }] })
  expect(await caminhoDaCto(dp, Promise.resolve(itens))).toMatchObject({ distanciaKm: 1.7, lido: null })
})
