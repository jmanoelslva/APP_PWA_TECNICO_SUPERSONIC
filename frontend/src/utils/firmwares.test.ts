import { describe, expect, it } from 'vitest'
import type { FirmwareItem } from '../api/client'
import { buscarFirmwares, destinosPara, existePasta, formatarTamanho, itensDaPasta, nomeValido, selosDe, totalEncontrado } from './firmwares'

const ITENS: FirmwareItem[] = [
  { caminho: 'Datacom', pasta: true },
  { caminho: 'Datacom/DM956', pasta: true },
  { caminho: 'Datacom/DM956/v3.10.0.bin', pasta: false, tamanho: 10, modificado: 1 },
  { caminho: 'Datacom/DM956/v3.4.0.bin', pasta: false, tamanho: 10, modificado: 1 },
  { caminho: 'Datacom/leia.txt', pasta: false, tamanho: 1, modificado: 1 },
  { caminho: 'Intelbras', pasta: true },
]

describe('firmwares', () => {
  it('lista a pasta com pastas antes e números em ordem natural', () => {
    expect(itensDaPasta(ITENS, '').map((i) => [i.nome, i.qtd])).toEqual([['Datacom', 2], ['Intelbras', 0]])
    expect(itensDaPasta(ITENS, 'Datacom').map((i) => i.nome)).toEqual(['DM956', 'leia.txt'])
    expect(itensDaPasta(ITENS, 'Datacom/DM956').map((i) => i.nome)).toEqual(['v3.4.0.bin', 'v3.10.0.bin'])
  })

  it('busca pastas e arquivos, por todas as palavras, sem acento', () => {
    expect(buscarFirmwares(ITENS, 'dm956 3.4').map((i) => i.caminho)).toEqual(['Datacom/DM956/v3.4.0.bin'])
    expect(buscarFirmwares(ITENS, 'DÁTACOM').map((i) => i.caminho)).toEqual([
      'Datacom', 'Datacom/leia.txt', 'Datacom/DM956/v3.4.0.bin', 'Datacom/DM956/v3.10.0.bin',
    ])
    expect(totalEncontrado(buscarFirmwares(ITENS, 'datacom'))).toBe('1 pasta e 3 firmwares')
    expect(buscarFirmwares(ITENS, '  ')).toEqual([])
  })

  it('selos pelo nome e destinos para mover', () => {
    expect(selosDe('Datacom_DM956_v3.4.0_BETA.bin')).toEqual(['beta'])
    expect(selosDe('Intelbras_GF1200_v1.10.6_INTERMEDIARIO.bin')).toEqual(['intermediario'])
    expect(selosDe('Alphabeta_v1.bin')).toEqual([])
    const [datacom] = itensDaPasta(ITENS, '')
    expect(destinosPara(ITENS, datacom)).toEqual(['Intelbras'])
    expect(destinosPara(ITENS, itensDaPasta(ITENS, 'Datacom/DM956')[0])).toEqual(['', 'Datacom', 'Intelbras'])
  })

  it('confere pasta, tamanho e nome', () => {
    expect(existePasta(ITENS, '')).toBe(true)
    expect(existePasta(ITENS, 'Datacom/X')).toBe(false)
    expect(formatarTamanho(900)).toBe('900 B')
    expect(formatarTamanho(5 * 1024 * 1024 + 300_000)).toBe('5,3 MB')
    expect(formatarTamanho(48 * 1024 * 1024)).toBe('48 MB')
    expect(nomeValido('V3.2 (PPPoE).bin')).toBe(true)
    expect(nomeValido('a/b')).toBe(false)
    expect(nomeValido('.oculto')).toBe(false)
  })
})
