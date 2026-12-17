import { describe, expect, it } from 'vitest'
import type { FirmwareItem } from '../api/client'
import { buscarFirmwares, existePasta, formatarTamanho, itensDaPasta, nomeValido } from './firmwares'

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

  it('busca só arquivos, por todas as palavras, sem acento', () => {
    expect(buscarFirmwares(ITENS, 'dm956 3.4').map((i) => i.caminho)).toEqual(['Datacom/DM956/v3.4.0.bin'])
    expect(buscarFirmwares(ITENS, 'DÁTACOM').length).toBe(3)
    expect(buscarFirmwares(ITENS, '  ')).toEqual([])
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
