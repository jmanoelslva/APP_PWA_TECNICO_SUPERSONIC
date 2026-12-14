import { describe, expect, it } from 'vitest'
import { lerCoordenadas } from './coordenadas'

describe('lerCoordenadas', () => {
  it('lê o par do Google Maps', () => {
    expect(lerCoordenadas('-9.646655, -36.684574')).toEqual({ lat: -9.646655, lng: -36.684574 })
    expect(lerCoordenadas('-9.646655 -36.684574')).toEqual({ lat: -9.646655, lng: -36.684574 })
  })

  it('lê link com @ e q=', () => {
    expect(lerCoordenadas('https://www.google.com/maps/@-9.6466,-36.6845,19z')).toEqual({ lat: -9.6466, lng: -36.6845 })
    expect(lerCoordenadas('https://maps.google.com/?q=-9.6466,-36.6845')).toEqual({ lat: -9.6466, lng: -36.6845 })
  })

  it('aceita decimal com vírgula', () => {
    expect(lerCoordenadas('-9,646655; -36,684574')).toEqual({ lat: -9.646655, lng: -36.684574 })
  })

  it('recusa texto inválido ou fora da faixa', () => {
    expect(lerCoordenadas('')).toBeNull()
    expect(lerCoordenadas('rua tal, 12')).toBeNull()
    expect(lerCoordenadas('95.1, -36.6')).toBeNull()
    expect(lerCoordenadas('0.0, 0.0')).toBeNull()
  })
})
