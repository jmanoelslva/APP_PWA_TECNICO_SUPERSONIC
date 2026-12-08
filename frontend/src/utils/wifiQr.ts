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
  if (i < 0) return { rede: '', senha: valor }
  // Só o espaço do separador sai: a senha pode ter espaço nas pontas.
  const resto = valor.slice(i + 1)
  return { rede: valor.slice(0, i).trim(), senha: resto.startsWith(' ') ? resto.slice(1) : resto }
}

export function juntarWifi(rede: string, senha: string): string {
  const r = rede.trim()
  if (!senha) return r ? `${r} |` : ''
  // Sem SSID e senha com "|": barra na frente, senão a leitura separaria a senha.
  if (!r) return senha.includes('|') ? `| ${senha}` : senha
  return `${r} | ${senha}`
}

export function mensagemWifi(rede: string, senha?: string | null): string {
  const linhas = ['Dados do seu Wi-Fi:', `Rede: ${rede}`]
  if (senha) linhas.push(`Senha: ${senha}`)
  return linhas.join('\n')
}
