import { afterEach, describe, expect, it, vi } from 'vitest'
import { abrirCameraDeLeitura, traseiraPrincipal } from './cameraLeitura'

const cam = (deviceId: string, label: string) => ({ deviceId, label, kind: 'videoinput' as const })
const GALAXY = [cam('f1', 'camera 1, facing front'), cam('f3', 'camera 3, facing front'), cam('b2', 'camera 2, facing back'), cam('b0', 'camera 0, facing back')]

function simular(cameras: unknown[], falha?: string) {
  const parar = vi.fn()
  const abrir = vi.fn(async ({ video }: { video: { deviceId?: { exact: string } } }) => {
    const id = video.deviceId?.exact ?? 'b2'
    if (video.deviceId && id === falha) throw new Error('ocupada')
    return { id, getTracks: () => [{ stop: parar }], getVideoTracks: () => [{ getSettings: () => ({ deviceId: id }) }] }
  })
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: abrir, enumerateDevices: async () => cameras } })
  return { abrir, parar }
}

afterEach(() => vi.unstubAllGlobals())

describe('câmera do leitor', () => {
  it('escolhe a traseira de menor número', () => {
    expect(traseiraPrincipal(GALAXY)).toBe('b0')
    expect(traseiraPrincipal([cam('x', 'camera2 10, facing back'), cam('y', 'camera2 2, facing back')])).toBe('y')
  })

  it('sem nome reconhecido não escolhe', () => {
    expect(traseiraPrincipal([cam('a', ''), cam('b', 'Webcam')])).toBeNull()
  })

  it('troca a ultra-angular pela principal e solta a primeira', async () => {
    const { parar } = simular(GALAXY)
    expect(await abrirCameraDeLeitura(() => false)).toMatchObject({ id: 'b0' })
    expect(parar).toHaveBeenCalledOnce()
  })

  it('principal recusada: volta para a que o navegador deu', async () => {
    simular(GALAXY, 'b0')
    expect(await abrirCameraDeLeitura(() => false)).toMatchObject({ id: 'b2' })
  })

  it('leitor fechado durante a abertura não troca de câmera', async () => {
    const { abrir } = simular(GALAXY)
    await abrirCameraDeLeitura(() => true)
    expect(abrir).toHaveBeenCalledOnce()
  })
})
