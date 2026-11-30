// Histórico de sinal do Coletor de OLTs: estatísticas, queda brusca e traçado do gráfico (regras puras).

export interface Ponto {
  /** ms desde 1970 */
  t: number
  v: number
}

export function paraPontos(serie: [string, number][] | undefined): Ponto[] {
  return (serie ?? [])
    .map(([iso, v]) => ({ t: Date.parse(iso), v }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t)
}

export function estatisticas(pontos: Ponto[]): { media: number; pior: number; melhor: number } | null {
  if (!pontos.length) return null
  let soma = 0
  let pior = Infinity
  let melhor = -Infinity
  for (const { v } of pontos) {
    soma += v
    pior = Math.min(pior, v)
    melhor = Math.max(melhor, v)
  }
  return { media: soma / pontos.length, pior, melhor }
}

function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b)
  const meio = Math.floor(ordenados.length / 2)
  return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2
}

export interface QuedaBrusca {
  quando: number
  antes: number
  depois: number
  diferenca: number
}

/** Degrau para pior de `limiarDb` ou mais que continua até o fim (fibra dobrada, conector, emenda).
 *  Compara a mediana de `janela` pontos antes e depois de cada ponto; queda que voltou não conta. */
export function quedaBrusca(pontos: Ponto[], limiarDb = 3, janela = 6): QuedaBrusca | null {
  if (pontos.length < janela * 2) return null
  const valores = pontos.map((p) => p.v)
  const final = mediana(valores.slice(-janela))
  let melhor: (QuedaBrusca & { i: number }) | null = null
  for (let i = janela; i <= valores.length - janela; i++) {
    const antes = mediana(valores.slice(i - janela, i))
    const depois = mediana(valores.slice(i, i + janela))
    const diferenca = antes - depois
    if (diferenca < limiarDb || Math.abs(final - depois) > 1) continue
    if (!melhor || diferenca > melhor.diferenca) melhor = { quando: pontos[i].t, antes, depois, diferenca, i }
  }
  if (!melhor) return null
  // Medianas empatam perto do degrau: a hora é a do primeiro ponto já no nível novo.
  const { antes, depois, diferenca } = melhor
  for (let k = Math.max(0, melhor.i - janela); k < valores.length; k++) {
    if (Math.abs(valores[k] - depois) < Math.abs(valores[k] - antes)) {
      return { quando: pontos[k].t, antes, depois, diferenca }
    }
  }
  return { quando: melhor.quando, antes, depois, diferenca }
}

/** Caminho SVG; buraco maior que 3× o passo típico (ou 45 min) quebra a linha. */
export function caminhoSvg(
  pontos: Ponto[],
  inicio: number,
  fim: number,
  largura: number,
  altura: number,
  minimo: number,
  maximo: number,
): string {
  if (pontos.length === 0 || fim <= inicio) return ''
  const passos = pontos.slice(1).map((p, i) => p.t - pontos[i].t)
  const limiteBuraco = Math.max(passos.length ? mediana(passos) * 3 : 0, 45 * 60_000)
  const x = (t: number) => (((t - inicio) / (fim - inicio)) * largura).toFixed(1)
  const y = (v: number) => (((maximo - Math.min(maximo, Math.max(minimo, v))) / (maximo - minimo)) * altura).toFixed(1)
  return pontos
    .map((p, i) => `${i === 0 || p.t - pontos[i - 1].t > limiteBuraco ? 'M' : 'L'}${x(p.t)} ${y(p.v)}`)
    .join(' ')
}

/** "−19,6" (sinal de menos tipográfico, vírgula). */
export function formatarDb(v: number): string {
  return v.toFixed(1).replace('.', ',').replace('-', '−')
}

export interface MotivoQueda {
  tipo: 'energia' | 'sinal' | 'outro'
  titulo: string
  detalhe: string
}

/** Causa genérica da OLT em português ("Unknown" → "Desconhecido"). */
export function traduzirCausa(causa: string): string {
  return /^unknown$/i.test(causa.trim()) ? 'Desconhecido' : causa
}

/** Motivo pelos códigos do Coletor (o texto dele repete "ONU caiu:"). */
export function motivoQueda(codigos: string[] | undefined, texto: string | null | undefined): MotivoQueda {
  const c = new Set(codigos ?? [])
  if (c.has('dgi') || /dying/i.test(texto ?? '')) {
    return { tipo: 'energia', titulo: 'Falta de energia', detalhe: 'Causa: energia. Verificar tomada e fonte.' }
  }
  if (/omcc/i.test(texto ?? '')) {
    return {
      tipo: 'outro',
      titulo: 'Falha de gerência (OMCC)',
      detalhe: 'Causa: ONU travada ou firmware/perfil incompatível. Verificar: reiniciar a ONU; se continuar, trocar.',
    }
  }
  if (c.has('losi') || c.has('lofi') || /\bLOS\b/.test(texto ?? '')) {
    return { tipo: 'sinal', titulo: 'Sem sinal óptico (LOS)', detalhe: 'Causa: fibra. Verificar conectores e drop.' }
  }
  const limpo = traduzirCausa((texto ?? '').replace(/^ONU caiu:\s*/i, '').trim())
  return {
    tipo: 'outro',
    titulo: limpo ? limpo.charAt(0).toUpperCase() + limpo.slice(1) : 'Queda',
    detalhe: 'Causa: comunicação com a OLT. Verificar ONU e fibra.',
  }
}

/** Horário da OLT ("2026-11-26 06:11:38", sem fuso = hora local) ou ISO com fuso; null se não reconhecer. */
export function instanteOlt(texto: string | null | undefined): number | null {
  const s = (texto ?? '').trim()
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) {
    const t = Date.parse(s)
    return Number.isFinite(t) ? t : null
  }
  const m = /^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s)
  if (!m) return null
  const [a, me, d, h, mi, se] = m.slice(1).map((v) => Number(v ?? 0))
  const t = new Date(a, me - 1, d, h, mi, se).getTime()
  return Number.isFinite(t) ? t : null
}

/** "Voltou em 12 min" / "Voltou em 2 h 05 min" / "Ainda não voltou". */
export function textoVolta(duracaoS: number | null, voltou: boolean): string {
  if (!voltou) return 'Ainda não voltou'
  if (duracaoS == null) return 'Voltou'
  const minutos = Math.max(1, Math.round(duracaoS / 60))
  if (minutos < 60) return `Voltou em ${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return `Voltou em ${h} h${m ? ` ${String(m).padStart(2, '0')} min` : ''}`
}
