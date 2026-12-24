// Teste rápido até o servidor do app: tempo de resposta, variação e consultas sem resposta.

export const AMOSTRAS = 20
const INTERVALO_MS = 150
const LIMITE_MS = 3000

export interface ResultadoConexao {
  nivel: 'boa' | 'alerta' | 'critica'
  titulo: string
  orientacao: string
  mediana: number | null
  variacao: number | null
  semResposta: number
  total: number
}

/** Uma consulta por vez; null = sem resposta. A primeira só abre a conexão e não entra na conta. */
export async function medirConexao(sinal: AbortSignal, aoMedir: (feitas: number) => void): Promise<(number | null)[]> {
  await medir(sinal)
  const amostras: (number | null)[] = []
  while (amostras.length < AMOSTRAS && !sinal.aborted) {
    amostras.push(await medir(sinal))
    if (sinal.aborted) break
    aoMedir(amostras.length)
    await new Promise((r) => setTimeout(r, INTERVALO_MS))
  }
  return amostras
}

async function medir(sinal: AbortSignal): Promise<number | null> {
  const controle = new AbortController()
  const cancelar = () => controle.abort()
  sinal.addEventListener('abort', cancelar)
  const limite = setTimeout(cancelar, LIMITE_MS)
  const inicio = performance.now()
  try {
    const resposta = await fetch('/api/health', { cache: 'no-store', signal: controle.signal })
    await resposta.text()
    return resposta.ok ? performance.now() - inicio : null
  } catch {
    return null
  } finally {
    clearTimeout(limite)
    sinal.removeEventListener('abort', cancelar)
  }
}

export function resumirConexao(amostras: (number | null)[]): ResultadoConexao {
  const total = amostras.length
  const tempos = amostras.filter((t): t is number => t != null)
  const semResposta = total - tempos.length
  if (tempos.length === 0) {
    return {
      nivel: 'critica', titulo: 'Sem resposta do servidor', mediana: null, variacao: null, semResposta, total,
      orientacao: 'Verificar se o aparelho está com internet e repetir o teste.',
    }
  }
  const ordenados = [...tempos].sort((a, b) => a - b)
  const meio = Math.floor(ordenados.length / 2)
  const mediana = Math.round(ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2)
  // Média da diferença entre respostas seguidas (jitter).
  const saltos = tempos.slice(1).map((t, i) => Math.abs(t - tempos[i]))
  const variacao = saltos.length ? Math.round(saltos.reduce((a, b) => a + b, 0) / saltos.length) : null
  const base = { mediana, variacao, semResposta, total }
  if (semResposta >= 2 || mediana > 200 || (variacao ?? 0) > 100) {
    return { ...base, nivel: 'critica', titulo: 'Conexão ruim', orientacao: 'Repetir perto do roteador. Se melhorar, verificar o Wi-Fi; se continuar, verificar o sinal da ONU e a conexão.' }
  }
  if (semResposta === 1 || mediana > 80 || (variacao ?? 0) > 30) {
    return { ...base, nivel: 'alerta', titulo: 'Conexão instável', orientacao: 'Repetir perto do roteador. Se melhorar, verificar o Wi-Fi.' }
  }
  return { ...base, nivel: 'boa', titulo: 'Conexão boa', orientacao: 'Para medir a velocidade, use o Speedtest ou o SIMET.' }
}
