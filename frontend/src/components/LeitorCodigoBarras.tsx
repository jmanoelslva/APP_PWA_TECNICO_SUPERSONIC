import { useEffect, useRef, useState } from 'react'
import { LuScanQrCode, LuX } from 'react-icons/lu'
import './LeitorCodigoBarras.css'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { abrirCameraDeLeitura } from '../utils/cameraLeitura'

interface Props {
  onDetectado: (valor: string) => void
  onFechar: () => void
}

// Code128/Code39 nas etiquetas antigas, QR nas novas. Sem EAN/UPC: é o código do produto, igual em todas as unidades.
const FORMATOS_SUPORTADOS = ['qr_code', 'code_128', 'code_39', 'codabar', 'itf']

const INTERVALO_LEITURA_MS = 300

/** Leitor pela Barcode Detection API nativa; sem suporte, só avisa. */
export default function LeitorCodigoBarras({ onDetectado, onFechar }: Props) {
  // "Voltar" do celular fecha a janela.
  useFecharComVoltar(true, onFechar)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const suportado = typeof window !== 'undefined' && !!window.BarcodeDetector

  useEffect(() => {
    if (!suportado) return

    let cancelado = false
    let jaDetectado = false
    let temporizador: ReturnType<typeof setInterval> | null = null
    const detector = new BarcodeDetector({ formats: FORMATOS_SUPORTADOS })

    async function iniciar() {
      try {
        const stream = await abrirCameraDeLeitura(() => cancelado)
        if (cancelado) {
          stream.getTracks().forEach((faixa) => faixa.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }
        temporizador = setInterval(async () => {
          if (!videoRef.current || jaDetectado) return
          try {
            const codigos = await detector.detect(videoRef.current)
            if (codigos.length > 0 && !cancelado && !jaDetectado) {
              jaDetectado = true
              onDetectado(codigos[0].rawValue)
            }
          } catch {
            // Um frame ruim de vez em quando não é motivo para parar de tentar.
          }
        }, INTERVALO_LEITURA_MS)
      } catch (excecao) {
        if (cancelado) return
        const negada = excecao instanceof DOMException && excecao.name === 'NotAllowedError'
        setErro(negada ? 'Permissão de câmera negada. Habilite o acesso à câmera para o navegador e tente novamente.' : 'Não foi possível acessar a câmera.')
      }
    }

    iniciar()

    return () => {
      cancelado = true
      if (temporizador) clearInterval(temporizador)
      streamRef.current?.getTracks().forEach((faixa) => faixa.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suportado])

  return (
    <div className="leitor-codigo-fundo">
      <div className="leitor-codigo-topo">
        <span>
          <LuScanQrCode size={20} /> Ler código de barras/QR
        </span>
        <button type="button" className="leitor-codigo-fechar" onClick={onFechar} aria-label="Fechar leitor">
          <LuX size={22} />
        </button>
      </div>

      {!suportado && (
        <div className="leitor-codigo-aviso">
          <p>Este navegador não é compatível com leitura de código pela câmera.</p>
          <button className="botao botao-secundario" onClick={onFechar}>Fechar</button>
        </div>
      )}

      {suportado && erro && (
        <div className="leitor-codigo-aviso">
          <p>{erro}</p>
          <button className="botao botao-secundario" onClick={onFechar}>Fechar</button>
        </div>
      )}

      {suportado && !erro && (
        <>
          <video ref={videoRef} className="leitor-codigo-video" muted playsInline />
          <p className="leitor-codigo-dica">Aponte a câmera para o código na etiqueta do equipamento.</p>
        </>
      )}
    </div>
  )
}
