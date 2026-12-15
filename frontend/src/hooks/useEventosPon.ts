import { useEffect, useState } from 'react'
import { motivosOffline, type CpeDto, type MotivoOfflineDto } from '../api/client'
import { eventosPon, offlineRecentes, type EventoPon } from '../utils/eventosPon'

const LOTE = 50

/** Quedas em massa por PON entre os offline; só consulta quem caiu na última hora. Falha = nenhum. */
export function useEventosPon(cpes: CpeDto[] | null): EventoPon[] {
  const [eventos, setEventos] = useState<EventoPon[]>([])

  useEffect(() => {
    let cancelado = false
    const recentes = cpes ? offlineRecentes(cpes) : []
    if (recentes.length === 0) {
      setEventos([])
      return
    }
    const usernames = recentes.map((c) => c.username!)
    const lotes = Array.from({ length: Math.ceil(usernames.length / LOTE) }, (_, i) => usernames.slice(i * LOTE, (i + 1) * LOTE))
    Promise.all(lotes.map((lote) => motivosOffline(lote).then((r) => r.results).catch(() => [] as MotivoOfflineDto[])))
      .then((partes) => {
        if (!cancelado) setEventos(eventosPon(recentes, new Map(partes.flat().map((d) => [d.username, d]))))
      })
    return () => {
      cancelado = true
    }
  }, [cpes])

  return eventos
}
