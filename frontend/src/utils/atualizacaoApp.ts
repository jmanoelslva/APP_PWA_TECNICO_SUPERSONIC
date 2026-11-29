/** Versão nova: recarrega na hora logo após abrir/voltar ao app; depois, na próxima troca de tela. Chunk que falha recarrega na hora. */

// Até quanto tempo depois de abrir ou voltar ao app a versão nova entra sem esperar troca de tela.
export const JANELA_RECARGA_IMEDIATA_MS = 15_000
// Procura de versão nova com o app na tela.
export const INTERVALO_VERIFICACAO_MS = 5 * 60_000

let versaoNova = false
let recarregando = false
let ativoDesde = Date.now()

function recarregar(): void {
  if (recarregando) return
  recarregando = true
  window.location.reload()
}

function campoEmUso(): boolean {
  const ativo = document.activeElement
  return !!ativo && (ativo.matches('input, textarea, select') || (ativo as HTMLElement).isContentEditable)
}

/** Recarregar já: app aberto há pouco e ninguém digitando. */
export function deveRecarregarJa(agora: number, desde: number, digitando: boolean): boolean {
  return !digitando && agora - desde < JANELA_RECARGA_IMEDIATA_MS
}

/** Chamado a cada troca de tela (App.tsx): aplica a versão nova, se houver. */
export function aplicarVersaoNovaSePreciso(): void {
  if (versaoNova) recarregar()
}

export function iniciarAtualizacaoApp(): void {
  // Arquivo de tela (import dinâmico) que não existe mais: versão velha.
  window.addEventListener('vite:preloadError', (evento) => {
    evento.preventDefault()
    recarregar()
  })

  if (!('serviceWorker' in navigator)) return
  // Sem controlador = primeira instalação: o SW assumir não é versão nova.
  const jaTinhaVersao = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!jaTinhaVersao) return
    versaoNova = true
    if (deveRecarregarJa(Date.now(), ativoDesde, campoEmUso())) recarregar()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    ativoDesde = Date.now()
    aplicarVersaoNovaSePreciso()
  })
}
