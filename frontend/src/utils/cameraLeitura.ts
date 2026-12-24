// Câmera do leitor de etiquetas: a traseira principal, que tem foco automático.

const RESOLUCAO = { width: { ideal: 1920 }, height: { ideal: 1080 } }

/** Traseira de menor número ("camera 0, facing back"); as demais são ultra-angular, macro ou teleobjetiva. */
export function traseiraPrincipal(cameras: Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>[]): string | null {
  const traseiras = cameras
    .filter((c) => c.kind === 'videoinput' && c.deviceId)
    .map((c) => ({ id: c.deviceId, numero: Number(/(\d+), facing back/i.exec(c.label)?.[1] ?? NaN) }))
    .filter((c) => !Number.isNaN(c.numero))
    .sort((a, b) => a.numero - b.numero)
  return traseiras[0]?.id ?? null
}

/** Abre a traseira que o navegador der (libera os nomes) e troca pela principal, se for outra. */
export async function abrirCameraDeLeitura(cancelado: () => boolean): Promise<MediaStream> {
  const padrao = { video: { facingMode: 'environment', ...RESOLUCAO } }
  const stream = await navigator.mediaDevices.getUserMedia(padrao)
  const cameras = await navigator.mediaDevices.enumerateDevices().catch(() => [])
  const principal = traseiraPrincipal(cameras)
  if (cancelado() || !principal || principal === stream.getVideoTracks()[0]?.getSettings().deviceId) return stream
  // O aparelho não abre duas câmeras juntas.
  stream.getTracks().forEach((faixa) => faixa.stop())
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: principal }, ...RESOLUCAO } })
  } catch {
    return navigator.mediaDevices.getUserMedia(padrao)
  }
}
