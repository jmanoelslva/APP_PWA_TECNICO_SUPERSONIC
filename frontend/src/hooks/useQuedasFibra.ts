import { useCallback, useEffect, useMemo, useState } from 'react'
import { listarCpeOffline, motivosOffline, type CpeDto, type DpDto, type ItemProjetoDto, type MotivoOfflineDto } from '../api/client'
import { quedasDeFibra, usuariosParaConferir } from '../utils/quedaFibra'

const PAGINA = 500
const LOTE = 50

interface Leitura {
  cpes: CpeDto[]
  motivos: Map<string, MotivoOfflineDto>
}

/** Quedas por fibra de agora; `ativo` falso (sem permissão de Clientes offline) não consulta nada. */
export function useQuedasFibra(dps: DpDto[] | null, itens: ItemProjetoDto[], ativo: boolean) {
  const [leitura, setLeitura] = useState<Leitura | null>(null)
  const [situacao, setSituacao] = useState<'lendo' | 'pronto' | 'erro'>('lendo')

  const ler = useCallback(async () => {
    if (!ativo || !dps) return
    setSituacao('lendo')
    try {
      const cpes: CpeDto[] = []
      let total = 1
      while (cpes.length < total) {
        const pagina = await listarCpeOffline({ start: cpes.length, limit: PAGINA })
        cpes.push(...pagina.results)
        total = pagina.results.length > 0 ? pagina.total : 0
      }
      const usuarios = usuariosParaConferir(cpes, dps)
      const motivos = new Map<string, MotivoOfflineDto>()
      for (let i = 0; i < usuarios.length; i += LOTE) {
        for (const m of (await motivosOffline(usuarios.slice(i, i + LOTE))).results) motivos.set(m.username, m)
      }
      setLeitura({ cpes, motivos })
      setSituacao('pronto')
    } catch {
      setSituacao('erro')
    }
  }, [ativo, dps])

  useEffect(() => {
    void ler()
  }, [ler])

  const quedas = useMemo(
    () => (leitura && dps ? quedasDeFibra(leitura.cpes, dps, leitura.motivos, itens) : []),
    [leitura, dps, itens],
  )
  return { quedas, situacao, ler }
}
