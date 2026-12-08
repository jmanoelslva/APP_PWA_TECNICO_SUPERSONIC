import { describe, expect, it } from 'vitest'
import { juntarWifi, mensagemWifi, separarWifi, textoQrWifi } from './wifiQr'

describe('separarWifi', () => {
  it('SSID | SENHA', () => {
    expect(separarWifi('CASA_5G | senha123')).toEqual({ rede: 'CASA_5G', senha: 'senha123' })
  })
  it('senha pode conter |', () => {
    expect(separarWifi('Casa|a|b')).toEqual({ rede: 'Casa', senha: 'a|b' })
  })
  it('sem | é só senha (cadastro antigo)', () => {
    expect(separarWifi('senha123')).toEqual({ rede: '', senha: 'senha123' })
    expect(separarWifi(null)).toEqual({ rede: '', senha: '' })
  })
  it('juntar', () => {
    expect(juntarWifi('Casa', 'abc')).toBe('Casa | abc')
    expect(juntarWifi('', 'abc')).toBe('abc')
    expect(juntarWifi('Casa', '')).toBe('Casa |')
    expect(separarWifi('Casa |')).toEqual({ rede: 'Casa', senha: '' })
  })
  it('sem SSID e senha com | volta inteira', () => {
    expect(juntarWifi('', 'casa|2024')).toBe('| casa|2024')
    expect(separarWifi(juntarWifi('', 'casa|2024'))).toEqual({ rede: '', senha: 'casa|2024' })
  })
  it('mantém espaço nas pontas da senha', () => {
    expect(separarWifi(juntarWifi('Casa', ' abc '))).toEqual({ rede: 'Casa', senha: ' abc ' })
    expect(separarWifi(juntarWifi('', ' abc '))).toEqual({ rede: '', senha: ' abc ' })
  })
})

describe('textoQrWifi', () => {
  it('rede com senha', () => {
    expect(textoQrWifi('Casa_5G', 'senha123')).toBe('WIFI:T:WPA;S:Casa_5G;P:senha123;;')
  })
  it('escapa os caracteres especiais', () => {
    expect(textoQrWifi('Rede;1', 'a:b,c"d\\e')).toBe('WIFI:T:WPA;S:Rede\\;1;P:a\\:b\\,c\\"d\\\\e;;')
  })
  it('rede aberta', () => {
    expect(textoQrWifi('Visitantes', '')).toBe('WIFI:T:nopass;S:Visitantes;;')
  })
})

describe('mensagemWifi', () => {
  it('nome e senha em linhas', () => {
    expect(mensagemWifi('Casa', '123')).toBe('Dados do seu Wi-Fi:\nRede: Casa\nSenha: 123')
  })
})
