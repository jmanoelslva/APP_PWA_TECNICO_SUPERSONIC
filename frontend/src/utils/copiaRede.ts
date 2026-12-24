// Cópia da Rede óptica no aparelho, para abrir sem internet. Sai ao deslogar, ao perder a permissão ou em 7 dias.

import type { DpDto, ProjetoRedeResponse } from '../api/client'

const CHAVE_PROJETO = 'supersonic-rede-copia-projeto'
const CHAVE_CTOS = 'supersonic-rede-copia-ctos'
const VALIDADE_MS = 7 * 24 * 3600_000

export interface Copia<T> {
  em: number
  dados: T
}

function gravar(chave: string, dados: unknown): void {
  try {
    localStorage.setItem(chave, JSON.stringify({ em: Date.now(), dados }))
  } catch {
    // sem espaço: segue sem a cópia
  }
}

function ler<T>(chave: string): Copia<T> | null {
  try {
    const copia = JSON.parse(localStorage.getItem(chave) ?? 'null') as Copia<T> | null
    if (!copia) return null
    if (Date.now() - copia.em <= VALIDADE_MS) return copia
    localStorage.removeItem(chave)
  } catch {
    // cópia ilegível = sem cópia
  }
  return null
}

export const guardarProjeto = (resposta: ProjetoRedeResponse) => gravar(CHAVE_PROJETO, resposta)
export const guardarCtos = (dps: DpDto[]) => gravar(CHAVE_CTOS, dps)
export const copiaDoProjeto = () => ler<ProjetoRedeResponse>(CHAVE_PROJETO)
export const copiaDasCtos = () => ler<DpDto[]>(CHAVE_CTOS)

export function apagarCopiaRede(): void {
  try {
    localStorage.removeItem(CHAVE_PROJETO)
    localStorage.removeItem(CHAVE_CTOS)
  } catch {
    // sem armazenamento: nada a apagar
  }
}
