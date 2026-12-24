// Datas e nomes curtos das telas de campo.

import { dataParaFormatoServidor } from './formatacao'
import { primeiroNome } from './mensagensCliente'

export const hojeServidor = () => dataParaFormatoServidor(new Date()).slice(0, 10)

/** "2026-12-18 09:12:00" → "18/12". */
export const diaCurto = (quando: string) => `${quando.slice(8, 10)}/${quando.slice(5, 7)}`
export const horaCurta = (quando: string) => quando.slice(11, 16)
export const nomeCurto = (nome: string | null | undefined) => primeiroNome(nome) || 'Sem técnico'

/** "2h10", "45 min". */
export function duracaoCurta(segundos: number): string {
  const minutos = Math.max(1, Math.round(segundos / 60))
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  if (h >= 48) return `${Math.round(h / 24)} dias`
  return `${h}h${String(minutos % 60).padStart(2, '0')}`
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

/** "2026-12-18…" → "Dezembro"; de outro ano, "Dezembro de 2025". */
export function mesExtenso(quando: string, agora = new Date()): string {
  const mes = MESES[Number(quando.slice(5, 7)) - 1] ?? ''
  return quando.slice(0, 4) === String(agora.getFullYear()) ? mes : `${mes} de ${quando.slice(0, 4)}`
}
