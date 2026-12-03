// QR do Wi-Fi (WIFI:T:WPA;S:<rede>;P:<senha>;;) e texto para WhatsApp.

/** \ ; , " e : precisam de barra antes, pela especificação do formato. */
function escapar(valor: string): string {
  return valor.replace(/([\\;,":])/g, '\\$1')
}

export function textoQrWifi(rede: string, senha?: string | null): string {
  const s = escapar(rede)
  if (!senha) return `WIFI:T:nopass;S:${s};;`
  return `WIFI:T:WPA;S:${s};P:${escapar(senha)};;`
}

/** Campo único "SSID | SENHA" (senha do Wi-Fi no Controllr). Sem "|", o texto todo é a senha (cadastro antigo). */
export function separarWifi(texto?: string | null): { rede: string; senha: string } {
  const valor = texto ?? ''
  const i = valor.indexOf('|')
  if (i < 0) return { rede: '', senha: valor.trim() }
  return { rede: valor.slice(0, i).trim(), senha: valor.slice(i + 1).trim() }
}

export function juntarWifi(rede: string, senha: string): string {
  const r = rede.trim()
  const s = senha.trim()
  return r ? `${r} | ${s}`.trimEnd() : s
}

export function mensagemWifi(rede: string, senha?: string | null): string {
  const linhas = ['Dados do seu Wi-Fi:', `Rede: ${rede}`]
  if (senha) linhas.push(`Senha: ${senha}`)
  return linhas.join('\n')
}
