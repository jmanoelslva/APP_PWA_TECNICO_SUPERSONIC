import { describe, expect, it } from 'vitest'
import { linkAssinaturaPreenchido } from './linkAssinatura'

const LINK = 'https://exemplo.test/sign/c?sd=abc%3D%3D'

describe('linkAssinaturaPreenchido', () => {
  it('acrescenta sign_info com código e 6 dígitos do documento', () => {
    const url = new URL(linkAssinaturaPreenchido(LINK, '123.456.789-00', 100000))
    expect(url.searchParams.get('sd')).toBe('abc==')
    expect(JSON.parse(atob(url.searchParams.get('sign_info') ?? ''))).toEqual({ sign_code: '100000', client_doc1: '123456' })
  })

  it('sem documento ou código, devolve o link original', () => {
    expect(linkAssinaturaPreenchido(LINK, null, 100000)).toBe(LINK)
    expect(linkAssinaturaPreenchido(LINK, '123.456.789-00', null)).toBe(LINK)
    expect(linkAssinaturaPreenchido(LINK, '12345', 1)).toBe(LINK)
  })
})
