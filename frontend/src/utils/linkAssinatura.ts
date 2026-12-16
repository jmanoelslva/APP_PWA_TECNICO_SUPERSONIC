// A página de assinatura do Controllr aceita sign_info = base64({sign_code, client_doc1}) e pula a etapa de verificação.

/** Link de assinatura com código e 6 primeiros dígitos do documento; sem os dois, o link original. */
export function linkAssinaturaPreenchido(link: string, doc: string | null | undefined, codigo: unknown): string {
  const digitos = (doc ?? '').replace(/\D/g, '')
  const code = codigo == null ? '' : String(codigo).trim()
  if (digitos.length < 6 || !code) return link
  const info = btoa(JSON.stringify({ sign_code: code, client_doc1: digitos.slice(0, 6) }))
  return `${link}${link.includes('?') ? '&' : '?'}sign_info=${encodeURIComponent(info)}`
}
