/** Abas como app nativo: Início na base, só a aba atual acima. Voltar de qualquer aba vai ao Início. */
export type PassoAba =
  | { tipo: 'nada' }
  | { tipo: 'empilhar'; para: string }
  | { tipo: 'trocar'; para: string }
  | { tipo: 'voltar'; delta: number; depois?: string }

export function passoAba(destino: string, caminhoAtual: string, idx: number, idxInicio: number | null): PassoAba {
  const inicioPorBaixo = idxInicio !== null && idxInicio < idx
  if (destino === '/') {
    if (caminhoAtual === '/') return { tipo: 'nada' }
    return inicioPorBaixo ? { tipo: 'voltar', delta: idxInicio - idx } : { tipo: 'trocar', para: '/' }
  }
  if (caminhoAtual === destino) return { tipo: 'nada' }
  if (caminhoAtual === '/') return { tipo: 'empilhar', para: destino }
  // Outra aba (ou tela aberta dela): desce até logo acima do Início e troca.
  if (inicioPorBaixo && idxInicio + 1 < idx) return { tipo: 'voltar', delta: idxInicio + 1 - idx, depois: destino }
  return { tipo: 'trocar', para: destino }
}

/** Posição da entrada atual no histórico (gravada pelo React Router). */
export function idxHistorico(): number {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' ? idx : 0
}

// Telas das abas: sem botão Voltar.
const RAIZES = ['/', '/suporte', '/conexao', '/onu']
const DO_MENU = /^\/(ferramentas\/.|estoque(\/setor)?$|rompimentos$|sinal|preventivas$|indicadores|auditoria|log-controllr|suportes-fechados|permissoes|backup)/

/** Destino do Voltar quando a tela foi aberta direto (aviso ou link); null = tela de aba. */
export function telaAnterior(caminho: string): string | null {
  if (RAIZES.includes(caminho)) return null
  if (DO_MENU.test(caminho)) return '/ferramentas'
  if (caminho === '/preventivas/detalhe') return '/preventivas'
  if (/^\/(rota$|(apoio|os|suporte)\/[^/]+$)/.test(caminho)) return '/suporte'
  const acima = /^(\/rompimentos(?:\/[^/]+(?=\/))?|\/os\/[^/]+(?=\/)|\/ficha\/cto\/[^/]+(?=\/))\//.exec(caminho)
  return acima ? acima[1] : '/'
}
