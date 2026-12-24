import { describe, expect, it } from 'vitest'
import type { OrdemServicoDto } from '../api/client'
import { escolherOs } from './dadosDaOs'
import { verificarFechamento } from './fechamentoOs'
import { rotuloDia } from './formatacao'
import { caminhoOs, tituloGrupo } from './minhasOs'
import { seloOs } from './seloOs'

const AGORA = new Date(2026, 11, 24, 9, 0)

describe('OS certa no chamado com mais de uma', () => {
  const antiga: OrdemServicoDto = { op_pk: 1, etapa: 'finalizada' }
  const aberta: OrdemServicoDto = { op_pk: 2, etapa: 'agendada' }
  const outra: OrdemServicoDto = { op_pk: 3, etapa: 'agendada' }
  it('a pedida vence; pedida que não está no chamado não vira outra', () => {
    expect(escolherOs([antiga, aberta, outra], 3)).toBe(outra)
    expect(escolherOs([antiga, aberta], 9)).toBeNull()
  })
  it('sem pedido: em andamento, depois não fechada, depois a mais nova', () => {
    expect(escolherOs([antiga, aberta, outra])).toBe(aberta)
    expect(escolherOs([antiga])).toBe(antiga)
    const f1 = { op_pk: 4, op_date_close: '2026-01-01' }
    const f2 = { op_pk: 5, op_date_close: '2026-02-01' }
    expect(escolherOs([f1, f2])).toBe(f2)
    expect(escolherOs([])).toBeNull()
  })
  it('endereço leva o op_pk', () => {
    expect(caminhoOs(9, 2)).toBe('/os/9?os=2')
    expect(caminhoOs(9)).toBe('/os/9')
  })
})

it('porta 0 é "sem porta" no fechamento', () => {
  const cto = (dp_port: number) =>
    verificarFechamento({ cpe: { pk: 1, dp_pk: 7, dp_name: 'A-CTO-1.1', dp_port }, onu: null, carregandoOnu: false, online: true, endereco: null }).find((i) => i.chave === 'cto')
  expect(cto(0)).toMatchObject({ situacao: 'pendente', detalhe: 'A-CTO-1.1 sem porta' })
  expect(cto(3)).toMatchObject({ situacao: 'ok' })
})

it('selo: fechada vence a etapa', () => {
  expect(seloOs({ etapa: 'finalizada' }).texto).toBe('Finalizada')
  expect(seloOs({ etapa: 'finalizada', op_date_close: '2026-01-01' }).texto).toBe('Fechada')
  expect(seloOs({}, 'iniciada')).toEqual({ texto: 'Em andamento', classe: 'badge-iniciada' })
})

it('título do grupo e dia da conversa', () => {
  const grupo = (rotulo: string, sched?: string) => ({ rotulo, ordens: [{ op_date_sched: sched }] })
  expect(tituloGrupo(grupo('28/10', '2026-10-28 08:00:00'), AGORA)).toBe('Qua 28/10 · há 57 dias')
  expect(tituloGrupo(grupo('28/12', '2026-12-28 08:00:00'), AGORA)).toBe('Seg 28/12')
  expect(tituloGrupo(grupo('Hoje', '2026-12-24 08:00:00'), AGORA)).toBe('Hoje')
  expect(tituloGrupo(grupo('Sem data agendada'), AGORA)).toBe('Sem data agendada')
  expect(['2026-12-24', '2026-12-23', '2026-12-01', '2025-12-23'].map((d) => rotuloDia(`${d} 10:00:00`, AGORA))).toEqual(['Hoje', 'Ontem', '01/12', '23/12/2025'])
  expect(rotuloDia(null)).toBe('')
})
