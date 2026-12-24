/** Rascunho da finalização, apagado ao finalizar. */
export const PREFIXO_RASCUNHO = 'supersonic-tecnico-rascunho-'

export function lerRascunhoFinalizacao(osPk: number): string {
  try {
    return localStorage.getItem(PREFIXO_RASCUNHO + osPk) ?? ''
  } catch {
    return ''
  }
}

/** Ao sair pelo botão: o texto de um técnico não aparece para o próximo. */
export function limparRascunhosFinalizacao(): void {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIXO_RASCUNHO)).forEach((k) => localStorage.removeItem(k))
  } catch {
    // sem armazenamento
  }
}

export function salvarRascunhoFinalizacao(osPk: number, texto: string): void {
  try {
    if (texto.trim()) localStorage.setItem(PREFIXO_RASCUNHO + osPk, texto)
    else localStorage.removeItem(PREFIXO_RASCUNHO + osPk)
  } catch {
    // sem armazenamento: vale só nesta tela
  }
}
