export const FORMATO_NOME_CTO = '{sigla}-CTO{hub}.{numero}'

/** "SPE-CTO1.3" → { sigla: 'SPE', hub: 1, numero: 3 }; null fora do formato. */
export function partesDoNome(nome: string | null | undefined, formato = FORMATO_NOME_CTO) {
  const grupos = { sigla: '([A-Z0-9]{2,6})', hub: '(\\d{1,2})', numero: '(\\d{1,2})' }
  const ordem: (keyof typeof grupos)[] = []
  const padrao = formato
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace(/\{(sigla|hub|numero)\}/g, (_, chave: keyof typeof grupos) => {
      ordem.push(chave)
      return grupos[chave]
    })
  const achado = new RegExp(`^${padrao}$`).exec((nome ?? '').trim().toUpperCase())
  if (!achado || ordem.length !== 3) return null
  const valor = (chave: keyof typeof grupos) => achado[ordem.indexOf(chave) + 1]
  return { sigla: valor('sigla'), hub: Number(valor('hub')), numero: Number(valor('numero')) }
}

export function montarNome(formato: string, sigla: string, hub: number, numero: number) {
  return formato.replace('{sigla}', sigla).replace('{hub}', String(hub)).replace('{numero}', String(numero))
}
