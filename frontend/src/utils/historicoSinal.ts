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
    return { tipo: 'energia', titulo: 'Sem energia (DGI)', detalhe: 'Causa: ONU sem energia. Verificar tomada e fonte.' }
  }
  if (/omcc/i.test(texto ?? '')) {
    return {
      tipo: 'outro',
      titulo: 'Falha de gerência (OMCC)',
      detalhe: 'Causa: ONU travada ou incompatível. Verificar: desligar por 30 s; se continuar, trocar a ONU.',
    }
  }
  if (c.has('losi') || c.has('lofi') || /\bLOS\b/.test(texto ?? '')) {
    return { tipo: 'sinal', titulo: 'Sem sinal (LOS)', detalhe: 'Causa: fibra. Verificar conectores, drop e porta na CTO.' }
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

export interface GrupoMarcas {
  /** Centro do selo no eixo x do gráfico. */
  x: number
  /** Posição de cada queda (linha tracejada). */
  xs: number[]
  /** "5" ou "6–9" (números da lista). */
  rotulo: string
}

/** Marcas a menos de `distancia` uma da outra viram um selo só ("6–9"), sem círculos encavalados. */
export function agruparMarcas(marcas: { n: number; x: number }[], distancia = 20): GrupoMarcas[] {
  const ordenadas = [...marcas].sort((a, b) => a.x - b.x)
  const grupos: { n: number; x: number }[][] = []
  for (const m of ordenadas) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && m.x - ultimo[ultimo.length - 1].x < distancia) ultimo.push(m)
    else grupos.push([m])
  }
  return grupos.map((g) => {
    const ns = g.map((m) => m.n)
    const min = Math.min(...ns)
    const max = Math.max(...ns)
    return { x: (g[0].x + g[g.length - 1].x) / 2, xs: g.map((m) => m.x), rotulo: min === max ? `${min}` : `${min}–${max}` }
  })
}

/** Duas maiores unidades: "54 s", "1 min 14 s", "2 h 26 min", "1 d 11 h". */
export function duracaoCurta(seg: number): string {
  const s = Math.max(0, Math.round(seg))
  const partes: [number, string][] = [
    [Math.floor(s / 86400), 'd'], [Math.floor((s % 86400) / 3600), 'h'],
    [Math.floor((s % 3600) / 60), 'min'], [s % 60, 's'],
  ]
  const i = partes.findIndex(([n]) => n > 0)
  if (i < 0) return '0 s'
  return partes.slice(i, i + 2).filter(([n]) => n > 0).map(([n, u]) => `${n} ${u}`).join(' ')
}

/** "Voltou em 54 s" / "Voltou em 2 h 5 min" / "Offline agora". */
export function textoVolta(duracaoS: number | null, voltou: boolean): string {
  if (!voltou) return 'Offline agora'
  if (duracaoS == null) return 'Voltou'
  return `Voltou em ${duracaoCurta(duracaoS)}`
}

export interface QuedaColetorEntrada {
  caiu_em: string | null
  hora_estimada: boolean
  motivo: string | null
  codigos?: string[]
  voltou_em: string | null
  duracao_s: number | null
}

export interface LinhaOlt {
  entrou: string | null
  saiu: string | null
  causa: string | null
}

export interface QuedaUnificada {
  t: number
  estimada: boolean
  motivo: MotivoQueda
  volta: string
  offline: boolean
  /** "Estava online havia 2 h 26 min"; só com a tabela da OLT. */
  antes: string | null
  noPeriodo: boolean
}

/** Quedas do Coletor no período + entradas/saídas que a OLT guarda (ZTE: 10) + última queda da OLT.
 *  A mesma queda (até `janelaMs` de diferença) aparece uma vez, com o dado do Coletor. Mais recente primeiro. */
export function unificarQuedas(
  coletor: QuedaColetorEntrada[],
  olt: LinhaOlt[],
  ultima: { em: string | null; causa: string | null } | null | undefined,
  inicio: number,
  onlineAgora?: boolean,
  janelaMs = 180_000,
): QuedaUnificada[] {
  const lista: QuedaUnificada[] = coletor
    .map((q) => ({ q, t: q.caiu_em ? Date.parse(q.caiu_em) : NaN }))
    .filter(({ t }) => Number.isFinite(t) && t >= inicio)
    .map(({ q, t }) => ({
      t,
      estimada: q.hora_estimada,
      motivo: motivoQueda(q.codigos, q.motivo),
      volta: textoVolta(q.duracao_s, !!q.voltou_em),
      offline: !q.voltou_em,
      antes: null,
      noPeriodo: true,
    }))
  const perto = (t: number) => lista.find((x) => Math.abs(x.t - t) <= janelaMs)
  // Tabela da OLT (mais recente primeiro): a volta de uma queda é a entrada da linha anterior.
  const linhas = olt
    .map((l) => ({ l, entrou: instanteOlt(l.entrou), saiu: instanteOlt(l.saiu) }))
    .sort((a, b) => (b.entrou ?? b.saiu ?? 0) - (a.entrou ?? a.saiu ?? 0))
  linhas.forEach(({ l, entrou, saiu }, i) => {
    if (saiu == null) return
    const volta = i > 0 ? linhas[i - 1].entrou : null
    const antes = entrou != null && saiu > entrou ? `Estava online havia ${duracaoCurta((saiu - entrou) / 1000)}` : null
    const ja = perto(saiu)
    if (ja) {
      ja.antes = ja.antes ?? antes
      return
    }
    lista.push({
      t: saiu,
      estimada: false,
      motivo: motivoQueda([], l.causa),
      volta: textoVolta(volta != null ? (volta - saiu) / 1000 : null, volta != null),
      offline: volta == null,
      antes,
      noPeriodo: saiu >= inicio,
    })
  })
  const tUltima = instanteOlt(ultima?.em)
  if (ultima && tUltima != null && !perto(tUltima)) {
    lista.push({
      t: tUltima, estimada: false, motivo: motivoQueda([], ultima.causa), volta: 'Lida na OLT', offline: false,
      antes: null, noPeriodo: tUltima >= inicio,
    })
  }
  lista.sort((a, b) => b.t - a.t)
  // Só a mais recente pode estar offline agora (e não se a ONU está online); nas outras a volta não foi registrada.
  lista.slice(onlineAgora ? 0 : 1).forEach((q) => {
    if (q.offline) {
      q.offline = false
      q.volta = 'Volta não registrada'
    }
  })
  return lista
}
